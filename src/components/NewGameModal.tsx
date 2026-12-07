import { useEffect, useState } from 'react';
import { Bot, ChevronDown, Clock, Globe, KeyRound, PlusCircle, Server, Users, X } from 'lucide-react';
import { extractRoomCode, getDefaultWsUrl } from '../engine/onlineClient';
import {
  DIFFICULTY_PRESETS,
  TIME_CONTROLS,
  type ColorChoice,
  type DifficultyId,
  type GameMode,
  type TimeControlId,
} from '../types/chess';

export type NewGamePayload =
  | {
      mode: 'bot' | 'local';
      difficulty: DifficultyId;
      colorChoice: ColorChoice;
      timeControlId: TimeControlId;
    }
  | {
      mode: 'online';
      action: 'create';
      colorChoice: ColorChoice;
      timeControlId: TimeControlId;
      allowHints: boolean;
      wsUrl: string;
    }
  | {
      mode: 'online';
      action: 'join';
      roomCode: string;
      wsUrl: string;
    };

interface NewGameModalProps {
  open: boolean;
  initialMode: GameMode;
  initialDifficulty: DifficultyId;
  initialColorChoice: ColorChoice;
  initialTimeControlId: TimeControlId;
  onClose: () => void;
  onStart: (payload: NewGamePayload) => void;
}

