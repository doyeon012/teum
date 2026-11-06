import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';

// 앱 연결 코드(#81): 웹에서 로그인한 사람이 만들고, Expo Go 앱이 넣으면 같은 계정으로 로그인.
// Expo Go 에선 구글 로그인이 안 돼서(exp:// 주소를 구글이 안 받음) — 진짜 앱 로그인은 ③ 앱 빌드에서 네이티브로.
// 서버 메모리에만 둔다(서버 1대, 5분짜리라 잠들면 사라져도 다시 만들면 됨). 한 사람당 하나 — 새로 만들면 앞 것은 무효.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 I O 0 1 뺌 → 32^8 ≈ 1조
const LENGTH = 8;
const TTL_MS = 5 * 60_000;

// authTime: 코드를 만든 웹 세션의 구글 로그인 시각(초). 앱 토큰도 이 값을 이어받는다 — 코드를 거듭 만들어 90일 상한을 늘리지 못하게(#124 보안)
type Entry = { userId: string; tokenVersion: number; authTime: number; expiresAt: number };

@Injectable()
export class LinkCodes {
  private readonly byCode = new Map<string, Entry>();
  private readonly byUser = new Map<string, string>();

  issue(
    userId: string,
    tokenVersion: number,
    now = Date.now(),
    authTime = Math.floor(now / 1000),
  ): { code: string; expiresAt: Date } {
    this.sweep(now);
    const old = this.byUser.get(userId);
    if (old) this.byCode.delete(old);
    let code: string;
    do code = Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    while (this.byCode.has(code));
    const expiresAt = now + TTL_MS;
    this.byCode.set(code, { userId, tokenVersion, authTime, expiresAt });
    this.byUser.set(userId, code);
    return { code, expiresAt: new Date(expiresAt) };
  }

  // 한 번 쓰면 끝. 틀리거나 지났으면 null. 입력은 대소문자·공백·하이픈 무시.
  redeem(raw: string, now = Date.now()): Entry | null {
    const code = raw.toUpperCase().replace(/[\s-]/g, '');
    const e = this.byCode.get(code);
    if (!e) return null;
    this.byCode.delete(code);
    this.byUser.delete(e.userId);
    return e.expiresAt > now ? e : null;
  }

  private sweep(now: number): void {
    for (const [code, e] of this.byCode) {
      if (e.expiresAt <= now) {
        this.byCode.delete(code);
        if (this.byUser.get(e.userId) === code) this.byUser.delete(e.userId);
      }
    }
  }
}
