import { describe, expect, it } from 'vitest';
import { applyMoveClock, createInitialClock, formatClock, tickClock } from '../clockUtils';

describe('clockUtils', () => {
  it('formats clocks with MM:SS above 20s and tenths below 20s', () => {
    expect(formatClock(300_000)).toBe('05:00');
    expect(formatClock(65_000)).toBe('01:05');
    expect(formatClock(19_400)).toBe('0:19.4');
    expect(formatClock(0)).toBe('0:00.0');
  });

  it('applies increment and switches active clock on move', () => {
    const initial = createInitialClock('blitz_3_2');
    expect(initial).toEqual({ w: 180_000, b: 180_000, active: null, running: false });

    const afterWhite = applyMoveClock(initial, 'w', 2_000, true, false);
    expect(afterWhite).toEqual({
      w: 182_000,
      b: 180_000,
      active: 'b',
      running: true,
    });

    const afterGameOver = applyMoveClock(afterWhite, 'b', 2_000, true, true);
    expect(afterGameOver).toEqual({
      w: 182_000,
      b: 182_000,
      active: null,
      running: false,
    });
  });

  it('ticks down active side and reports timeout at zero', () => {
    const running = { w: 500, b: 10_000, active: 'w' as const, running: true };
    const mid = tickClock(running, 200);
    expect(mid.timedOutColor).toBeNull();
    expect(mid.nextClock.w).toBe(300);

    const end = tickClock(mid.nextClock, 400);
    expect(end.timedOutColor).toBe('w');
    expect(end.nextClock).toEqual({
      w: 0,
      b: 10_000,
      active: null,
      running: false,
    });
  });
});
