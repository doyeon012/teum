import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsString, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import { clientInfo } from '../common/client.js';
import { AuthService } from './auth.service.js';
import { Public } from './public.decorator.js';

export class GoogleLoginDto {
  @ApiProperty({ description: '구글이 준 ID 토큰(JWT)' })
  @IsString()
  @MinLength(10)
  @MaxLength(4096)
  idToken: string;
}

export class LoginResponseDto {
  @ApiProperty({ description: '우리 JWT. Authorization: Bearer 로 보낸다' })
  token: string;

  @ApiProperty({ enum: ['TYPE', 'HOME'], description: '로그인 뒤 갈 화면' })
  next: 'TYPE' | 'HOME';
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 10 } }) // 구글 검증은 바깥 호출이라 더 좁게
  @Post('google')
  @HttpCode(200)
  @ApiOkResponse({ type: LoginResponseDto })
  login(@Body() body: GoogleLoginDto, @Req() req: Request): Promise<LoginResponseDto> {
    return this.auth.loginWithGoogle(body.idToken, clientInfo(req));
  }
}
