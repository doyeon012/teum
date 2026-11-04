import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID, ValidateIf } from 'class-validator';

export const BATTLE_MODES = ['avg', 'challenge'] as const;
export type BattleMode = (typeof BATTLE_MODES)[number];

// POST /v1/groups/{id}/battles — 대결 초대 만들기(그룹 주인만)
export class CreateBattleDto {
  @ApiProperty({
    enum: BATTLE_MODES,
    default: 'avg',
    description: 'avg = 그룹 챌린지 전부 평균(기본) · challenge = 팀마다 챌린지 하나',
  })
  @IsIn(BATTLE_MODES)
  mode: BattleMode;

  @ApiPropertyOptional({ format: 'uuid', description: 'mode=challenge 일 때 필수 — 내 그룹의 끝나지 않은 그룹 챌린지' })
  @ValidateIf((o: CreateBattleDto) => o.mode === 'challenge' || o.challengeId !== undefined)
  @IsUUID()
  challengeId?: string;
}

// POST /v1/battles/invite/{code}/accept — 상대 그룹 주인이 내 그룹으로 수락
export class AcceptBattleDto {
  @ApiProperty({ format: 'uuid', description: '내가 주인인 그룹' }) @IsUUID() groupId: string;
  @ApiPropertyOptional({ format: 'uuid', description: 'mode=challenge 면 필수 — 내 그룹의 그룹 챌린지' })
  @IsOptional()
  @IsUUID()
  challengeId?: string;
}

export class BattleTeamDto {
  @ApiProperty() name: string;
  @ApiProperty() memberCount: number;
}

// 그룹 카드의 대결 칸(12·14번). 점수·주 결과는 #43
export class BattleDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: ['invited', 'accepted', 'done'] }) status: 'invited' | 'accepted' | 'done';
  @ApiProperty({ enum: BATTLE_MODES }) mode: BattleMode;
  @ApiProperty({ nullable: true, type: String, description: '대결하는 주(KST 월요일). 초대 중엔 null' }) weekStart:
    string | null;
  @ApiProperty({ type: BattleTeamDto, nullable: true, description: '상대 팀(이름·인원만). 초대 중엔 null' })
  opponent: BattleTeamDto | null;
  @ApiProperty({ nullable: true, type: String, description: '우리 팀 대결 챌린지 이름(mode=challenge)' })
  myChallengeName: string | null;
  @ApiProperty({ nullable: true, type: String }) theirChallengeName: string | null;
  @ApiProperty({ nullable: true, type: String, description: '초대 링크 코드 — 초대 중이고 우리가 만든 쪽일 때만' })
  inviteCode: string | null;
  @ApiProperty({ description: '그만둠 — 이번 주까지만' }) stopped: boolean;
  @ApiProperty({ description: '내가 우리 그룹 주인(그만두기 버튼)' }) canStop: boolean;
}

export class GroupBattleDto {
  @ApiProperty({ type: BattleDto, nullable: true, description: '살아 있는 대결(초대 중·이번·다음 주). 없으면 null' })
  battle: BattleDto | null;
}

export class BattleChallengeRefDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
}

export class BattleInviteGroupDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() memberCount: number;
  @ApiProperty({
    nullable: true,
    type: String,
    description: '수락할 수 없는 이유(멤버 부족·이미 대결 중·초대한 그룹) — 되면 null',
  })
  blocked: string | null;
  @ApiProperty({ type: [BattleChallengeRefDto], description: '그룹 챌린지 — mode=challenge 일 때 고르기' })
  challenges: BattleChallengeRefDto[];
}

// GET /v1/battles/invite/{code} — 로그인한 사람에게만(대결은 그룹 주인 일이라 공개 미리보기 없음)
export class BattleInvitePreviewDto {
  @ApiProperty() groupName: string;
  @ApiProperty({ description: '초대한 그룹 주인 닉네임' }) ownerNickname: string;
  @ApiProperty() memberCount: number;
  @ApiProperty({ enum: BATTLE_MODES }) mode: BattleMode;
  @ApiProperty({ nullable: true, type: String }) challengeName: string | null;
  @ApiProperty({ type: [BattleInviteGroupDto], description: '내가 주인인 열린 그룹' }) myGroups: BattleInviteGroupDto[];
}
