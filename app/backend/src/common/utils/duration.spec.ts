import { durationToSeconds } from './duration';

describe('durationToSeconds', () => {
  it.each([
    ['30s', 30],
    ['15m', 900],
    ['12h', 43_200],
    ['7d', 604_800],
    [' 5 m ', 300],
  ])('parses %p as %p seconds', (input, expected) => {
    expect(durationToSeconds(input)).toBe(expected);
  });

  it.each(['', '15', 'm', '1w', '-5m', '1.5h', 'abc'])('rejects %p', (input) => {
    expect(() => durationToSeconds(input)).toThrow(/Invalid duration/);
  });
});
