import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { Crown, Palette, Volume2, VolumeX } from 'lucide-react';
import { ChessBoard } from './components/ChessBoard';
import { ControlPanel } from './components/ControlPanel';
import { NewGameModal } from './components/NewGameModal';
import { PlayerStrip } from './components/PlayerStrip';
import {
  computeUndoCount,
  createChessFromMoves,
  getCapturedMaterial,
  getCheckedKingSquare,
  getGameOutcome,
  getLegalTargets,
  moveToUci,
  needsPromotion,
} from './engine/chessSession';
import { applyMoveClock, createInitialClock, getTimeControlPreset } from './engine/clockUtils';
import { soundManager } from './engine/sound';
import { isStockfishCancelled, stockfishService } from './engine/stockfishService';
import { useChessClock } from './hooks/useChessClock';
import {
  BOARD_THEMES,
  DIFFICULTY_PRESETS,
  type BoardThemeId,
  type ClockState,
  type ColorChoice,
  type DifficultyId,
  type GameConfig,
  type GameMode,
  type HintResult,
  type MoveRecord,
  type PlayerColor,
  type TimeControlId,
} from './types/chess';

const SESSION_STORAGE_KEY = 'chess.session.v1';
const THEME_STORAGE_KEY = 'chess.theme.v1';

interface SavedSession {
  config: GameConfig;
  moves: MoveRecord[];
  clock: ClockState;
  flipped: boolean;
  timeoutLoser: PlayerColor | null;
  resignedBy: PlayerColor | null;
}

function resolvePlayerColor(choice: ColorChoice): PlayerColor {
  if (choice === 'random') {
    return Math.random() < 0.5 ? 'w' : 'b';
  }
  return choice;
}

function getDefaultConfig(): GameConfig {
  return {
    mode: 'bot',
    difficulty: 'casual',
    colorChoice: 'w',
    playerColor: 'w',
    timeControlId: 'blitz_5_0',
  };
}

function loadSavedSession(): SavedSession {
  const fallbackConfig = getDefaultConfig();
  const fallback: SavedSession = {
    config: fallbackConfig,
    moves: [],
    clock: createInitialClock(fallbackConfig.timeControlId),
    flipped: false,
    timeoutLoser: null,
    resignedBy: null,
  };

  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SavedSession>;
    if (!parsed.config || !Array.isArray(parsed.moves) || !parsed.clock) {
      return fallback;
    }
    // Validate moves by replaying them
    const chess = createChessFromMoves(parsed.moves);
    const hasClock = getTimeControlPreset(parsed.config.timeControlId).initialMs > 0;
    const isOver = Boolean(parsed.timeoutLoser || parsed.resignedBy || chess.isGameOver());

    return {
      config: parsed.config,
      moves: parsed.moves,
      clock: {
        w: parsed.clock.w,
        b: parsed.clock.b,
        active: isOver || !hasClock || parsed.moves.length === 0 ? null : chess.turn(),
        running: hasClock && !isOver && parsed.moves.length > 0,
      },
      flipped: Boolean(parsed.flipped),
      timeoutLoser: parsed.timeoutLoser ?? null,
      resignedBy: parsed.resignedBy ?? null,
    };
  } catch {
    return fallback;
  }
}

function loadSavedTheme(): BoardThemeId {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'wood' || raw === 'tournament' || raw === 'slate') {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'wood';
}

