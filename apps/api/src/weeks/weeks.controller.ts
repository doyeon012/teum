import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { checkBlocks } from '../timetables/timetables.service.js';
import { computeGap } from './gap.js';
import { GapDto, GapPreviewDto } from './weeks.dto.js';

// API weeks(5) 중 미리보기 하나. GET /weeks/{week}·예외·쉬어가기는 다음 이슈들.
@ApiTags('weeks')
@ApiBearerAuth()
@Controller('weeks')
export class WeeksController {
  @Post('preview')
  @HttpCode(200)
  @ApiOkResponse({ type: GapDto, description: '저장하지 않고 틈만 계산' })
  preview(@Body() body: GapPreviewDto): GapDto {
    checkBlocks(body.blocks);
    return computeGap(body.blocks, body.mealsAsGap);
  }
}
