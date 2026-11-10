import { ApiProperty } from '@nestjs/swagger';

export class WeekRateDto {
  @ApiProperty({ example: '2026-10-05' }) weekStart: string;
  @ApiProperty({ nullable: true, type: Number, description: '채움률 0~1. 주 행 없음 · 쉰 주면 null' }) rate:
    number | null;
}

// GET /v1/me/stats — 설정 프로필 카드(#155)
export class MyStatsDto {
  @ApiProperty({ example: '2026-11', description: '이번 달(목요일 규칙)' }) month: string;
  @ApiProperty({ description: '이번 달 채운 시간(분) — 이번 주까지, 주마다 틈까지만' }) monthFilledMinutes: number;
  @ApiProperty({ nullable: true, type: Number, description: '이번 달 평균 채움 = 채운 ÷ 틈 합. 틈 없으면 null' })
  monthRate: number | null;
  @ApiProperty({ description: '연속 주(이번 주 포함, 기록으로)' }) streakWeeks: number;
  @ApiProperty({ type: [WeekRateDto], description: '최근 6주(오래된 → 이번 주)' }) recent: WeekRateDto[];
}
