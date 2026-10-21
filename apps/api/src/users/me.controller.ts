import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { MeDto, UpdateMeDto } from './me.dto.js';
import { MeService } from './me.service.js';

// API me(4) 중 GET·PATCH. 시간표 있음 여부·알림 설정·개수는 그 테이블이 생길 때 더한다. DELETE·logout-all 은 설정 이슈.
@ApiTags('me')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(private readonly me: MeService) {}

  @Get()
  @ApiOkResponse({ type: MeDto })
  get(@Req() req: AuthedRequest): MeDto {
    return this.me.toDto(req.user);
  }

  @Patch()
  @ApiOkResponse({ type: MeDto })
  update(@Req() req: AuthedRequest, @Body() body: UpdateMeDto): Promise<MeDto> {
    return this.me.update(req.user, body);
  }
}
