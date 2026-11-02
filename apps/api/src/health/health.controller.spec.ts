import type { DataSource } from 'typeorm';
import { HealthController } from './health.controller.js';

function controller(query: () => Promise<unknown>) {
  return new HealthController({ query } as unknown as DataSource);
}

describe('HealthController', () => {
  const original = process.env.RENDER_GIT_COMMIT;
  afterEach(() => {
    process.env.RENDER_GIT_COMMIT = original;
  });

  it('기본은 DB를 건드리지 않는다', async () => {
    delete process.env.RENDER_GIT_COMMIT;
    const query = vi.fn();
    expect(await controller(query).get()).toEqual({ ok: true, version: 'dev' });
    expect(query).not.toHaveBeenCalled();
  });

  it('Render에서는 커밋 SHA 7자리', async () => {
    process.env.RENDER_GIT_COMMIT = 'a1b2c3d4e5f6';
    expect((await controller(vi.fn()).get()).version).toBe('a1b2c3d');
  });

  it('?db=1 이면 SELECT 1', async () => {
    const query = vi.fn().mockResolvedValue([{ '?column?': 1 }]);
    expect(await controller(query).get('1')).toMatchObject({ db: 'ok' });
    expect(query).toHaveBeenCalledWith('SELECT 1');
  });

  it('?db=1 을 연달아 불러도 30초 안에는 DB를 한 번만', async () => {
    const query = vi.fn().mockResolvedValue([{ '?column?': 1 }]);
    const c = controller(query);
    await c.get('1');
    expect(await c.get('1')).toMatchObject({ db: 'ok' });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('DB가 안 되면 503 DB_UNAVAILABLE', async () => {
    const query = vi.fn().mockRejectedValue(new Error('down'));
    await expect(controller(query).get('1')).rejects.toMatchObject({ status: 503 });
  });
});
