import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateIf } from 'class-validator';
import { MEASURES, type Measure, PERIODS, type Period } from '../challenges/challenge.entity.js';
import { ChallengeResultDto } from '../challenges/challenges.dto.js';
import { CHEER_EMOJIS, type CheerEmoji } from './cheer.entity.js';

const NAME = { min: 1, max: 20 }; // ck_groups_name 과 같게
export const GROUP_MAX = 10; // 정원(만든 직후 1명은 허용, 11번째를 막음 — 11-02)
const normalize = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.normalize('NFC').trim() : value;

// POST /v1/groups
export class CreateGroupDto {
  @ApiProperty({ minLength: NAME.min, maxLength: NAME.max })
  @Transform(normalize)
  @IsString()
  @Length(NAME.min, NAME.max)
  @Matches(/^[^\p{C}]+$/u, { message: '보이지 않는 문자는 안 돼요' })
  name: string;
}

export class GroupMemberDto {
  @ApiProperty({ description: '탈퇴한 사람은 "나간 사람"' }) nickname: string;
  @ApiProperty() isOwner: boolean;
  @ApiProperty({ description: '나' }) isMe: boolean;
}

// 그룹 진행률 한 줄(#39). 공개 범위: 닉네임·상태·달성률만 — 목표 숫자·기록 시각·시간표는 안 나감.
export class GroupMemberProgressDto {
  @ApiProperty({ description: '응원 대상(#40) — POST /cheers 의 memberId' }) memberId: string;
  @ApiProperty({ description: '탈퇴한 사람은 "나간 사람"' }) nickname: string;
  @ApiProperty() isMe: boolean;
  @ApiProperty({
    enum: ['ok', 'rest', 'noTarget'],
    description: "ok = 달성률 있음 · rest = 그 주 쉬어가기('—') · noTarget = 이번 기간 목표 전",
  })
  state: 'ok' | 'rest' | 'noTarget';
  @ApiProperty({ nullable: true, type: Number, description: '이번 기간 달성률 0~1(100%에서 멈춤). ok 일 때만' }) rate:
    number | null;
  @ApiProperty({
    type: [String],
    description: '오늘 내가 이 사람에게 보낸 이모지(같은 것 하루 한 번 — 앱이 눌린 상태로)',
  })
  cheeredToday: string[];
}

export class GroupChallengeDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: MEASURES, description: '참여 화면 목표 칸 고르기용' }) measure: Measure;
  @ApiProperty({ enum: PERIODS }) period: Period;
  @ApiProperty() isHabit: boolean;
  @ApiProperty({ description: '다음에도 이어하기' }) repeats: boolean;
  @ApiProperty({ description: '내가 참여 중' }) joined: boolean;
  @ApiProperty({ type: [GroupMemberProgressDto], description: '참여 중인 멤버의 이번 기간 진행. 이름순(순위 없음)' })
  members: GroupMemberProgressDto[];
  @ApiProperty({ nullable: true, type: Number, description: "평균 달성률 0~1. 'ok' 인 사람이 2명 이상일 때만" })
  average: number | null;
}

// 받은 응원(#40) — 이 그룹 챌린지에서 나에게 온 것, 최근 7일 중 새것부터 10개
export class ReceivedCheerDto {
  @ApiProperty({ enum: CHEER_EMOJIS }) emoji: CheerEmoji;
  @ApiProperty({ description: '보낸 사람 닉네임(탈퇴했으면 "나간 사람")' }) fromNickname: string;
  @ApiProperty() challengeName: string;
  @ApiProperty({ example: '2026-11-03', description: 'KST 날짜' }) onDate: string;
}

export class GroupDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty({ description: '초대 링크 코드. 멤버 누구나 공유, 다시 만들기는 주인만' }) inviteCode: string;
  @ApiProperty() isOwner: boolean;
  @ApiProperty({ type: [GroupMemberDto], description: '지금 멤버. 들어온 순서' }) members: GroupMemberDto[];
  @ApiProperty({ type: [GroupChallengeDto], description: '끝나지 않은 그룹 챌린지. 만든 순서' })
  challenges: GroupChallengeDto[];
  @ApiProperty({ type: [ReceivedCheerDto], description: '받은 응원 최근 것(#40)' }) cheers: ReceivedCheerDto[];
}

export class GroupListDto {
  @ApiProperty({ type: [GroupDto], description: '내가 지금 멤버인 그룹. 들어온 순서' }) groups: GroupDto[];
}

export class InviteCodeDto {
  @ApiProperty() inviteCode: string;
}

// GET /v1/invites/{code}?c= — 공개. 최소 정보만.
export class InviteChallengeDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
}
export class InvitePreviewDto {
  @ApiProperty() groupName: string;
  @ApiProperty({ description: '초대한 사람 = 그룹 주인 닉네임' }) inviterNickname: string;
  @ApiProperty() memberCount: number;
  @ApiProperty({ description: `${GROUP_MAX}명이 차서 더 못 들어옴` }) full: boolean;
  @ApiProperty({ type: InviteChallengeDto, nullable: true, description: 'c 가 그 그룹 챌린지일 때만' })
  challenge: InviteChallengeDto | null;
}

// POST /v1/invites/{code}/accept — challengeId 를 주면 그 챌린지에 내 목표로 같이 참여(목표 필수).
export class AcceptInviteDto {
  @ApiPropertyOptional({ type: String, format: 'uuid', description: '초대 링크의 c. 그 그룹 챌린지여야 함' })
  @IsOptional()
  @IsUUID()
  challengeId?: string;

  @ApiPropertyOptional({ minimum: 0, description: 'challengeId 와 함께 필수. 분(time) 또는 회' })
  @ValidateIf((o: AcceptInviteDto) => o.target !== undefined || o.challengeId !== undefined)
  @IsInt()
  @Min(0)
  @Max(44_640)
  target?: number;

  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 1440, nullable: true, description: 'count_min 일 때만' })
  @ValidateIf((o: AcceptInviteDto) => o.minSessionMinutes !== undefined && o.minSessionMinutes !== null)
  @IsInt()
  @Min(1)
  @Max(1440)
  minSessionMinutes?: number | null;
}

export class AcceptInviteResultDto {
  @ApiProperty({ type: GroupDto }) group: GroupDto;
  @ApiProperty({ type: ChallengeResultDto, nullable: true, description: 'challengeId 를 줬을 때 그 참여 결과' })
  challenge: ChallengeResultDto | null;
}

// POST /v1/cheers(#40) — 그룹 카드 멤버 줄에서
export class SendCheerDto {
  @ApiPropertyOptional({ format: 'uuid', description: '그룹 진행률 멤버 줄의 memberId — 이것 또는 toUserId 하나' })
  @IsOptional()
  @IsUUID()
  memberId?: string;
  @ApiPropertyOptional({ format: 'uuid', description: '순위(30번)에서 사람에게 — 지금 같은 그룹에 있는 사람(#124)' })
  @IsOptional()
  @IsUUID()
  toUserId?: string;
  @ApiProperty({ enum: CHEER_EMOJIS }) @IsIn(CHEER_EMOJIS) emoji: CheerEmoji;
}

export class CheerResultDto {
  @ApiProperty({ enum: CHEER_EMOJIS }) emoji: CheerEmoji;
  @ApiProperty({ description: 'false = 오늘 이미 같은 이모지를 보냄(에러 아님)' }) sent: boolean;
}
