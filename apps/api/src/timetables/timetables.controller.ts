import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { CreateTimetableDto, TimetableDto, TimetablesDto, UpdateTimetableDto } from './timetables.dto.js';
import { TimetablesService } from './timetables.service.js';

// API schedule(5) 중 시간표 4개. 교대 코드(PUT /shift-codes)는 ④.
@ApiTags('timetables')
@ApiBearerAuth()
@Controller('timetables')
export class TimetablesController {
  constructor(private readonly timetables: TimetablesService) {}

  @Get()
  @ApiOkResponse({ type: TimetablesDto })
  async list(@Req() req: AuthedRequest): Promise<TimetablesDto> {
    return { timetables: await this.timetables.list(req.user.id) };
  }

  @Post()
  @ApiCreatedResponse({ type: TimetableDto })
  create(@Req() req: AuthedRequest, @Body() body: CreateTimetableDto): Promise<TimetableDto> {
    return this.timetables.create(req.user.id, body);
  }

  @Put(':id')
  @ApiOkResponse({ type: TimetableDto, description: '블록이 바뀌면 새 id' })
  update(
    @Req() req: AuthedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateTimetableDto,
  ): Promise<TimetableDto> {
    return this.timetables.update(req.user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse()
  remove(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    return this.timetables.remove(req.user.id, id);
  }
}
