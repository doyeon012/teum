import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator.js';
import { CronStatusDto } from './admin.dto.js';
import { AdminCronsService } from './crons.service.js';

// 26번 위 크론 카드. 관리자가 아니면 404(RolesGuard).
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/crons')
export class AdminCronsController {
  constructor(private readonly crons: AdminCronsService) {}

  @Get()
  @ApiOkResponse({ type: [CronStatusDto] })
  @ApiNotFoundResponse({ description: '관리자가 아님' })
  list(): Promise<CronStatusDto[]> {
    return this.crons.list();
  }
}
