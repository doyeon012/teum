import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, Req } from '@nestjs/common';
import { ApiBadRequestResponse, ApiBearerAuth, ApiConflictResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { AdminUserDto, AdminUsersPageDto, AdminUsersQuery, UpdateAdminUserDto } from './admin.dto.js';
import { AdminUsersService } from './admin-users.service.js';

// 관리자 26번 사용자 목록(#52) · 막기·role(#49). 관리자가 아니면 전부 404(RolesGuard).
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  @ApiOkResponse({ type: AdminUsersPageDto })
  @ApiNotFoundResponse({ description: '관리자가 아님' })
  list(@Query() q: AdminUsersQuery): Promise<AdminUsersPageDto> {
    return this.users.list(q);
  }

  @Patch(':id')
  @ApiOkResponse({ type: AdminUserDto })
  @ApiNotFoundResponse({ description: '관리자가 아니거나, 없는·탈퇴한 사용자' })
  @ApiBadRequestResponse({ description: 'VALIDATION — 바꿀 칸이 없거나 id 가 uuid 가 아님' })
  @ApiConflictResponse({ description: 'ADMIN_SELF — 내 계정 막기·내리기' })
  update(
    @Req() req: AuthedRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() body: UpdateAdminUserDto,
  ): Promise<AdminUserDto> {
    return this.users.update(req.user, id, body);
  }
}