export function NewGameModal({
  open,
  initialMode,
  initialDifficulty,
  initialColorChoice,
  initialTimeControlId,
  onClose,
  onStart,
}: NewGameModalProps) {
  const [mode, setMode] = useState<GameMode>(initialMode);
  const [difficulty, setDifficulty] = useState<DifficultyId>(initialDifficulty);
  const [colorChoice, setColorChoice] = useState<ColorChoice>(initialColorChoice);
  const [timeControlId, setTimeControlId] = useState<TimeControlId>(initialTimeControlId);

  const [onlineAction, setOnlineAction] = useState<'create' | 'join'>('create');
  const [allowHints, setAllowHints] = useState(false);
  const [joinInput, setJoinInput] = useState('');
  const [wsUrl, setWsUrl] = useState(() => getDefaultWsUrl());
  const [showServerConfig, setShowServerConfig] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setDifficulty(initialDifficulty);
      setColorChoice(initialColorChoice);
      setTimeControlId(initialTimeControlId);
      setWsUrl(getDefaultWsUrl());
      setJoinInput('');
    }
  }, [open, initialMode, initialDifficulty, initialColorChoice, initialTimeControlId]);

  if (!open) return null;

  const extractedCode = extractRoomCode(joinInput);
  const canJoinOnline = mode === 'online' && onlineAction === 'join' && extractedCode.length === 6;

  const handleSubmit = () => {
    if (mode === 'online') {
      if (onlineAction === 'create') {
        onStart({
          mode: 'online',
          action: 'create',
          colorChoice,
          timeControlId,
          allowHints,
          wsUrl,
        });
      } else if (extractedCode.length === 6) {
        onStart({
          mode: 'online',
          action: 'join',
          roomCode: extractedCode,
          wsUrl,
        });
      }
      return;
    }

    onStart({
      mode,
      difficulty,
      colorChoice,
      timeControlId,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Новая партия"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <h2 className="text-lg font-bold text-slate-100">Новая партия</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Mode */}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Режим игры
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setMode('bot')}
                className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                  mode === 'bot'
                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <Bot className="w-5 h-5" />
                <span>Против бота</span>
              </button>

              <button
                type="button"
                onClick={() => setMode('local')}
                className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                  mode === 'local'
                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <Users className="w-5 h-5" />
                <span>Вдвоём</span>
              </button>

              <button
                type="button"
                onClick={() => setMode('online')}
                className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                  mode === 'online'
                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <Globe className="w-5 h-5" />
                <span>Онлайн</span>
              </button>
            </div>
          </div>

          {/* Online sub-tabs */}
          {mode === 'online' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-950/70 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setOnlineAction('create')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                    onlineAction === 'create'
                      ? 'bg-slate-800 text-emerald-300 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <PlusCircle className="w-4 h-4" />
                  Создать комнату
                </button>
                <button
                  type="button"
                  onClick={() => setOnlineAction('join')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                    onlineAction === 'join'
                      ? 'bg-slate-800 text-emerald-300 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <KeyRound className="w-4 h-4" />
                  Войти по коду
                </button>
              </div>

              {onlineAction === 'join' && (
                <div>
                  <label
                    htmlFor="room-code-input"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2"
                  >
                    Код комнаты или ссылка
                  </label>
                  <input
                    id="room-code-input"
                    type="text"
                    value={joinInput}
                    onChange={(e) => setJoinInput(e.target.value)}
                    placeholder="Например: K7P4MX или ?room=K7P4MX"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 focus:outline-none text-slate-100 font-mono text-sm placeholder:font-sans placeholder:text-slate-500"
                  />
                  {joinInput.trim().length > 0 && (
                    <p className="mt-1.5 text-xs text-slate-400">
                      Распознанный код:{' '}
                      <span className="font-mono font-bold text-emerald-400">
                        {extractedCode || '—'}
                      </span>
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Bot difficulty */}
          {mode === 'bot' && (
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Сложность бота (Stockfish 19)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {DIFFICULTY_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setDifficulty(preset.id)}
                    className={`text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
                      difficulty === preset.id
                        ? 'bg-emerald-500/15 border-emerald-500 text-slate-100'
                        : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-sm font-semibold">{preset.label}</span>
                      <span className="text-[11px] font-mono text-emerald-400">
                        {preset.eloLabel}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                      {preset.description}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Side selector (for bot or creating online room) */}
          {(mode === 'bot' || (mode === 'online' && onlineAction === 'create')) && (
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Цвет фигур
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'w', label: 'Белые' },
                    { id: 'random', label: 'Случайно' },
                    { id: 'b', label: 'Чёрные' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setColorChoice(item.id)}
                    className={`py-2 px-3 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                      colorChoice === item.id
                        ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                        : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Time control (not needed when joining an existing online room) */}
          {!(mode === 'online' && onlineAction === 'join') && (
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                <Clock className="w-3.5 h-3.5" />
                <span>Контроль времени</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {TIME_CONTROLS.map((tc) => (
                  <button
                    key={tc.id}
                    type="button"
                    onClick={() => setTimeControlId(tc.id)}
                    className={`py-2 px-2.5 rounded-xl border text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                      timeControlId === tc.id
                        ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300 font-semibold'
                        : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {tc.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Online options: training hints + server URL */}
          {mode === 'online' && (
            <div className="space-y-3 pt-1">
              {onlineAction === 'create' && (
                <label className="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allowHints}
                    onChange={(e) => setAllowHints(e.target.checked)}
                    className="w-4 h-4 rounded accent-emerald-500 cursor-pointer"
                  />
                  <span>Разрешить подсказки Stockfish (тренировочная партия)</span>
                </label>
              )}

              <div className="border border-slate-800 rounded-xl bg-slate-950/50 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowServerConfig((prev) => !prev)}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Server className="w-3.5 h-3.5" />
                    <span>Адрес сервера WebSocket</span>
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      showServerConfig ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {showServerConfig && (
                  <div className="px-3 pb-3 pt-1">
                    <input
                      type="text"
                      value={wsUrl}
                      onChange={(e) => setWsUrl(e.target.value)}
                      placeholder="wss://chess-ws.example.com/ws"
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 focus:border-emerald-500 focus:outline-none text-xs font-mono text-slate-200"
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-slate-800 bg-slate-950/40 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={mode === 'online' && onlineAction === 'join' && !canJoinOnline}
            className="px-5 py-2 rounded-xl text-sm font-bold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 transition-colors cursor-pointer"
          >
            {mode === 'online'
              ? onlineAction === 'create'
                ? 'Создать комнату'
                : 'Войти в комнату'
              : 'Начать партию'}
          </button>
        </div>
      </div>
    </div>
  );
}
