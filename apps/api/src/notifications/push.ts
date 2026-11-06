import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Expo, type ExpoPushMessage } from 'expo-server-sdk';
import type { Env } from '../config/env.js';

export type PushMessage = { to: string; title: string; body: string; data?: Record<string, unknown> };
// 토큰마다 결과 — ok, 기기가 사라짐(구독을 지워야 함), 그 밖 실패(이유 문구)
export type PushResult = { to: string; ok: true } | { to: string; ok: false; gone: boolean; error: string };

// Expo Push 어댑터 하나(코드설계 — 바깥 서비스는 한 파일로). 테스트는 이 클래스를 통째로 바꿔 끼운다.
// 티켓만 본다(영수증 조회는 MVP 뒤 — 티켓만 봐도 DeviceNotRegistered 는 대부분 잡힘, API 3-4).
@Injectable()
export class PushService {
  private readonly log = new Logger(PushService.name);
  private readonly expo: Expo;

  // EXPO_ACCESS_TOKEN(#124 보안): Expo 대시보드에서 'Enhanced Security for Push' 를 켜고 넣는다 — 그러면 우리 서버만 이 앱 기기로 보낼 수 있다.
  // 앱 빌드(#27) 전엔 없어도 됨. 값은 로그에 안 찍는다.
  constructor(config: ConfigService<Env, true>) {
    const accessToken = config.get('EXPO_ACCESS_TOKEN', { infer: true });
    this.expo = new Expo(accessToken ? { accessToken } : {});
    if (!accessToken && process.env.NODE_ENV === 'production')
      this.log.warn('EXPO_ACCESS_TOKEN 없음 — 푸시 보안 강화 꺼짐');
  }

  async send(messages: PushMessage[]): Promise<PushResult[]> {
    const out: PushResult[] = [];
    const valid: ExpoPushMessage[] = [];
    for (const m of messages) {
      if (!Expo.isExpoPushToken(m.to)) out.push({ to: m.to, ok: false, gone: true, error: 'InvalidToken' });
      else valid.push({ to: m.to, title: m.title, body: m.body, data: m.data, sound: 'default' });
    }
    for (const chunk of this.expo.chunkPushNotifications(valid)) {
      try {
        const tickets = await this.expo.sendPushNotificationsAsync(chunk);
        tickets.forEach((t, i) => {
          const to = chunk[i].to as string;
          if (t.status === 'ok') out.push({ to, ok: true });
          else
            out.push({
              to,
              ok: false,
              gone: t.details?.error === 'DeviceNotRegistered',
              error: t.details?.error ?? t.message,
            });
        });
      } catch (e) {
        this.log.warn(`expo push failed: ${(e as Error).message}`);
        for (const m of chunk)
          out.push({ to: m.to as string, ok: false, gone: false, error: (e as Error).message.slice(0, 200) });
      }
    }
    return out;
  }
}
