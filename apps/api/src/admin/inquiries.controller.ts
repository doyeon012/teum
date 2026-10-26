import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBadRequestResponse, ApiBearerAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { clientInfo } from '../common/client.js';
import {
  AdminInquiriesPageDto,
  AdminInquiriesQuery,
  AdminInquiryDto,
  CreateInquiryDto,
  InquiriesPageDto,
  InquiriesQuery,
  InquiryDto,
  UpdateInquiryDto,
} from './inquiries.dto.js';
import { InquiriesService } from './inquiries.service.js';

// API inquiries(2) — 설정 25번 문의하기.
@ApiTags('inquiries')
@ApiBearerAuth()
@Controller('inquiries')
export class InquiriesController {
  constructor(private readonly inquiries: InquiriesService) {}

  @Get()
  @ApiOkResponse({ type: InquiriesPageDto })
  mine(@Req() req: AuthedRequest, @Query() q: InquiriesQuery): Promise<InquiriesPageDto> {
    return this.inquiries.mine(req.user, q);
  }

  @Post()
  @Throttle({ default: { ttl: 60_000, limit: 5 } }) // 글 쌓기라 좁게(인프라 레이트리밋 — 문의는 이 이슈에서)
  @ApiCreatedResponse({ type: InquiryDto })
  create(@Req() req: AuthedRequest, @Body() body: CreateInquiryDto): Promise<InquiryDto> {
    return this.inquiries.create(req.user, body, clientInfo(req), req.header('user-agent'));
  }
}

// 관리자 27번 문의 답변. 관리자가 아니면 404(RolesGuard).
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/inquiries')
export class AdminInquiriesController {
  constructor(private readonly inquiries: InquiriesService) {}

  @Get()
  @ApiOkResponse({ type: AdminInquiriesPageDto })
  @ApiNotFoundResponse({ description: '관리자가 아님' })
  list(@Query() q: AdminInquiriesQuery): Promise<AdminInquiriesPageDto> {
    return this.inquiries.list(q);
  }

  @Patch(':id')
  @ApiOkResponse({ type: AdminInquiryDto })
  @ApiNotFoundResponse({ description: '관리자가 아니거나 없는 문의' })
  @ApiBadRequestResponse({ description: 'VALIDATION — answer·close 중 하나만' })
  update(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: UpdateInquiryDto): Promise<AdminInquiryDto> {
    return this.inquiries.update(req.user, id, body);
  }
}
