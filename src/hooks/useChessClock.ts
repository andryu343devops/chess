import { useEffect, useRef } from 'react';
import { tickClock } from '../engine/clockUtils';
import type { ClockState, PlayerColor } from '../types/chess';

interface UseChessClockOptions {
  enabled: boolean;
  clock: ClockState;
  setClock: React.Dispatch<React.SetStateAction<ClockState>>;
  onTimeout: (loserColor: PlayerColor) => void;
}

export function useChessClock({ enabled, clock, setClock, onTimeout }: UseChessClockOptions): void {
  const lastTickRef = useRef<number | null>(null);
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;

  useEffect(() => {
    if (!enabled || !clock.running || !clock.active) {
      lastTickRef.current = null;
      return;
    }

    lastTickRef.current = Date.now();

    const intervalId = window.setInterval(() => {
      const now = Date.now();
      const prev = lastTickRef.current ?? now;
      const elapsed = now - prev;
      lastTickRef.current = now;

      if (elapsed <= 0) return;

      setClock((current) => tickClock(current, elapsed).nextClock);
    }, 100);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [enabled, clock.running, clock.active, setClock]);

  useEffect(() => {
    if (!enabled) return;
    if (clock.w === 0) {
      onTimeoutRef.current('w');
    } else if (clock.b === 0) {
      onTimeoutRef.current('b');
    }
  }, [enabled, clock.w, clock.b]);
}
