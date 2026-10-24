import { Body, Controller, Param, ParseUUIDPipe, Patch, Req } from '@nestjs/common';
import { ApiBadRequestResponse, ApiBearerAuth, ApiConflictResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { AdminUserDto, UpdateAdminUserDto } from './admin.dto.js';
import { AdminUsersService } from './admin-users.service.js';

// API admin(7) 중 PATCH 하나(#49). 목록(GET /admin/users)은 '관리자 화면'(#52)에서. 관리자가 아니면 전부 404(RolesGuard).
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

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
