const REQUIRED = ['DATABASE_URL', 'JWT_ACCESS_SECRET'] as const;
const DURATION = /^\d+\s*[smhd]$/;

/**
 * Validates process env at boot (ConfigModule `validate`).
 * Fails fast with every problem listed instead of crashing later at first use.
 */
export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const errors: string[] = [];
  const isProd = config.NODE_ENV === 'production';

  for (const key of REQUIRED) {
    if (!config[key]) errors.push(`${key} is required`);
  }

  const secret = String(config.JWT_ACCESS_SECRET ?? '');
  if (secret && secret.length < 32) {
    errors.push('JWT_ACCESS_SECRET must be at least 32 characters');
  }
  if (isProd && /change-me|replace-with/i.test(secret)) {
    errors.push('JWT_ACCESS_SECRET still holds the .env.example placeholder');
  }

  for (const key of ['JWT_ACCESS_EXPIRES_IN', 'JWT_REFRESH_EXPIRES_IN']) {
    const value = config[key];
    if (value !== undefined && !DURATION.test(String(value))) {
      errors.push(`${key} must look like 15m, 12h or 7d (got "${String(value)}")`);
    }
  }

  if (config.PORT !== undefined && !Number.isInteger(Number(config.PORT))) {
    errors.push('PORT must be an integer');
  }

  if (errors.length) {
    throw new Error(`Invalid environment configuration:\n  - ${errors.join('\n  - ')}`);
  }
  return config;
}
