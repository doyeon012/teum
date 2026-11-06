import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class AdminUserDto {
  @ApiProperty() id: string;
  @ApiProperty() nickname: string;
  @ApiPropertyOptional({ type: String, nullable: true }) name: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) email: string | null;
  @ApiProperty({ enum: ['user', 'admin'] }) role: 'user' | 'admin';
  @ApiProperty() createdAt: Date;
  @ApiPropertyOptional({ type: Date, nullable: true, description: '하루 1번 갱신' }) lastSeenAt: Date | null;
  @ApiPropertyOptional({ type: Date, nullable: true, description: '로그인 막힘' }) disabledAt: Date | null;
  @ApiPropertyOptional({ type: Date, nullable: true, description: '탈퇴' }) deletedAt: Date | null;
}

// PATCH /v1/admin/users/{id} — 보낸 칸만. 바꾼 건 같은 트랜잭션에서 admin_actions 에 남는다.
export class UpdateAdminUserDto {
  @ApiPropertyOptional({ description: 'true = 로그인 막기, false = 풀기' })
  @IsOptional()
  @IsBoolean()
  disabled?: boolean;

  @ApiPropertyOptional({ enum: ['user', 'admin'] })
  @IsOptional()
  @IsIn(['user', 'admin'])
  role?: 'user' | 'admin';

  @ApiPropertyOptional({ maxLength: 200, description: '왜 바꾸는지 — admin_actions.detail 에 남김' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class AdminWithdrawDto {
  @ApiPropertyOptional({
    maxLength: 200,
    description: '왜 대신 탈퇴하는지(예: 문의 번호) — admin_actions.detail 에 남김',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class AdminUsersQuery {
  @ApiPropertyOptional({ maxLength: 50, description: '닉네임·이름·이메일 일부(대소문자 무시)' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(50)
  q?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({ description: '앞 응답의 nextCursor' })
  @IsOptional()
  @IsString()
  cursor?: string;
}

// 26번 한 줄. 기록 시각·챌린지 이름은 안 나간다 — 개수만. 그룹 수는 그룹 테이블이 생기는 ③에서.
export class AdminUserRowDto extends AdminUserDto {
  @ApiProperty({ description: '참여 중인 챌린지 수(끝낸 것 빼고)' }) challengeCount: number;
}

export class AdminSummaryDto {
  @ApiProperty({ description: '탈퇴 빼고' }) users: number;
  @ApiProperty({ description: '이번 주(KST 월~)에 기록한 사람 수' }) recordedThisWeek: number;
  @ApiProperty({ description: '답 안 한 문의(open)' }) openInquiries: number;
}

export class AdminUsersPageDto {
  @ApiProperty({ type: AdminSummaryDto }) summary: AdminSummaryDto;
  @ApiProperty({ type: [AdminUserRowDto] }) items: AdminUserRowDto[];
  @ApiPropertyOptional({ type: String, nullable: true }) nextCursor: string | null;
}

export class CronStatusDto {
  @ApiProperty({ enum: ['finalize_week', 'cleanup', 'dispatch'] }) name: string;
  @ApiPropertyOptional({ type: Date, nullable: true, description: '한 번도 안 돌았으면 null' }) lastRunAt: Date | null;
  @ApiPropertyOptional({ type: Boolean, nullable: true }) lastOk: boolean | null;
  @ApiProperty({ description: '마지막이 실패 · 오래 안 돎(확정·정리 8일, 발송 2시간) · 한 번도 안 돎' }) warn: boolean;
}
