import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';

export class LoginEventsQuery {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ enum: ['success', 'fail'] })
  @IsOptional()
  @IsIn(['success', 'fail'])
  result?: 'success' | 'fail';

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

export class LoginEventDto {
  @ApiProperty() id: string;
  @ApiProperty() createdAt: Date;
  @ApiPropertyOptional({ type: String, nullable: true }) userId: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: '지금 닉네임(탈퇴면 "나간 사람 …")' }) nickname: string | null;
  @ApiProperty({ enum: ['success', 'fail'] }) result: 'success' | 'fail';
  @ApiPropertyOptional({ type: String, nullable: true, enum: ['google_token', 'disabled', 'deleted'] }) reason: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'ios|android|web/<버전>' }) client: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: '뒷자리 가림 123.45.x.x' }) ip: string | null;
}

export class LoginEventsPageDto {
  @ApiProperty({ type: [LoginEventDto] }) items: LoginEventDto[];
  @ApiPropertyOptional({ type: String, nullable: true }) nextCursor: string | null;
}
