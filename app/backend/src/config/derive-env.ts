/**
 * On AWS (ECS), connection settings arrive as separate variables (DB_HOST, DB_PASSWORD, ...)
 * because ECS injects each secret on its own. Build DATABASE_URL / REDIS_URL from them
 * when they are not set explicitly. Local .env files that set the URLs are left untouched.
 */
export function deriveConnectionUrls(env: NodeJS.ProcessEnv = process.env): void {
  if (!env.DATABASE_URL && env.DB_HOST) {
    const user = encodeURIComponent(env.DB_USER ?? '');
    const password = encodeURIComponent(env.DB_PASSWORD ?? '');
    const port = env.DB_PORT ?? '5432';
    const name = encodeURIComponent(env.DB_NAME ?? '');
    env.DATABASE_URL = `postgresql://${user}:${password}@${env.DB_HOST}:${port}/${name}`;
  }

  if (!env.REDIS_URL && env.REDIS_HOST) {
    const scheme = env.REDIS_TLS === 'true' ? 'rediss' : 'redis';
    const auth = env.REDIS_PASSWORD ? `:${encodeURIComponent(env.REDIS_PASSWORD)}@` : '';
    const port = env.REDIS_PORT ?? '6379';
    env.REDIS_URL = `${scheme}://${auth}${env.REDIS_HOST}:${port}`;
  }
}

deriveConnectionUrls();
