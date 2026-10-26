import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { Equals, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import type { InquiryKind, InquiryStatus } from './inquiry.entity.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateInquiryDto {
  @ApiProperty({ enum: ['bug', 'idea', 'other'], description: '안 돼요 · 이런 게 있으면 · 그 외' })
  @IsIn(['bug', 'idea', 'other'])
  kind: InquiryKind;

  @ApiProperty({ minLength: 1, maxLength: 2000 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  body: string;
}

export class InquiriesQuery {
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

export class AdminInquiriesQuery extends InquiriesQuery {
  @ApiPropertyOptional({ enum: ['open', 'answered', 'closed'], default: 'open' })
  @IsOptional()
  @IsIn(['open', 'answered', 'closed'])
  status?: InquiryStatus;
}

// 답변 보내기(answer) 또는 닫기(close: true) — 한 번에 하나만.
export class UpdateInquiryDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 2000, description: '보내면 answered. 이미 답한 문의면 덮어씀(전·후는 admin_actions)' })
  @ValidateIf((o: UpdateInquiryDto) => o.answer !== undefined) // IsOptional 은 null 도 통과시킨다 — null 이면 400(리뷰 10-26)
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  answer?: string;

  @ApiPropertyOptional({ description: 'true = 닫기(답변은 그대로 둠)' })
  @ValidateIf((o: UpdateInquiryDto) => o.close !== undefined)
  @Equals(true)
  close?: true;
}

export class InquiryDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: ['bug', 'idea', 'other'] }) kind: InquiryKind;
  @ApiProperty() body: string;
  @ApiProperty({ enum: ['open', 'answered', 'closed'] }) status: InquiryStatus;
  @ApiPropertyOptional({ type: String, nullable: true }) answer: string | null;
  @ApiPropertyOptional({ type: Date, nullable: true }) answeredAt: Date | null;
  @ApiProperty() createdAt: Date;
}

export class InquiriesPageDto {
  @ApiProperty({ type: [InquiryDto] }) items: InquiryDto[];
  @ApiPropertyOptional({ type: String, nullable: true }) nextCursor: string | null;
}

export class AdminInquiryDto extends InquiryDto {
  @ApiProperty() userId: string;
  @ApiProperty({ description: '지금 닉네임(탈퇴면 "나간 사람")' }) nickname: string;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'ios|android|web/<버전>' }) client: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) userAgent: string | null;
}

export class AdminInquiriesPageDto {
  @ApiProperty({ type: [AdminInquiryDto] }) items: AdminInquiryDto[];
  @ApiPropertyOptional({ type: String, nullable: true }) nextCursor: string | null;
}
