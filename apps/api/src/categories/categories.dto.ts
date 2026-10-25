import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';

export class CategoryDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty({ description: '지우지 않고 숨김' }) hidden: boolean;
}

export class TopCategoryDto extends CategoryDto {
  @ApiProperty({ type: [CategoryDto], description: '소분류(만든 순서)' }) children: CategoryDto[];
}

export class CategoriesDto {
  @ApiProperty({ type: [TopCategoryDto], description: '대분류 11개(기본 순서) + 사용자가 만든 소분류' }) categories: TopCategoryDto[];
}

// 이름: NFC 로 맞추고 앞뒤 공백 제거, 제어·서식(zero-width) 문자 금지 — 눈에 같은데 다른 이름이 둘 생기지 않게. 대소문자는 구분(리뷰 10-25).
const NAME = { min: 1, max: 20 };

// POST /v1/categories — 소분류만 만든다(대분류는 기본 11개뿐).
export class CreateCategoryDto {
  @ApiProperty({ format: 'uuid', description: '대분류 id' })
  @IsUUID()
  parentId: string;

  @ApiProperty({ minLength: NAME.min, maxLength: NAME.max })
  @Transform(({ value }) => (typeof value === 'string' ? value.normalize('NFC').trim() : value))
  @IsString()
  @Length(NAME.min, NAME.max)
  @Matches(/^[^\p{C}]+$/u, { message: '보이지 않는 문자는 안 돼요' })
  name: string;
}

// PATCH /v1/categories/{id} — 보낸 칸만. 대분류는 hidden 만(이름은 못 바꿈 — 회고 문구가 흔들려서).
export class UpdateCategoryDto {
  @ApiPropertyOptional({ minLength: NAME.min, maxLength: NAME.max, description: '소분류만' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.normalize('NFC').trim() : value))
  @IsString()
  @Length(NAME.min, NAME.max)
  @Matches(/^[^\p{C}]+$/u, { message: '보이지 않는 문자는 안 돼요' })
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  hidden?: boolean;
}
