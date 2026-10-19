import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';

export class HealthDto {
  @ApiProperty({ example: true })
  ok: boolean;

  @ApiProperty({ example: 'a1b2c3d', description: '배포된 커밋 SHA (로컬은 dev)' })
  version: string;
}

// 앱을 열 때 먼저 던져 Render를 깨운다. DB는 건드리지 않는다(Neon 컴퓨트 아끼기, 인프라 4장).
@ApiTags('system')
@Controller('health')
export class HealthController {
  @Get()
  @ApiOkResponse({ type: HealthDto })
  get(): HealthDto {
    return { ok: true, version: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? 'dev' };
  }
}