export function App() {
  const initialSession = useMemo(() => loadSavedSession(), []);

  const [config, setConfig] = useState<GameConfig>(initialSession.config);
  const [moves, setMoves] = useState<MoveRecord[]>(initialSession.moves);
  const [clock, setClock] = useState<ClockState>(initialSession.clock);
  const [flipped, setFlipped] = useState<boolean>(initialSession.flipped);
  const [timeoutLoser, setTimeoutLoser] = useState<PlayerColor | null>(initialSession.timeoutLoser);
  const [resignedBy, setResignedBy] = useState<PlayerColor | null>(initialSession.resignedBy);

  const [themeId, setThemeId] = useState<BoardThemeId>(() => loadSavedTheme());
  const [muted, setMuted] = useState<boolean>(() => soundManager.isMuted());
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: PlayerColor;
  } | null>(null);
  const [hint, setHint] = useState<HintResult | null>(null);
  const [isHintLoading, setIsHintLoading] = useState(false);
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [newGameModalOpen, setNewGameModalOpen] = useState(false);

  const gameGenerationRef = useRef(0);

  const chess = useMemo(() => createChessFromMoves(moves), [moves]);
  const outcome = useMemo(
    () => getGameOutcome(chess, { timeoutLoser, resignedBy }),
    [chess, timeoutLoser, resignedBy]
  );
  const isGameOver = outcome.status !== 'playing';
  const timeControl = useMemo(
    () => getTimeControlPreset(config.timeControlId),
    [config.timeControlId]
  );
  const hasClock = timeControl.initialMs > 0;
  const currentTurn = chess.turn();

  const legalTargets = useMemo(() => {
    if (!selectedSquare || isGameOver) return [];
    return getLegalTargets(chess, selectedSquare);
  }, [chess, selectedSquare, isGameOver]);

  const checkedKingSquare = useMemo(() => getCheckedKingSquare(chess), [chess]);
  const capturedMaterial = useMemo(() => getCapturedMaterial(chess), [chess]);
  const lastMove = useMemo(() => {
    if (moves.length === 0) return null;
    const last = moves[moves.length - 1];
    return { from: last.from, to: last.to };
  }, [moves]);

  // Persist session state
  useEffect(() => {
    try {
      const payload: SavedSession = {
        config,
        moves,
        clock,
        flipped,
        timeoutLoser,
        resignedBy,
      };
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }, [config, moves, clock, flipped, timeoutLoser, resignedBy]);

  // Persist board theme
  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeId);
    } catch {
      // ignore
    }
  }, [themeId]);

  // Pre-warm Stockfish worker when in bot mode
  useEffect(() => {
    if (config.mode === 'bot') {
      void stockfishService.init().catch(() => {
        // Error will be surfaced cleanly if a search fails
      });
    }
  }, [config.mode]);

  const handleTimeout = useCallback(
    (loser: PlayerColor) => {
      if (isGameOver) return;
      stockfishService.cancelPending();
      setIsBotThinking(false);
      setIsHintLoading(false);
      setPendingPromotion(null);
      setSelectedSquare(null);
      setTimeoutLoser(loser);
      soundManager.play('gameOver');
    },
    [isGameOver]
  );

  useChessClock({
    enabled: hasClock && !isGameOver,
    clock,
    setClock,
    onTimeout: handleTimeout,
  });

  const commitMove = useCallback(
    (from: Square, to: Square, promotion?: 'q' | 'r' | 'b' | 'n'): boolean => {
      const temp = new Chess(chess.fen());
      let moveResult;
      try {
        moveResult = temp.move({ from, to, promotion });
      } catch {
        return false;
      }

      const nextOver = temp.isGameOver();
      const movedColor = moveResult.color;
      const nextClock = applyMoveClock(
        clock,
        movedColor,
        timeControl.incrementMs,
        hasClock,
        nextOver
      );

      const record: MoveRecord = {
        san: moveResult.san,
        uci: moveToUci(moveResult),
        from: moveResult.from,
        to: moveResult.to,
        color: movedColor,
        promotion: moveResult.promotion,
        fenAfter: temp.fen(),
        clockAfter: {
          w: nextClock.w,
          b: nextClock.b,
        },
      };

      setMoves((prev) => [...prev, record]);
      setClock(nextClock);
      setSelectedSquare(null);
      setPendingPromotion(null);
      setHint(null);
      setEngineError(null);

      if (nextOver) {
        soundManager.play('gameOver');
      } else if (temp.inCheck()) {
        soundManager.play('check');
      } else if (moveResult.isKingsideCastle() || moveResult.isQueensideCastle()) {
        soundManager.play('castle');
      } else if (moveResult.isCapture() || moveResult.isEnPassant()) {
        soundManager.play('capture');
      } else {
        soundManager.play('move');
      }

      return true;
    },
    [chess, clock, timeControl.incrementMs, hasClock]
  );

  // Trigger Stockfish bot move when it's the bot's turn
  useEffect(() => {
    if (config.mode !== 'bot' || isGameOver || currentTurn === config.playerColor) {
      return;
    }

    const gen = gameGenerationRef.current;
    const fen = chess.fen();
    let cancelled = false;

    setIsBotThinking(true);
    setEngineError(null);

    stockfishService
      .requestBotMove(fen, config.difficulty)
      .then((botMove) => {
        if (cancelled || gen !== gameGenerationRef.current) return;
        setIsBotThinking(false);
        commitMove(
          botMove.from,
          botMove.to,
          botMove.promotion as 'q' | 'r' | 'b' | 'n' | undefined
        );
      })
      .catch((err) => {
        if (cancelled || gen !== gameGenerationRef.current || isStockfishCancelled(err)) {
          return;
        }
        setIsBotThinking(false);
        setEngineError('Не удалось получить ход от Stockfish. Попробуйте ещё раз.');
      });

    return () => {
      cancelled = true;
    };
  }, [config.mode, config.playerColor, config.difficulty, currentTurn, isGameOver, chess, commitMove]);

  const isHumanTurn =
    !isGameOver &&
    !isBotThinking &&
    (config.mode === 'local' || currentTurn === config.playerColor);

  const attemptUserMove = useCallback(
    (from: Square, to: Square) => {
      if (!isHumanTurn) return;

      const targets = getLegalTargets(chess, from);
      const target = targets.find((t) => t.square === to);
      if (!target) {
        // If clicked own piece instead, select it
        const clickedPiece = chess.get(to);
        if (clickedPiece && clickedPiece.color === currentTurn) {
          setSelectedSquare(to);
        } else {
          setSelectedSquare(null);
        }
        return;
      }

      if (needsPromotion(chess, from, to)) {
        setPendingPromotion({
          from,
          to,
          color: currentTurn,
        });
        return;
      }

      commitMove(from, to);
    },
    [isHumanTurn, chess, currentTurn, commitMove]
  );

  const handleSelectSquare = useCallback(
    (square: Square) => {
      if (!isHumanTurn) return;

      if (selectedSquare === square) {
        setSelectedSquare(null);
        return;
      }

      if (selectedSquare) {
        const isTarget = legalTargets.some((t) => t.square === square);
        if (isTarget) {
          attemptUserMove(selectedSquare, square);
          return;
        }
      }

      const piece = chess.get(square);
      if (piece && piece.color === currentTurn) {
        setSelectedSquare(square);
      } else {
        setSelectedSquare(null);
      }
    },
    [isHumanTurn, selectedSquare, legalTargets, attemptUserMove, chess, currentTurn]
  );

  const handleChoosePromotion = (piece: 'q' | 'r' | 'b' | 'n') => {
    if (!pendingPromotion) return;
    commitMove(pendingPromotion.from, pendingPromotion.to, piece);
  };

  const handleUndo = () => {
    const undoCount = computeUndoCount(
      config.mode,
      currentTurn,
      config.playerColor,
      moves.length,
      isBotThinking,
      isGameOver
    );
    if (undoCount === 0) return;

    gameGenerationRef.current += 1;
    stockfishService.cancelPending();
    setIsBotThinking(false);
    setIsHintLoading(false);
    setPendingPromotion(null);
    setSelectedSquare(null);
    setHint(null);
    setEngineError(null);
    setTimeoutLoser(null);
    setResignedBy(null);

    const remaining = moves.slice(0, moves.length - undoCount);
    const prevChess = createChessFromMoves(remaining);
    const nextTurn = prevChess.turn();

    setMoves(remaining);
    if (remaining.length === 0) {
      setClock(createInitialClock(config.timeControlId));
    } else {
      const last = remaining[remaining.length - 1];
      setClock({
        w: last.clockAfter.w,
        b: last.clockAfter.b,
        active: hasClock ? nextTurn : null,
        running: hasClock,
      });
    }
    soundManager.play('click');
  };

  const handleRequestHint = () => {
    if (!isHumanTurn || isHintLoading) return;

    const gen = gameGenerationRef.current;
    const fen = chess.fen();
    setIsHintLoading(true);
    setEngineError(null);

    stockfishService
      .requestHint(fen)
      .then((result) => {
        if (gen !== gameGenerationRef.current) return;
        setHint(result);
        setIsHintLoading(false);
        soundManager.play('click');
      })
      .catch((err) => {
        if (gen !== gameGenerationRef.current || isStockfishCancelled(err)) return;
        setIsHintLoading(false);
        setEngineError('Не удалось получить подсказку.');
      });
  };

  const handleResign = () => {
    if (isGameOver) return;
    gameGenerationRef.current += 1;
    stockfishService.cancelPending();
    setIsBotThinking(false);
    setIsHintLoading(false);
    setPendingPromotion(null);
    setSelectedSquare(null);
    setHint(null);
    setClock((prev) => ({ ...prev, active: null, running: false }));

    const loser: PlayerColor = config.mode === 'bot' ? config.playerColor : currentTurn;
    setResignedBy(loser);
    soundManager.play('gameOver');
  };

  const startNewGame = (settings: {
    mode: Exclude<GameMode, 'online'>;
    difficulty: DifficultyId;
    colorChoice: ColorChoice;
    timeControlId: TimeControlId;
  }) => {
    const resolvedColor =
      settings.mode === 'bot' ? resolvePlayerColor(settings.colorChoice) : 'w';

    gameGenerationRef.current += 1;
    void stockfishService.newGame();

    setConfig({
      mode: settings.mode,
      difficulty: settings.difficulty,
      colorChoice: settings.colorChoice,
      playerColor: resolvedColor,
      timeControlId: settings.timeControlId,
    });
    setMoves([]);
    setClock(createInitialClock(settings.timeControlId));
    setFlipped(settings.mode === 'bot' && resolvedColor === 'b');
    setTimeoutLoser(null);
    setResignedBy(null);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setHint(null);
    setIsBotThinking(false);
    setIsHintLoading(false);
    setEngineError(null);
    setNewGameModalOpen(false);
    soundManager.play('click');
  };

  const handleRematch = () => {
    startNewGame({
      mode: config.mode,
      difficulty: config.difficulty,
      colorChoice: config.colorChoice,
      timeControlId: config.timeControlId,
    });
  };

  const toggleMute = () => {
    const next = !muted;
    soundManager.setMuted(next);
    setMuted(next);
    if (!next) {
      soundManager.play('click');
    }
  };

  const theme = BOARD_THEMES[themeId];
  const difficultyPreset =
    DIFFICULTY_PRESETS.find((d) => d.id === config.difficulty) ?? DIFFICULTY_PRESETS[1];

  const topColor: PlayerColor = flipped ? 'w' : 'b';
  const bottomColor: PlayerColor = flipped ? 'b' : 'w';

  const getPlayerInfo = (color: PlayerColor) => {
    if (config.mode === 'local') {
      return {
        name: color === 'w' ? 'Белые' : 'Чёрные',
        subtitle: 'За одним экраном',
        isBot: false,
      };
    }

    if (color === config.playerColor) {
      return {
        name: 'Вы',
        subtitle: color === 'w' ? 'Белые' : 'Чёрные',
        isBot: false,
      };
    }

    return {
      name: `Stockfish · ${difficultyPreset.label}`,
      subtitle: difficultyPreset.eloLabel,
      isBot: true,
    };
  };

  const topInfo = getPlayerInfo(topColor);
  const bottomInfo = getPlayerInfo(bottomColor);

  const undoCountAvailable = computeUndoCount(
    config.mode,
    currentTurn,
    config.playerColor,
    moves.length,
    isBotThinking,
    isGameOver
  );

  const canControlColor: PlayerColor | 'both' | null = isHumanTurn
    ? config.mode === 'local'
      ? currentTurn
      : config.playerColor
    : null;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-950 to-slate-900 text-slate-100 flex flex-col">
      {/* Header */}
      <header className="border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-100 leading-tight">
                Шахматы
              </h1>
              <p className="text-xs text-slate-400 leading-tight">
                {config.mode === 'bot'
                  ? `Против Stockfish (${difficultyPreset.label})`
                  : 'Игра вдвоём на одном устройстве'}
                {hasClock ? ` · ${timeControl.shortLabel}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Board theme switcher */}
            <div
              className="flex items-center gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800"
              role="group"
              aria-label="Тема доски"
            >
              <Palette className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-0.5 hidden sm:block" />
              {(['wood', 'tournament', 'slate'] as const).map((id) => {
                const t = BOARD_THEMES[id];
                const active = themeId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`theme-${id}`}
                    onClick={() => {
                      setThemeId(id);
                      soundManager.play('click');
                    }}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-800 text-slate-100 shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-sm border border-black/30 inline-block shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${t.lightSquare} 50%, ${t.darkSquare} 50%)`,
                      }}
                    />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Sound toggle */}
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Включить звук' : 'Выключить звук'}
              title={muted ? 'Включить звук' : 'Выключить звук'}
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4 text-slate-500" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6">
        {engineError && (
          <div className="mb-4 px-4 py-2.5 rounded-xl bg-red-950/70 border border-red-500/40 text-red-200 text-sm flex items-center justify-between gap-3">
            <span>{engineError}</span>
            <button
              type="button"
              onClick={() => {
                setEngineError(null);
                // Force re-trigger by nudging state if bot turn
                if (config.mode === 'bot' && !isGameOver && currentTurn !== config.playerColor) {
                  setMoves((prev) => [...prev]);
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-xs font-semibold cursor-pointer"
            >
              Повторить
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,620px)_340px] justify-center gap-4 sm:gap-6 items-start">
          {/* Left column: Top player -> Board -> Bottom player */}
          <div className="w-full max-w-[620px] mx-auto flex flex-col gap-2.5">
            <PlayerStrip
              testId="player-top"
              name={topInfo.name}
              subtitle={topInfo.subtitle}
              color={topColor}
              isActiveTurn={!isGameOver && currentTurn === topColor}
              isThinking={topInfo.isBot && isBotThinking}
              hasClock={hasClock}
              clockMs={clock[topColor]}
              capturedPieces={
                topColor === 'w'
                  ? capturedMaterial.capturedByWhite
                  : capturedMaterial.capturedByBlack
              }
              advantage={
                topColor === 'w'
                  ? capturedMaterial.whiteAdvantage
                  : capturedMaterial.blackAdvantage
              }
            />

            <ChessBoard
              chess={chess}
              flipped={flipped}
              theme={theme}
              interactive={isHumanTurn}
              canControlColor={canControlColor}
              selectedSquare={selectedSquare}
              legalTargets={legalTargets}
              lastMove={lastMove}
              checkedKingSquare={checkedKingSquare}
              hint={hint}
              pendingPromotion={pendingPromotion}
              onSelectSquare={handleSelectSquare}
              onAttemptMove={attemptUserMove}
              onChoosePromotion={handleChoosePromotion}
              onCancelPromotion={() => setPendingPromotion(null)}
            />

            <PlayerStrip
              testId="player-bottom"
              name={bottomInfo.name}
              subtitle={bottomInfo.subtitle}
              color={bottomColor}
              isActiveTurn={!isGameOver && currentTurn === bottomColor}
              isThinking={bottomInfo.isBot && isBotThinking}
              hasClock={hasClock}
              clockMs={clock[bottomColor]}
              capturedPieces={
                bottomColor === 'w'
                  ? capturedMaterial.capturedByWhite
                  : capturedMaterial.capturedByBlack
              }
              advantage={
                bottomColor === 'w'
                  ? capturedMaterial.whiteAdvantage
                  : capturedMaterial.blackAdvantage
              }
            />
          </div>

          {/* Right column: Controls & Move History */}
          <div className="w-full max-w-[620px] mx-auto lg:max-w-none lg:h-full">
            <ControlPanel
              moves={moves}
              outcome={outcome}
              isBotMode={config.mode === 'bot'}
              isBotThinking={isBotThinking}
              isHintLoading={isHintLoading}
              hint={hint}
              canUndo={undoCountAvailable > 0}
              canRequestHint={isHumanTurn}
              canResign={!isGameOver && moves.length > 0}
              onRequestHint={handleRequestHint}
              onUndo={handleUndo}
              onFlipBoard={() => {
                setFlipped((prev) => !prev);
                soundManager.play('click');
              }}
              onResign={handleResign}
              onRematch={handleRematch}
              onOpenNewGame={() => setNewGameModalOpen(true)}
            />
          </div>
        </div>
      </main>

      <NewGameModal
        open={newGameModalOpen}
        initialMode={config.mode}
        initialDifficulty={config.difficulty}
        initialColorChoice={config.colorChoice}
        initialTimeControlId={config.timeControlId}
        onClose={() => setNewGameModalOpen(false)}
        onStart={startNewGame}
      />
    </div>
  );
}

export default App;
