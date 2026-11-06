import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiProperty, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import { clientInfo } from '../common/client.js';
import type { AuthedRequest } from './auth.guard.js';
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

export class LinkCodeDto {
  @ApiProperty({ example: 'K7PQ2MXA', description: '8자리. 5분, 한 번만' }) code: string;
  @ApiProperty() expiresAt: Date;
}

export class LinkLoginDto {
  @ApiProperty({ example: 'K7PQ-2MXA', description: '대소문자·공백·하이픈 무시' })
  @IsString()
  @Matches(/^[\sA-Za-z0-9-]{8,12}$/)
  code: string;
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

  // 앱 연결 코드(#81) — 웹에서 로그인한 채로 만든다.
  @Post('link-code')
  @ApiBearerAuth()
  @ApiCreatedResponse({ type: LinkCodeDto })
  linkCode(@Req() req: AuthedRequest): LinkCodeDto {
    return this.auth.issueLinkCode(req.user, req.authTime);
  }

  // Expo Go 앱이 코드를 넣으면 같은 계정 토큰. 맞히기를 막으려고 로그인처럼 1분 10회.
  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('link')
  @HttpCode(200)
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED — 코드가 틀리거나 지남(login_events reason link_code)' })
  link(@Body() body: LinkLoginDto, @Req() req: Request): Promise<LoginResponseDto> {
    return this.auth.loginWithLinkCode(body.code, clientInfo(req));
  }
}
