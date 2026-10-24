import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator.js';
import { LoginEventsPageDto, LoginEventsQuery } from './login-events.dto.js';
import { AdminLoginEventsService } from './login-events.service.js';

// 관리자 29번 로그인 기록(#50). 커서 방식. 90일만 있다.
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/login-events')
export class AdminLoginEventsController {
  constructor(private readonly events: AdminLoginEventsService) {}

  @Get()
  @ApiOkResponse({ type: LoginEventsPageDto })
  @ApiNotFoundResponse({ description: '관리자가 아님' })
  list(@Query() q: LoginEventsQuery): Promise<LoginEventsPageDto> {
    return this.events.list(q);
  }
}
