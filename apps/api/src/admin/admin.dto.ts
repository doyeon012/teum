import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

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
