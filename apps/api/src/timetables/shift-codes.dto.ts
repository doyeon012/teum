import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class ShiftCodeDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'N' }) code: string;
  @ApiProperty({ nullable: true, type: Number, description: '근무 시작(분). OFF 면 null' }) workStartMin: number | null;
  @ApiProperty({ nullable: true, type: Number, description: '근무 끝(분). 시작보다 작거나 같으면 다음 날' })
  workEndMin: number | null;
  @ApiProperty({ nullable: true, type: Number, description: '근무 뒤 잠 시작(분, 하루 안)' }) sleepStartMin:
    number | null;
  @ApiProperty({ nullable: true, type: Number }) sleepEndMin: number | null;
  @ApiProperty({ description: '근무 뒤 잠이 그날(0) · 다음 날(1)' }) sleepDayOffset: number;
}

export class ShiftCodeInput {
  @ApiPropertyOptional({ format: 'uuid', description: '있던 코드를 고칠 때(근무표가 가리키는 id 그대로)' })
  @IsOptional()
  @IsUUID()
  id?: string;
  @ApiProperty({ example: 'N', description: '1~4자' }) @IsString() @Length(1, 4) code: string;
  @ApiPropertyOptional({ nullable: true, type: Number }) @IsOptional() @IsInt() @Min(0) @Max(1439) workStartMin?:
    number | null;
  @ApiPropertyOptional({ nullable: true, type: Number }) @IsOptional() @IsInt() @Min(0) @Max(1440) workEndMin?:
    number | null;
  @ApiPropertyOptional({ nullable: true, type: Number }) @IsOptional() @IsInt() @Min(0) @Max(1439) sleepStartMin?:
    number | null;
  @ApiPropertyOptional({ nullable: true, type: Number }) @IsOptional() @IsInt() @Min(1) @Max(1440) sleepEndMin?:
    number | null;
  @ApiPropertyOptional({ enum: [0, 1], default: 0 }) @IsOptional() @IsIn([0, 1]) sleepDayOffset?: number;
}

// PUT /v1/shift-codes — 코드 전체 교체(보낸 순서가 보여 줄 순서)
export class PutShiftCodesDto {
  @ApiProperty({ type: [ShiftCodeInput], maxItems: 10 })
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ShiftCodeInput)
  codes: ShiftCodeInput[];
}

export class ShiftCodesDto {
  @ApiProperty({ type: [ShiftCodeDto], description: '지금 쓰는 코드(보관 안 된 것), 순서대로' })
  shiftCodes: ShiftCodeDto[];
}
