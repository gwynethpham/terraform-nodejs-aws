const UNIT_SECONDS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };

/** Parses durations like "15m", "12h", "7d" into seconds. */
export function durationToSeconds(value: string): number {
  const match = /^(\d+)\s*([smhd])$/.exec(value.trim());
  if (!match) {
    throw new Error(`Invalid duration "${value}". Expected e.g. 15m, 12h, 7d.`);
  }
  return Number(match[1]) * UNIT_SECONDS[match[2]];
}
