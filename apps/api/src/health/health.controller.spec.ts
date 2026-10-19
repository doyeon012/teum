import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  const original = process.env.RENDER_GIT_COMMIT;
  afterEach(() => {
    process.env.RENDER_GIT_COMMIT = original;
  });

  it('로컬에서는 version = dev', () => {
    delete process.env.RENDER_GIT_COMMIT;
    expect(new HealthController().get()).toEqual({ ok: true, version: 'dev' });
  });

  it('Render에서는 커밋 SHA 7자리', () => {
    process.env.RENDER_GIT_COMMIT = 'a1b2c3d4e5f6';
    expect(new HealthController().get().version).toBe('a1b2c3d');
  });
});
