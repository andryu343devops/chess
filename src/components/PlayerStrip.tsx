import type { PieceSymbol } from 'chess.js';
import { formatClock } from '../engine/clockUtils';
import type { PlayerColor } from '../types/chess';
import { PieceSvg } from './PieceSvg';

interface PlayerStripProps {
  name: string;
  subtitle?: string;
  color: PlayerColor;
  isActiveTurn: boolean;
  isThinking?: boolean;
  connectionStatus?: 'online' | 'offline' | 'waiting';
  hasClock: boolean;
  clockMs: number;
  capturedPieces: PieceSymbol[];
  advantage: number;
  testId?: string;
}

export function PlayerStrip({
  name,
  subtitle,
  color,
  isActiveTurn,
  isThinking = false,
  connectionStatus,
  hasClock,
  clockMs,
  capturedPieces,
  advantage,
  testId,
}: PlayerStripProps) {
  const isLowTime = hasClock && clockMs > 0 && clockMs < 20_000;
  const isFlagged = hasClock && clockMs === 0;
  const capturedColor: PlayerColor = color === 'w' ? 'b' : 'w';

  return (
    <div
      data-testid={testId}
      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border transition-colors ${
        isActiveTurn
          ? 'bg-slate-800/90 border-emerald-500/45 shadow-lg shadow-emerald-950/20'
          : 'bg-slate-900/75 border-slate-800'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
            color === 'w'
              ? 'bg-slate-100 border-slate-300 text-slate-900'
              : 'bg-slate-800 border-slate-600 text-slate-100'
          }`}
        >
          <div className="w-6 h-6">
            <PieceSvg color={color} type="k" />
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-sm sm:text-base text-slate-100 truncate">
              {name}
            </span>
            {subtitle && (
              <span className="text-xs px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 truncate">
                {subtitle}
              </span>
            )}
            {connectionStatus === 'online' && (
              <span className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                В сети
              </span>
            )}
            {connectionStatus === 'offline' && (
              <span className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                Не в сети
              </span>
            )}
            {connectionStatus === 'waiting' && (
              <span className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                Ожидание...
              </span>
            )}
            {isThinking ? (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                Думает...
              </span>
            ) : (
              isActiveTurn && (
                <span
                  className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"
                  title="Активный ход"
                />
              )
            )}
          </div>

          <div className="flex items-center gap-1 min-h-[18px] mt-0.5 flex-wrap">
            {capturedPieces.map((piece, idx) => (
              <div key={`${piece}-${idx}`} className="w-4 h-4 opacity-90">
                <PieceSvg color={capturedColor} type={piece} />
              </div>
            ))}
            {advantage > 0 && (
              <span className="text-xs font-semibold text-emerald-400 ml-1">+{advantage}</span>
            )}
          </div>
        </div>
      </div>

      {hasClock && (
        <div
          data-testid={testId ? `${testId}-clock` : undefined}
          className={`font-mono text-base sm:text-lg font-bold px-3 py-1.5 rounded-lg border shrink-0 tabular-nums transition-colors ${
            isFlagged
              ? 'bg-red-950/80 border-red-500/60 text-red-300'
              : isLowTime && isActiveTurn
                ? 'bg-red-950/70 border-red-500/50 text-red-300'
                : isActiveTurn
                  ? 'bg-slate-950 border-emerald-500/50 text-emerald-300'
                  : 'bg-slate-950/70 border-slate-800 text-slate-400'
          }`}
        >
          {formatClock(clockMs)}
        </div>
      )}
    </div>
  );
}
