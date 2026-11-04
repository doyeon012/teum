import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { CreateTimetableDto, TimetableDto, TimetablesDto, UpdateTimetableDto } from './timetables.dto.js';
import { TimetablesService } from './timetables.service.js';
import { PutShiftCodesDto, ShiftCodesDto } from './shift-codes.dto.js';

// API schedule(5) — 시간표 4개 + 교대 코드(PUT /shift-codes, #31, 아래 ShiftCodesController).
@ApiTags('timetables')
@ApiBearerAuth()
@Controller('timetables')
export class TimetablesController {
  constructor(private readonly timetables: TimetablesService) {}

  @Get()
  @ApiOkResponse({ type: TimetablesDto })
  async list(@Req() req: AuthedRequest): Promise<TimetablesDto> {
    return {
      timetables: await this.timetables.list(req.user.id),
      shiftCodes: await this.timetables.shiftCodes(req.user.id),
    };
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

// PUT /v1/shift-codes(#31) — 교대 근무 코드 전체 교체. 근무표가 가리키는 코드는 빼도 지우지 않고 보관(지난 주 틈 그대로)
@ApiTags('timetables')
@ApiBearerAuth()
@Controller('shift-codes')
export class ShiftCodesController {
  constructor(private readonly timetables: TimetablesService) {}

  @Put()
  @ApiOkResponse({
    type: ShiftCodesDto,
    description: '보낸 순서대로. id 있으면 고치기(남의·보관된 것 404), 없으면 새로. 코드 1~4자·겹치면 400, 10개까지',
  })
  async put(@Req() req: AuthedRequest, @Body() body: PutShiftCodesDto): Promise<ShiftCodesDto> {
    return { shiftCodes: await this.timetables.putShiftCodes(req.user.id, body.codes) };
  }
}
