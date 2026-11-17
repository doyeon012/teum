import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';

export const SCOPES = ['friends', 'group'] as const;
export const RANK_PERIODS = ['week', 'month'] as const;

export class RankingQueryDto {
  @ApiPropertyOptional({
    enum: SCOPES,
    default: 'friends',
    description: '친구 = 지금 같은 그룹에 있는 사람 전부, 그룹 = groupId 그룹 안',
  })
  @IsOptional()
  @IsIn(SCOPES)
  scope?: (typeof SCOPES)[number];

  @ApiPropertyOptional({ enum: RANK_PERIODS, default: 'week', description: '이번 주 · 이번 달 누적(목요일 규칙 주)' })
  @IsOptional()
  @IsIn(RANK_PERIODS)
  period?: (typeof RANK_PERIODS)[number];

  @ApiPropertyOptional({ format: 'uuid', description: 'scope=group 일 때 — 내가 지금 멤버인 그룹' })
  @IsOptional()
  @IsUUID()
  groupId?: string;
}

export class RankItemDto {
  @ApiProperty({ format: 'uuid', description: '응원 보낼 때(POST /cheers toUserId)' }) userId: string;
  @ApiProperty() nickname: string;
  @ApiProperty({ description: '같은 %면 같은 순위' }) rank: number;
  @ApiProperty({ description: '채움률 0~1(100%에서 멈춤)' }) rate: number;
  @ApiProperty() isMe: boolean;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: '지난주 대비 순위 변화(주만, 양수 = 올라감). 지난주 순위가 없었거나 달이면 null(#153)',
  })
  rankChange: number | null;
}

export class UnrankedDto {
  @ApiProperty({ format: 'uuid' }) userId: string;
  @ApiProperty() nickname: string;
}

export class LastWeekSoFarDto {
  @ApiProperty({ description: '지난주 같은 요일 · 같은 시각까지 채운 시간(분, 틈까지)' }) filledMinutes: number;
  @ApiProperty({ description: '그 채운 시간 ÷ 지난주 틈(0~1)' }) rate: number;
}

export class MyRankDto {
  @ApiProperty({ nullable: true, type: Number, description: '쉬는 주·틈 없음이면 null' }) rank: number | null;
  @ApiProperty({ nullable: true, type: Number }) rate: number | null;
  @ApiProperty({ nullable: true, type: Number, description: '지난주 대비 내 순위 변화(#153)' }) rankChange:
    number | null;
  @ApiProperty({ description: '채운 시간(분, 틈까지)' }) filledMinutes: number;
  @ApiProperty({ description: '틈(분)' }) gapMinutes: number;
  @ApiProperty({ description: '쉬어가는 중 — 순위에서 빠짐' }) resting: boolean;
  @ApiProperty({ description: "설정 '순위에 안 나오기' — 남의 목록·인원 수에서 빠짐" }) hidden: boolean;
  @ApiProperty({
    type: LastWeekSoFarDto,
    nullable: true,
    description: '지난주 나 — 같은 요일 · 시각까지(주만). 지난주 행 없음 · 쉼 · 틈 0 · 달이면 null(11-13 #165)',
  })
  lastWeekSoFar: LastWeekSoFarDto | null;
}

export class RankingDto {
  @ApiProperty({ enum: SCOPES }) scope: (typeof SCOPES)[number];
  @ApiProperty({ enum: RANK_PERIODS }) period: (typeof RANK_PERIODS)[number];
  @ApiProperty({ example: '2026-11-02', description: '이번 주 월요일' }) weekStart: string;
  @ApiProperty({ example: '2026-11', description: '이번 달(목요일 기준)' }) month: string;
  @ApiProperty({ description: '전부 확정된 숫자인지 — 아니면 "집계 중"' }) finalized: boolean;
  @ApiProperty({ type: MyRankDto }) me: MyRankDto;
  @ApiProperty({ type: [RankItemDto], description: '숨긴 사람 빼고, 순위 → 이름순' }) items: RankItemDto[];
  @ApiProperty({ description: '목록 인원(나 포함, 숨긴 사람 뺌) — 1명이면 앱은 지난주 나와 비교' })
  total: number;
  @ApiProperty({
    type: [UnrankedDto],
    description: "순위에 없는 사람(주 행 없음 · 쉼 · 틈 0) — 나 · 숨긴 사람 빼고 이름순. 앱은 아래 '—' 줄(11-17 #165)",
  })
  unranked: UnrankedDto[];
}
