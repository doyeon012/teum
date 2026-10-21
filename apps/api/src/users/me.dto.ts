import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayUnique, IsArray, IsBoolean, IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { USER_TYPES, type UserType } from './user-types.js';

export class MeDto {
  @ApiProperty() id: string;
  @ApiPropertyOptional({ type: String, nullable: true }) name: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) email: string | null;
  @ApiProperty({ example: '틈러1234' }) nickname: string;
  @ApiProperty({ description: '순위에 안 나오기' }) hideFromRanking: boolean;
  @ApiPropertyOptional({ type: [String], enum: USER_TYPES, nullable: true, description: 'null = 아직 안 고름(온보딩 2번)' })
  types: UserType[] | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: "'custom' 일 때 직접 적은 이름" })
  customType: string | null;
  @ApiProperty({ description: '식사 시간을 틈으로 칠지' }) mealsAsGap: boolean;
  @ApiProperty({ enum: ['user', 'admin'] }) role: 'user' | 'admin';
}

// PATCH /v1/me — 보낸 칸만 바꾼다. 화면 2(유형)·3(식사)·18(닉네임·순위) 이 같이 쓴다.
export class UpdateMeDto {
  @ApiPropertyOptional({ type: [String], enum: USER_TYPES, description: '여러 개. 빈 배열 = 건너뛰기(고른 적 있음)' })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(USER_TYPES, { each: true })
  types?: UserType[];

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 20, description: "types 에 'custom' 이 있을 때만 저장" })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(20)
  customType?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  mealsAsGap?: boolean;

  @ApiPropertyOptional({ minLength: 2, maxLength: 12, description: '겹치면 409 NICKNAME_TAKEN' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 12)
  @Matches(/^\S.*\S$|^\S$/, { message: '앞뒤 공백 없이' })
  nickname?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  hideFromRanking?: boolean;
}
