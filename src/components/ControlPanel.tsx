import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Flag,
  Handshake,
  Lightbulb,
  LogOut,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trophy,
  Undo2,
} from 'lucide-react';
import type { OnlineConnectionStatus } from '../engine/onlineClient';
import type { GameOutcome, HintResult, MoveRecord, PlayerColor } from '../types/chess';
import type { OnlineRoomSnapshot } from '../types/online';

export interface OnlineControlProps {
  room: OnlineRoomSnapshot;
  yourColor: PlayerColor;
  connectionStatus: OnlineConnectionStatus;
  shareUrl: string;
  onRespondUndo: (accept: boolean) => void;
  onOfferDraw: () => void;
  onRespondDraw: (accept: boolean) => void;
  onRespondRematch: (accept: boolean) => void;
  onLeaveRoom: () => void;
}

interface ControlPanelProps {
  moves: MoveRecord[];
  outcome: GameOutcome;
  isBotMode: boolean;
  isBotThinking: boolean;
  isHintLoading: boolean;
  hint: HintResult | null;
  canUndo: boolean;
  canRequestHint: boolean;
  hintDisabledReason?: string;
  canResign: boolean;
  online?: OnlineControlProps;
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
  hintDisabledReason,
  canResign,
  online,
  onRequestHint,
  onUndo,
  onFlipBoard,
  onResign,
  onRematch,
  onOpenNewGame,
}: ControlPanelProps) {
  const [confirmResign, setConfirmResign] = useState(false);
  const [copied, setCopied] = useState(false);
  const historyListRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setConfirmResign(false);
  }, [outcome.status, moves.length]);

  useEffect(() => {
    const list = historyListRef.current;
    if (list) {
      list.scrollTop = list.scrollHeight;
    }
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

  const incomingUndo = online?.room.pendingUndoFrom && online.room.pendingUndoFrom !== online.yourColor;
  const outgoingUndo = online?.room.pendingUndoFrom === online?.yourColor;
  const incomingDraw = online?.room.pendingDrawFrom && online.room.pendingDrawFrom !== online.yourColor;
  const outgoingDraw = online?.room.pendingDrawFrom === online?.yourColor;
  const incomingRematch =
    online?.room.pendingRematchFrom && online.room.pendingRematchFrom !== online.yourColor;
  const outgoingRematch = online?.room.pendingRematchFrom === online?.yourColor;

  const handleCopyInvite = async () => {
    if (!online) return;
    try {
      await navigator.clipboard.writeText(online.shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <aside className="flex flex-col gap-3 bg-slate-900/80 border border-slate-800 rounded-2xl p-4 shadow-xl h-full">
      {/* Online Room Header */}
      {online && (
        <div
          data-testid="online-room-card"
          className="rounded-xl p-3 bg-slate-950/80 border border-slate-800 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Комната</span>
              <span
                data-testid="room-code-badge"
                className="font-mono text-sm font-bold tracking-wider px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-emerald-300"
              >
                {online.room.roomCode}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="copy-invite-btn"
                onClick={() => void handleCopyInvite()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Скопировано' : 'Ссылка'}</span>
              </button>
              <button
                type="button"
                onClick={online.onLeaveRoom}
                title="Выйти из комнаты"
                aria-label="Выйти из комнаты"
                className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {online.room.status === 'waiting' && (
            <div
              data-testid="waiting-opponent-banner"
              className="text-xs text-amber-300/95 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-2"
            >
              Ожидаем друга... Скопируйте ссылку и отправьте ему, чтобы начать партию.
            </div>
          )}

          {online.connectionStatus === 'reconnecting' && (
            <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
              Переподключение к серверу...
            </div>
          )}
        </div>
      )}

      {/* Incoming / Outgoing Online Requests */}
      {incomingUndo && online && (
        <div
          data-testid="incoming-undo-card"
          className="rounded-xl p-3 bg-amber-500/10 border border-amber-500/40 space-y-2"
        >
          <div className="text-xs font-semibold text-amber-200">
            Соперник просит отменить ход
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => online.onRespondUndo(true)}
              className="py-1.5 px-2.5 rounded-lg text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer"
            >
              Принять
            </button>
            <button
              type="button"
              onClick={() => online.onRespondUndo(false)}
              className="py-1.5 px-2.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
            >
              Отклонить
            </button>
          </div>
        </div>
      )}

      {incomingDraw && online && (
        <div
          data-testid="incoming-draw-card"
          className="rounded-xl p-3 bg-sky-500/10 border border-sky-500/40 space-y-2"
        >
          <div className="text-xs font-semibold text-sky-200">
            Соперник предлагает ничью
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => online.onRespondDraw(true)}
              className="py-1.5 px-2.5 rounded-lg text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer"
            >
              Принять
            </button>
            <button
              type="button"
              onClick={() => online.onRespondDraw(false)}
              className="py-1.5 px-2.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
            >
              Отклонить
            </button>
          </div>
        </div>
      )}

      {incomingRematch && online && (
        <div
          data-testid="incoming-rematch-card"
          className="rounded-xl p-3 bg-emerald-500/10 border border-emerald-500/40 space-y-2"
        >
          <div className="text-xs font-semibold text-emerald-200">
            Соперник предлагает реванш (со сменой цвета)
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => online.onRespondRematch(true)}
              className="py-1.5 px-2.5 rounded-lg text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer"
            >
              Принять
            </button>
            <button
              type="button"
              onClick={() => online.onRespondRematch(false)}
              className="py-1.5 px-2.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
            >
              Отклонить
            </button>
          </div>
        </div>
      )}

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
              disabled={Boolean(outgoingRematch || incomingRematch)}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              {outgoingRematch ? 'Ожидаем...' : 'Реванш'}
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
            <div className="text-sm font-semibold text-slate-100">
              {online?.room.status === 'waiting' ? 'Комната создана' : outcome.title}
            </div>
            <div className="text-xs text-slate-400">
              {online?.room.status === 'waiting'
                ? 'Ждём подключения соперника'
                : isBotMode && isBotThinking
                  ? 'Stockfish рассчитывает ход...'
                  : outcome.subtitle}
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
          title={hintDisabledReason}
          className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed bg-slate-800/90 hover:bg-slate-700/90 border-slate-700 text-amber-300"
        >
          <Lightbulb className={`w-4 h-4 ${isHintLoading ? 'animate-pulse' : ''}`} />
          <span>{isHintLoading ? 'Думаю...' : 'Подсказка'}</span>
        </button>

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo || Boolean(outgoingUndo || incomingUndo)}
          className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed bg-slate-800/90 hover:bg-slate-700/90 border-slate-700 text-slate-100"
        >
          <Undo2 className="w-4 h-4 shrink-0" />
          <span className="truncate">
            {outgoingUndo ? 'Запрос...' : online ? 'Попросить отмену' : 'Отменить'}
          </span>
        </button>

        <button
          type="button"
          onClick={onFlipBoard}
          className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border transition-colors cursor-pointer bg-slate-800/90 hover:bg-slate-700/90 border-slate-700 text-slate-200"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Перевернуть</span>
        </button>

        {online && (
          <button
            type="button"
            onClick={online.onOfferDraw}
            disabled={
              isGameOver ||
              online.room.status !== 'playing' ||
              Boolean(outgoingDraw || incomingDraw)
            }
            className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed bg-slate-800/90 hover:bg-slate-700/90 border-slate-700 text-sky-300"
          >
            <Handshake className="w-4 h-4" />
            <span>{outgoingDraw ? 'Ничья?' : 'Ничья'}</span>
          </button>
        )}

        {confirmResign ? (
          <div className="flex items-center gap-1 col-span-2 sm:col-span-1 lg:col-span-2">
            <button
              type="button"
              onClick={() => {
                setConfirmResign(false);
                onResign();
              }}
              className="flex-1 px-2 py-2 rounded-xl text-xs font-semibold bg-red-600 hover:bg-red-500 text-white transition-colors cursor-pointer"
            >
              Точно сдаться?
            </button>
            <button
              type="button"
              onClick={() => setConfirmResign(false)}
              className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors cursor-pointer"
            >
              Нет
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmResign(true)}
            disabled={!canResign}
            className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed bg-slate-800/90 hover:bg-red-950/70 hover:border-red-500/40 hover:text-red-300 border-slate-700 text-slate-300 ${
              online ? 'col-span-2 sm:col-span-4 lg:col-span-2' : ''
            }`}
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

        <div
          ref={historyListRef}
          className="flex-1 overflow-y-auto p-2 space-y-0.5 text-sm font-mono"
        >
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
        </div>
      </div>
    </aside>
  );
}
