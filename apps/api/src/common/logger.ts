import type { Params } from 'nestjs-pino';

// 로그에 남길 URL — 쿼리 값(푸시 토큰·관리자 검색어 이메일 등)과 초대·대결 코드는 가린다(#90). 이름만 남겨 어떤 요청인지는 보이게.
export function safeUrl(url: string): string {
  const [path, query] = url.split('?', 2);
  const p = path.replace(/\/(invites|invite)\/[^/]+/g, '/$1/[code]');
  if (query === undefined) return p;
  const names = query
    .split('&')
    .filter(Boolean)
    .map((kv) => `${kv.split('=', 1)[0]}=_`);
  return `${p}?${names.join('&')}`;
}

// 한 줄 JSON 로그 + reqId (인프라 6장). 비밀·개인정보는 안 찍는다.
export function loggerParams(nodeEnv: string | undefined): Params {
  const isProd = nodeEnv === 'production';
  return {
    pinoHttp: {
      level: isProd ? 'info' : 'debug',
      autoLogging: { ignore: (req) => req.url === '/v1/health' }, // 10분마다 깨우기는 로그에 안 남긴다
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.headers["x-cron-secret"]',
          'req.body.idToken',
          'req.body.email',
        ],
        censor: '[redacted]',
      },
      customProps: () => ({}),
      serializers: {
        req: (req: { id: unknown; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          url: safeUrl(req.url),
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      transport: isProd ? undefined : { target: 'pino-pretty', options: { singleLine: true } },
    },
  };
}
