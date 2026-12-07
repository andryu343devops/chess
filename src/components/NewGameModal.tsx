import { useEffect, useState } from 'react';
import { Bot, Clock, Globe, Users, X } from 'lucide-react';
import {
  DIFFICULTY_PRESETS,
  TIME_CONTROLS,
  type ColorChoice,
  type DifficultyId,
  type GameMode,
  type TimeControlId,
} from '../types/chess';

interface NewGameModalProps {
  open: boolean;
  initialMode: Exclude<GameMode, 'online'>;
  initialDifficulty: DifficultyId;
  initialColorChoice: ColorChoice;
  initialTimeControlId: TimeControlId;
  onClose: () => void;
  onStart: (settings: {
    mode: Exclude<GameMode, 'online'>;
    difficulty: DifficultyId;
    colorChoice: ColorChoice;
    timeControlId: TimeControlId;
  }) => void;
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
  const [mode, setMode] = useState<Exclude<GameMode, 'online'>>(initialMode);
  const [difficulty, setDifficulty] = useState<DifficultyId>(initialDifficulty);
  const [colorChoice, setColorChoice] = useState<ColorChoice>(initialColorChoice);
  const [timeControlId, setTimeControlId] = useState<TimeControlId>(initialTimeControlId);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setDifficulty(initialDifficulty);
      setColorChoice(initialColorChoice);
      setTimeControlId(initialTimeControlId);
    }
  }, [open, initialMode, initialDifficulty, initialColorChoice, initialTimeControlId]);

  if (!open) return null;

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
                disabled
                title="Появится на следующем этапе"
                className="flex flex-col items-center gap-1 p-3 rounded-xl border border-slate-800/80 bg-slate-950/35 text-slate-500 cursor-not-allowed"
              >
                <Globe className="w-5 h-5" />
                <span className="text-sm font-semibold">Онлайн</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                  Скоро
                </span>
              </button>
            </div>
          </div>

          {/* Bot difficulty & color */}
          {mode === 'bot' && (
            <>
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
            </>
          )}

          {/* Time control */}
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
            onClick={() =>
              onStart({
                mode,
                difficulty,
                colorChoice,
                timeControlId,
              })
            }
            className="px-5 py-2 rounded-xl text-sm font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer"
          >
            Начать партию
          </button>
        </div>
      </div>
    </div>
  );
}
