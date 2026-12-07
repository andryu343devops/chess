import { TIME_CONTROLS, type ClockState, type PlayerColor, type TimeControlId, type TimeControlPreset } from '../types/chess';

export function getTimeControlPreset(id: TimeControlId): TimeControlPreset {
  return TIME_CONTROLS.find((preset) => preset.id === id) ?? TIME_CONTROLS[0];
}

export function createInitialClock(timeControlId: TimeControlId): ClockState {
  const preset = getTimeControlPreset(timeControlId);
  return {
    w: preset.initialMs,
    b: preset.initialMs,
    active: null,
    running: false,
  };
}

export function formatClock(ms: number): string {
  const clamped = Math.max(0, Math.ceil(ms));
  if (clamped < 20_000) {
    const totalTenths = Math.ceil(Math.max(0, ms) / 100);
    const seconds = Math.floor(totalTenths / 10);
    const tenths = totalTenths % 10;
    return `0:${String(seconds).padStart(2, '0')}.${tenths}`;
  }

  const totalSeconds = Math.floor(clamped / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function applyMoveClock(
  clock: ClockState,
  movedColor: PlayerColor,
  incrementMs: number,
  hasClock: boolean,
  isGameOver: boolean
): ClockState {
  if (!hasClock) {
    return {
      w: 0,
      b: 0,
      active: null,
      running: false,
    };
  }

  const nextColor: PlayerColor = movedColor === 'w' ? 'b' : 'w';
  const movedRemaining = Math.max(0, clock[movedColor] + incrementMs);

  return {
    ...clock,
    [movedColor]: movedRemaining,
    active: isGameOver ? null : nextColor,
    running: !isGameOver,
  };
}

export function tickClock(
  clock: ClockState,
  elapsedMs: number
): { nextClock: ClockState; timedOutColor: PlayerColor | null } {
  if (!clock.running || !clock.active || elapsedMs <= 0) {
    return { nextClock: clock, timedOutColor: null };
  }

  const active = clock.active;
  const remaining = Math.max(0, clock[active] - elapsedMs);

  if (remaining === 0) {
    return {
      nextClock: {
        ...clock,
        [active]: 0,
        active: null,
        running: false,
      },
      timedOutColor: active,
    };
  }

  return {
    nextClock: {
      ...clock,
      [active]: remaining,
    },
    timedOutColor: null,
  };
}
