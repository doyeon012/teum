import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import type { ClientInfo } from '../common/client.js';
import { decodeCursor, encodeCursor } from '../common/cursor.js';
import { apiError } from '../common/errors.js';
import type { User } from '../users/user.entity.js';
import { AdminAction } from './admin-action.entity.js';
import type {
  AdminInquiriesPageDto,
  AdminInquiriesQuery,
  AdminInquiryDto,
  CreateInquiryDto,
  InquiriesPageDto,
  InquiriesQuery,
  InquiryDto,
  UpdateInquiryDto,
} from './inquiries.dto.js';
import { Inquiry } from './inquiry.entity.js';

type Row = {
  id: string;
  user_id: string;
  nickname: string;
  deleted_at: Date | null;
  kind: Inquiry['kind'];
  body: string;
  client: string | null;
  user_agent: string | null;
  status: Inquiry['status'];
  answer: string | null;
  answered_at: Date | null;
  created_at: Date;
  created_at_raw: string; // 커서용(µs 보존)
};

const COLS = `i.id, i.user_id, u.nickname, u.deleted_at, i.kind, i.body, i.client, i.user_agent, i.status, i.answer, i.answered_at, i.created_at, i.created_at::text AS created_at_raw`;

// 문의 25번(사용자) · 27번(관리자). 답변·닫기는 같은 트랜잭션에서 admin_actions(전·후).
@Injectable()
export class InquiriesService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async create(me: User, body: CreateInquiryDto, client: ClientInfo, userAgent: string | undefined): Promise<InquiryDto> {
    const row = await this.db.getRepository(Inquiry).save({
      userId: me.id,
      kind: body.kind,
      body: body.body,
      client: client.client,
      userAgent: userAgent?.slice(0, 300) || null,
    });
    return toDto({ ...row, answer: null, answeredAt: null, status: 'open' });
  }

  async mine(me: User, q: InquiriesQuery): Promise<InquiriesPageDto> {
    const page = await this.page(['i.user_id = ?'], [me.id], q);
    return { items: page.rows.map(rowToDto), nextCursor: page.nextCursor };
  }

  async list(q: AdminInquiriesQuery): Promise<AdminInquiriesPageDto> {
    const page = await this.page(['i.status = ?'], [q.status ?? 'open'], q);
    return { items: page.rows.map(rowToAdminDto), nextCursor: page.nextCursor };
  }

  async update(admin: User, id: string, body: UpdateInquiryDto): Promise<AdminInquiryDto> {
    if ((body.answer === undefined) === (body.close === undefined)) throw apiError('VALIDATION', '답변 또는 닫기 하나만 보내 주세요');
    return this.db.transaction(async (em) => {
      const repo = em.getRepository(Inquiry);
      const cur = await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!cur) throw apiError('NOT_FOUND');
      const before = { status: cur.status, answer: cur.answer };
      let patch: Partial<Inquiry>;
      let action: string;
      if (body.answer !== undefined) {
        if (cur.answer === body.answer) return this.one(em, id); // 같은 답 — 기록 없이(닫힌 문의도 그대로)
        // 닫힌 문의에 새 답을 쓰면 다시 answered(사용자에겐 어차피 '답변 왔어요')
        patch = { status: 'answered', answer: body.answer, answeredBy: admin.id, answeredAt: new Date() };
        action = 'answer_inquiry';
      } else {
        if (cur.status === 'closed') return this.one(em, id);
        patch = { status: 'closed' };
        action = 'close_inquiry';
      }
      await repo.update(id, patch);
      await em.getRepository(AdminAction).insert({
        adminId: admin.id,
        action,
        targetType: 'inquiry',
        targetId: id,
        detail: { before, after: { status: patch.status, answer: patch.answer ?? cur.answer } },
      });
      return this.one(em, id);
    });
  }

  private async one(em: DataSource['manager'], id: string): Promise<AdminInquiryDto> {
    const rows = (await em.query(`SELECT ${COLS} FROM inquiries i JOIN users u ON u.id = i.user_id WHERE i.id = $1`, [id])) as Row[];
    return rowToAdminDto(rows[0]!);
  }

  // (created_at DESC, id DESC) 커서 목록(API 1장). where 의 ? 는 순서대로 $n 으로.
  private async page(where: string[], values: unknown[], q: InquiriesQuery): Promise<{ rows: Row[]; nextCursor: string | null }> {
    const limit = q.limit ?? 50;
    const params: unknown[] = [];
    const add = (sql: string, v: unknown) => {
      params.push(v);
      return sql.replace('?', `$${params.length}`);
    };
    const conds = where.map((w, i) => add(w, values[i]));
    const cursor = decodeCursor(q.cursor);
    if (cursor) conds.push(`(i.created_at, i.id) < (${add('?', cursor.createdAt)}::timestamptz, ${add('?', cursor.id)}::uuid)`);
    const rows = (await this.db.query(
      `SELECT ${COLS} FROM inquiries i JOIN users u ON u.id = i.user_id
        WHERE ${conds.join(' AND ')}
        ORDER BY i.created_at DESC, i.id DESC
        LIMIT ${limit + 1}`,
      params,
    )) as Row[];
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return { rows: page, nextCursor: rows.length > limit && last ? encodeCursor({ createdAt: last.created_at_raw, id: last.id }) : null };
  }
  // 탈퇴(#90 A안, 11-03) — admin AccountService 가 한 트랜잭션(em)에서 부른다. 정책: 확정 숫자(user_weeks·member_periods)만 남기고 개인 내용은 지운다.
  // 문의 행은 남기고(관리자 답변 기록) 본문만 가린다 — 11-03 도연 결정
  async anonymizeForWithdraw(em: EntityManager, userId: string): Promise<void> {
    await em.query(`UPDATE inquiries SET body = '(탈퇴)', client = NULL, user_agent = NULL WHERE user_id = $1`, [userId]); // 기기 정보도(#90 리뷰). 답변은 관리자 글이라 남김
  }

}

function toDto(i: Pick<Inquiry, 'id' | 'kind' | 'body' | 'status' | 'answer' | 'answeredAt' | 'createdAt'>): InquiryDto {
  return { id: i.id, kind: i.kind, body: i.body, status: i.status, answer: i.answer, answeredAt: i.answeredAt, createdAt: i.createdAt };
}

function rowToDto(r: Row): InquiryDto {
  return toDto({ id: r.id, kind: r.kind, body: r.body, status: r.status, answer: r.answer, answeredAt: r.answered_at, createdAt: r.created_at });
}

function rowToAdminDto(r: Row): AdminInquiryDto {
  return {
    ...rowToDto(r),
    userId: r.user_id,
    nickname: r.deleted_at ? '나간 사람' : r.nickname, // 탈퇴자 닉네임의 id 조각은 안 보냄. 접두어로 보면 '나간 사람 a' 닉네임이 탈퇴자로 보임(리뷰 10-26)
    client: r.client,
    userAgent: r.user_agent,
  };
}
