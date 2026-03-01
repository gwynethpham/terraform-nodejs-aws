import { deriveConnectionUrls } from './derive-env';

describe('deriveConnectionUrls', () => {
  it('builds DATABASE_URL from DB_* parts and URL-encodes credentials', () => {
    const env: NodeJS.ProcessEnv = {
      DB_HOST: 'db.internal',
      DB_PORT: '5433',
      DB_NAME: 'app',
      DB_USER: 'admin',
      DB_PASSWORD: 'p@ss:w/rd',
    };
    deriveConnectionUrls(env);
    expect(env.DATABASE_URL).toBe('postgresql://admin:p%40ss%3Aw%2Frd@db.internal:5433/app');
  });

  it('defaults the Postgres port to 5432', () => {
    const env: NodeJS.ProcessEnv = { DB_HOST: 'h', DB_USER: 'u', DB_PASSWORD: 'p', DB_NAME: 'n' };
    deriveConnectionUrls(env);
    expect(env.DATABASE_URL).toBe('postgresql://u:p@h:5432/n');
  });

  it('builds a TLS REDIS_URL with auth when REDIS_TLS is true', () => {
    const env: NodeJS.ProcessEnv = { REDIS_HOST: 'cache', REDIS_PASSWORD: 'tok/en', REDIS_TLS: 'true' };
    deriveConnectionUrls(env);
    expect(env.REDIS_URL).toBe('rediss://:tok%2Fen@cache:6379');
  });

  it('builds a plain REDIS_URL without auth', () => {
    const env: NodeJS.ProcessEnv = { REDIS_HOST: 'localhost', REDIS_PORT: '6380' };
    deriveConnectionUrls(env);
    expect(env.REDIS_URL).toBe('redis://localhost:6380');
  });

  it('never overrides explicitly set URLs', () => {
    const env: NodeJS.ProcessEnv = {
      DATABASE_URL: 'postgresql://explicit',
      REDIS_URL: 'redis://explicit',
      DB_HOST: 'ignored',
      REDIS_HOST: 'ignored',
    };
    deriveConnectionUrls(env);
    expect(env.DATABASE_URL).toBe('postgresql://explicit');
    expect(env.REDIS_URL).toBe('redis://explicit');
  });

  it('leaves the URLs unset when no host is provided', () => {
    const env: NodeJS.ProcessEnv = {};
    deriveConnectionUrls(env);
    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.REDIS_URL).toBeUndefined();
  });
});
