import type { Params } from 'nestjs-pino';

// 한 줄 JSON 로그 + reqId (인프라 6장). 비밀·개인정보는 안 찍는다.
export function loggerParams(nodeEnv: string | undefined): Params {
  const isProd = nodeEnv === 'production';
  return {
    pinoHttp: {
      level: isProd ? 'info' : 'debug',
      autoLogging: { ignore: (req) => req.url === '/v1/health' }, // 10분마다 깨우기는 로그에 안 남긴다
      redact: {
        paths: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-cron-secret"]', 'req.body.idToken', 'req.body.email'],
        censor: '[redacted]',
      },
      customProps: () => ({}),
      serializers: {
        req: (req: { id: unknown; method: string; url: string }) => ({ id: req.id, method: req.method, url: req.url }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      transport: isProd ? undefined : { target: 'pino-pretty', options: { singleLine: true } },
    },
  };
}
