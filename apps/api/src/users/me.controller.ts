import { Controller, Get, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';

export class MeDto {
  @ApiProperty() id: string;
  @ApiPropertyOptional({ type: String, nullable: true }) name: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) email: string | null;
  @ApiProperty({ example: '틈러1234' }) nickname: string;
  @ApiPropertyOptional({ type: [String], nullable: true, description: 'null = 아직 안 고름' }) types: string[] | null;
  @ApiProperty({ enum: ['user', 'admin'] }) role: 'user' | 'admin';
}

// #10 범위: 로그인 확인용 최소 필드. 알림 설정·시간표 수 등은 me 이슈에서 더한다(API me 4개).
@ApiTags('me')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  @Get()
  @ApiOkResponse({ type: MeDto })
  get(@Req() req: AuthedRequest): MeDto {
    const { id, name, email, nickname, types, role } = req.user;
    return { id, name, email, nickname, types, role };
  }
}
