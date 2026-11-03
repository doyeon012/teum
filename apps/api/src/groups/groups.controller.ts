import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { isUUID } from 'class-validator';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { Public } from '../auth/public.decorator.js';
import { apiError } from '../common/errors.js';
import {
  AcceptInviteDto,
  AcceptInviteResultDto,
  CheerResultDto,
  CreateGroupDto,
  GroupDto,
  GroupListDto,
  InviteCodeDto,
  InvitePreviewDto,
  SendCheerDto,
} from './groups.dto.js';
import { GroupsService } from './groups.service.js';

// 초대 코드 모양이 아니면 DB 를 보지 않고 404(base32 10자, 소문자로 와도 받는다).
function parseCode(raw: string): string {
  const code = raw.toUpperCase();
  if (!/^[A-Z2-7]{10}$/.test(code)) throw apiError('NOT_FOUND', '끝난 초대예요');
  return code;
}

// API groups(#38 몫): 만들기·목록·초대 링크 다시 만들기. 진행률(#39)·나가기(#41)·응원·대결은 뒤에서.
@ApiTags('groups')
@ApiBearerAuth()
@Controller('groups')
export class GroupsController {
  constructor(private readonly groups: GroupsService) {}

  @Post()
  @ApiCreatedResponse({ type: GroupDto, description: '그룹 만들기 — 만든 사람이 주인·첫 멤버. 초대 코드 함께' })
  create(@Req() req: AuthedRequest, @Body() body: CreateGroupDto): Promise<GroupDto> {
    return this.groups.create(req.user, body.name);
  }

  @Get()
  @ApiOkResponse({ type: GroupListDto, description: '내가 지금 멤버인 그룹 — 멤버 닉네임·그룹 챌린지(내 참여 여부)' })
  list(@Req() req: AuthedRequest): Promise<GroupListDto> {
    return this.groups.list(req.user);
  }

  @Post(':id/invite-code')
  @HttpCode(200)
  @ApiOkResponse({ type: InviteCodeDto, description: '새 초대 코드. 옛 링크는 바로 막힘' })
  @ApiForbiddenResponse({ description: '그룹 주인이 아님' })
  @ApiNotFoundResponse({ description: '내 그룹이 아님' })
  regenerate(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string): Promise<InviteCodeDto> {
    return this.groups.regenerateCode(req.user, id);
  }

  @Delete(':id/members/me')
  @HttpCode(204)
  @ApiNoContentResponse({
    description: '그룹 나가기 — 그 그룹 챌린지 참여도 끊김(기록은 남음). 주인이면 넘기고, 마지막이면 그룹 닫힘',
  })
  @ApiNotFoundResponse({ description: '내 그룹이 아님(이미 나감·닫힘)' })
  leave(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    return this.groups.leave(req.user, id);
  }
}

@ApiTags('groups')
@Controller('invites')
export class InvitesController {
  constructor(private readonly groups: GroupsService) {}

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 30 } }) // 로그인 없이 열리니 코드 맞히기를 좁게
  @Get(':code')
  @ApiQuery({ name: 'c', required: false, description: '같이 하자는 그룹 챌린지 id' })
  @ApiOkResponse({
    type: InvitePreviewDto,
    description: '공개 미리보기 — 초대한 사람 닉네임·그룹 이름·인원·(c) 챌린지 이름',
  })
  @ApiNotFoundResponse({ description: '끝난 초대(닫힌 그룹·다시 만든 옛 코드·없는 코드)' })
  preview(@Param('code') code: string, @Query('c') c?: string): Promise<InvitePreviewDto> {
    const challengeId = c && isUUID(c) ? c : undefined; // 모양이 아니면 무시(400 아님 — 링크가 잘려도 그룹 초대는 보이게)
    return this.groups.preview(parseCode(code), challengeId);
  }

  @ApiBearerAuth()
  @Throttle({ default: { ttl: 60_000, limit: 30 } }) // 수락도 404/200 으로 코드를 맞혀 볼 수 있어 미리보기와 같은 폭
  @Post(':code/accept')
  @HttpCode(200)
  @ApiOkResponse({
    type: AcceptInviteResultDto,
    description: '그룹 참여(멱등). challengeId 가 오면 그 챌린지에 내 목표로 같이 참여',
  })
  @ApiConflictResponse({ description: 'GROUP_FULL — 10명' })
  @ApiNotFoundResponse({ description: '끝난 초대 · 그 그룹 챌린지가 아님' })
  accept(
    @Req() req: AuthedRequest,
    @Param('code') code: string,
    @Body() body: AcceptInviteDto,
  ): Promise<AcceptInviteResultDto> {
    return this.groups.accept(req.user, parseCode(code), body);
  }
}

// POST /v1/cheers(#40) — 응원 이모지. 그룹 카드 멤버 줄에서(순위 30번에서 사람에게 보내기는 순위 이슈에서)
@ApiTags('groups')
@ApiBearerAuth()
@Controller('cheers')
export class CheersController {
  constructor(private readonly groups: GroupsService) {}

  @Post()
  @HttpCode(200)
  @ApiOkResponse({
    type: CheerResultDto,
    description:
      '같은 사람·챌린지에 같은 이모지는 하루(KST) 한 번 — 두 번째는 sent=false(에러 아님). 같은 그룹 사람 아니면 404, 나에게는 400',
  })
  @ApiNotFoundResponse()
  cheer(@Req() req: AuthedRequest, @Body() body: SendCheerDto): Promise<CheerResultDto> {
    return this.groups.cheer(req.user, body);
  }
}
