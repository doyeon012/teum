import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ShiftCodeDto } from './shift-codes.dto.js';
import {
  ArrayMaxSize,
  Equals,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { BLOCK_KINDS, type BlockKind } from './timetable-block.entity.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// 칸 하나씩만 검사한다. end > start · 길이 24시간 이하는 서비스에서(여러 칸을 같이 봐야 해서).
export class BlockInput {
  @ApiProperty({ minimum: 0, maximum: 6, description: '0=월…6=일' })
  @IsInt()
  @Min(0)
  @Max(6)
  weekday: number;

  @ApiProperty({ minimum: 0, maximum: 1439, description: 'KST 분' })
  @IsInt()
  @Min(0)
  @Max(1439)
  startMin: number;

  @ApiProperty({ minimum: 1, maximum: 2880, description: '자정을 넘으면 1440 이상(다음 날 분). 길이는 1440 이하' })
  @IsInt()
  @Min(1)
  @Max(2880)
  endMin: number;

  @ApiProperty({ enum: BLOCK_KINDS })
  @IsIn(BLOCK_KINDS)
  kind: BlockKind;

  @ApiProperty({ minLength: 1, maxLength: 20, example: '근무', description: '줄바꿈 같은 제어 문자 없이' })
  @Transform(trim)
  @IsString()
  @Length(1, 20)
  @Matches(/^\P{Cc}+$/u, { message: '이름에 줄바꿈은 쓸 수 없어요' })
  label: string;
}

export class BlockDto extends BlockInput {
  @ApiProperty() id: string;
}

export class TimetableDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: '평소' }) name: string;
  @ApiProperty() isDefault: boolean;
  @ApiProperty() createdAt: Date;
  @ApiProperty({ type: [BlockDto] }) blocks: BlockDto[];
}

export class TimetablesDto {
  @ApiProperty({ type: [TimetableDto] }) timetables: TimetableDto[];
  @ApiProperty({ type: [ShiftCodeDto], description: '교대 근무 코드(#31) — 지금 쓰는 것, 순서대로' })
  shiftCodes: ShiftCodeDto[];
}

export class CreateTimetableDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 20, description: "없으면 '평소'" })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 20)
  name?: string;

  @ApiProperty({ type: [BlockInput], maxItems: 200 })
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => BlockInput)
  blocks: BlockInput[];
}

// PUT — 보낸 칸만. blocks 가 바뀌면 새 행 + 옛 행 보관(새 id 를 돌려줌).
export class UpdateTimetableDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 20 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 20)
  name?: string;

  @ApiPropertyOptional({ enum: [true], description: '기본으로 바꾸기만 된다(끄려면 다른 시간표를 기본으로)' })
  @IsOptional()
  @Equals(true)
  isDefault?: true;

  @ApiPropertyOptional({ type: [BlockInput], maxItems: 200 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => BlockInput)
  blocks?: BlockInput[];
}
