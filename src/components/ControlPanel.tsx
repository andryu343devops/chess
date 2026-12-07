import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Flag,
  Lightbulb,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trophy,
  Undo2,
} from 'lucide-react';
import type { GameOutcome, HintResult, MoveRecord } from '../types/chess';

interface ControlPanelProps {
  moves: MoveRecord[];
  outcome: GameOutcome;
  isBotMode: boolean;
  isBotThinking: boolean;
  isHintLoading: boolean;
  hint: HintResult | null;
  canUndo: boolean;
  canRequestHint: boolean;
  canResign: boolean;
  onRequestHint: () => void;
  onUndo: () => void;
  onFlipBoard: () => void;
  onResign: () => void;
  onRematch: () => void;
  onOpenNewGame: () => void;
}

function formatEval(hint: HintResult): string {
  if (hint.scoreMate !== undefined) {
    return hint.scoreMate > 0 ? `+M${hint.scoreMate}` : `-M${Math.abs(hint.scoreMate)}`;
  }
  if (hint.scoreCp !== undefined) {
    const pawns = (hint.scoreCp / 100).toFixed(1);
    return hint.scoreCp > 0 ? `+${pawns}` : pawns;
  }
  return '';
}

export function ControlPanel({
  moves,
  outcome,
  isBotMode,
  isBotThinking,
  isHintLoading,
  hint,
  canUndo,
  canRequestHint,
  canResign,
  onRequestHint,
  onUndo,
  onFlipBoard,
  onResign,
  onRematch,
  onOpenNewGame,
}: ControlPanelProps) {
  const [confirmResign, setConfirmResign] = useState(false);
  const historyEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setConfirmResign(false);
  }, [outcome.status, moves.length]);

  useEffect(() => {
    historyEndRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [moves.length]);

  const movePairs = useMemo(() => {
    const pairs: Array<{ number: number; white?: MoveRecord; black?: MoveRecord }> = [];
    for (let i = 0; i < moves.length; i += 2) {
      pairs.push({
        number: Math.floor(i / 2) + 1,
        white: moves[i],
        black: moves[i + 1],
      });
    }
    return pairs;
  }, [moves]);

  const isGameOver = outcome.status !== 'playing';
  const hintEval = hint ? formatEval(hint) : '';

  return (
    <aside className="flex flex-col gap-3 bg-slate-900/80 border border-slate-800 rounded-2xl p-4 shadow-xl h-full">
      {/* Status / Game Over Card */}
      {isGameOver ? (
        <div
          data-testid="game-over-banner"
          className="rounded-xl p-4 bg-gradient-to-br from-emerald-500/15 via-slate-800/90 to-slate-900 border border-emerald-500/40"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0 text-emerald-300">
              <Trophy className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-base font-bold text-slate-100">{outcome.title}</div>
              <div className="text-sm text-slate-300">{outcome.subtitle}</div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-3">
            <button
              type="button"
              onClick={onRematch}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Реванш
            </button>
            <button
              type="button"
              onClick={onOpenNewGame}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium text-sm border border-slate-700 transition-colors cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              Новая
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
          <div>
            <div className="text-sm font-semibold text-slate-100">{outcome.title}</div>
            <div className="text-xs text-slate-400">
              {isBotMode && isBotThinking ? 'Stockfish рассчитывает ход...' : outcome.subtitle}
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenNewGame}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Новая партия
          </button>
        </div>
      )}

      {/* Action buttons */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onRequestHint}
          disabled={!canRequestHint || isHintLoading}
          className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed bg-slate-800/90 hover:bg-slate-700/90 border-slate-700 text-amber-300"
        >
          <Lightbulb className={`w-4 h-4 ${isHintLoading ? 'animate-pulse' : ''}`} />
          <span>{isHintLoading ? 'Думаю...' : 'Подсказка'}</span>
        </button>

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed bg-slate-800/90 hover:bg-slate-700/90 border-slate-700 text-slate-100"
        >
          <Undo2 className="w-4 h-4" />
          <span>Отменить</span>
        </button>

        <button
          type="button"
          onClick={onFlipBoard}
          className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border transition-colors cursor-pointer bg-slate-800/90 hover:bg-slate-700/90 border-slate-700 text-slate-200"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Перевернуть</span>
        </button>

        {confirmResign ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setConfirmResign(false);
                onResign();
              }}
              className="flex-1 px-2 py-2 rounded-xl text-xs font-semibold bg-red-600 hover:bg-red-500 text-white transition-colors cursor-pointer"
            >
              Точно?
            </button>
            <button
              type="button"
              onClick={() => setConfirmResign(false)}
              className="px-2.5 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors cursor-pointer"
            >
              Нет
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmResign(true)}
            disabled={!canResign}
            className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed bg-slate-800/90 hover:bg-red-950/70 hover:border-red-500/40 hover:text-red-300 border-slate-700 text-slate-300"
          >
            <Flag className="w-4 h-4" />
            <span>Сдаться</span>
          </button>
        )}
      </div>

      {/* Hint output */}
      {hint && (
        <div
          data-testid="hint-banner"
          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-sm"
        >
          <div className="flex items-center gap-2 text-emerald-200">
            <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              Лучший ход: <strong className="font-mono text-white">{hint.san ?? `${hint.from}${hint.to}`}</strong>
            </span>
          </div>
          {hintEval && (
            <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-950 text-emerald-300 border border-emerald-500/30">
              {hintEval}
            </span>
          )}
        </div>
      )}

      {/* Move History */}
      <div className="flex flex-col flex-1 min-h-[180px] max-h-[340px] lg:max-h-[420px] rounded-xl bg-slate-950/70 border border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 bg-slate-900/60">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            История ходов
          </span>
          <span className="text-xs text-slate-500">{moves.length} полуходов</span>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-0.5 text-sm font-mono">
          {movePairs.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs font-sans text-slate-500 py-8">
              Сделайте первый ход на доске
            </div>
          ) : (
            movePairs.map((pair) => (
              <div
                key={pair.number}
                className="grid grid-cols-[36px_1fr_1fr] items-center px-2 py-1 rounded hover:bg-slate-800/50"
              >
                <span className="text-slate-500 text-xs">{pair.number}.</span>
                <span className="text-slate-100 font-medium">{pair.white?.san ?? ''}</span>
                <span className="text-slate-300">{pair.black?.san ?? ''}</span>
              </div>
            ))
          )}
          <div ref={historyEndRef} />
        </div>
      </div>
    </aside>
  );
}
