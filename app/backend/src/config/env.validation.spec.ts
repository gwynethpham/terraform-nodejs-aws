import { validateEnv } from './env.validation';

const validSecret = 'a'.repeat(32);
const base = { DATABASE_URL: 'postgresql://u:p@localhost:5432/db', JWT_ACCESS_SECRET: validSecret };

describe('validateEnv', () => {
  it('returns the config unchanged when valid', () => {
    const config = { ...base, PORT: '3000', JWT_ACCESS_EXPIRES_IN: '15m', JWT_REFRESH_EXPIRES_IN: '7d' };
    expect(validateEnv(config)).toBe(config);
  });

  it('lists every missing required key', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL is required[\s\S]*JWT_ACCESS_SECRET is required/);
  });

  it('rejects a JWT secret shorter than 32 characters', () => {
    expect(() => validateEnv({ ...base, JWT_ACCESS_SECRET: 'short' })).toThrow(/at least 32 characters/);
  });

  it('rejects the example placeholder secret in production only', () => {
    const placeholder = 'change-me-to-a-long-random-string-please';
    expect(() => validateEnv({ ...base, JWT_ACCESS_SECRET: placeholder, NODE_ENV: 'production' })).toThrow(
      /placeholder/,
    );
    expect(() => validateEnv({ ...base, JWT_ACCESS_SECRET: placeholder, NODE_ENV: 'development' })).not.toThrow();
  });

  it('rejects malformed durations', () => {
    expect(() => validateEnv({ ...base, JWT_ACCESS_EXPIRES_IN: '15 minutes' })).toThrow(/JWT_ACCESS_EXPIRES_IN/);
  });

  it('rejects a non-integer PORT', () => {
    expect(() => validateEnv({ ...base, PORT: 'abc' })).toThrow(/PORT must be an integer/);
  });
});
