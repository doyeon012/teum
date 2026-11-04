import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { KINDS, type Kind } from './kinds.js';

export class NotificationPrefDto {
  @ApiProperty({ enum: KINDS }) kind: Kind;
  @ApiProperty() enabled: boolean;
  @ApiProperty({ nullable: true, type: Number, description: '0=월 … 6=일(KST) — 종류마다 고정. 타이머는 null' })
  weekday: number | null;
  @ApiProperty({ nullable: true, type: Number, description: '정시 0~23(KST). 타이머는 null' }) hour: number | null;
}

export class NotificationPrefsDto {
  @ApiProperty({ type: [NotificationPrefDto], description: '5개 전부(설정 안 한 것은 기본값)' })
  prefs: NotificationPrefDto[];
  @ApiProperty({ description: '알림을 받을 내 기기 수(구독). 0 이면 앱에서 알림을 켜야 함' }) devices: number;
}

export class NotificationPrefInput {
  @ApiProperty({ enum: KINDS }) @IsIn(KINDS) kind: Kind;
  @ApiProperty() @IsBoolean() enabled: boolean;
  @ApiPropertyOptional({ description: '정시 0~23 — 타이머는 무시. 요일은 바꿀 수 없음(기획노트)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  hour?: number;
}

export class PutNotificationPrefsDto {
  @ApiProperty({ type: [NotificationPrefInput], maxItems: 5, description: '바꿀 것만 보내도 됨' })
  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => NotificationPrefInput)
  prefs: NotificationPrefInput[];
}

export class PutPushSubscriptionDto {
  @ApiProperty({ example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]' })
  @IsString()
  @Matches(/^Expo(nent)?PushToken\[[^\]\s]{10,200}\]$/, { message: 'Expo 푸시 토큰 모양이 아니에요' })
  token: string;
  @ApiProperty({ enum: ['ios', 'android'] }) @IsIn(['ios', 'android']) platform: 'ios' | 'android';
}

export class TestPushResultDto {
  @ApiProperty({ description: '보낸 기기 수' }) sent: number;
  @ApiProperty({ description: '실패한 기기 수(앱이 지워진 기기는 구독도 지움)' }) failed: number;
}
