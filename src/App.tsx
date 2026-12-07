import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { Crown, Palette, Volume2, VolumeX } from 'lucide-react';
import { ChessBoard } from './components/ChessBoard';
import { ControlPanel } from './components/ControlPanel';
import { NewGameModal, type NewGamePayload } from './components/NewGameModal';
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
import {
  extractRoomCode,
  getDefaultWsUrl,
  loadSeatToken,
  OnlineChessClient,
  saveSeatToken,
  saveWsUrl,
  type OnlineConnectionStatus,
} from './engine/onlineClient';
import { soundManager } from './engine/sound';
import { isStockfishCancelled, stockfishService } from './engine/stockfishService';
import { useChessClock } from './hooks/useChessClock';
import {
  BOARD_THEMES,
  DIFFICULTY_PRESETS,
  type BoardThemeId,
  type ClockState,
  type ColorChoice,
  type GameConfig,
  type HintResult,
  type MoveRecord,
  type PlayerColor,
} from './types/chess';
import type { OnlineRoomSnapshot } from './types/online';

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

interface OnlineSessionState {
  room: OnlineRoomSnapshot;
  yourColor: PlayerColor;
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

function updateUrlRoomParam(roomCode: string | null): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (roomCode) {
    url.searchParams.set('room', roomCode);
  } else {
    url.searchParams.delete('room');
  }
  window.history.replaceState({}, '', url.toString());
}

function playMoveSound(chessAfter: Chess, lastMove?: MoveRecord): void {
  if (chessAfter.isGameOver()) {
    soundManager.play('gameOver');
    return;
  }
  if (chessAfter.inCheck()) {
    soundManager.play('check');
    return;
  }
  if (lastMove) {
    if (lastMove.san.startsWith('O-O')) {
      soundManager.play('castle');
      return;
    }
    if (lastMove.san.includes('x')) {
      soundManager.play('capture');
      return;
    }
  }
  soundManager.play('move');
}

export function App() {
  const initialSession = useMemo(() => loadSavedSession(), []);

  // Offline / Bot / Local 2P state
  const [config, setConfig] = useState<GameConfig>(initialSession.config);
  const [moves, setMoves] = useState<MoveRecord[]>(initialSession.moves);
  const [clock, setClock] = useState<ClockState>(initialSession.clock);
  const [flipped, setFlipped] = useState<boolean>(initialSession.flipped);
  const [timeoutLoser, setTimeoutLoser] = useState<PlayerColor | null>(initialSession.timeoutLoser);
  const [resignedBy, setResignedBy] = useState<PlayerColor | null>(initialSession.resignedBy);

  // Online mode state (kept separate so offline state in localStorage is preserved)
  const [onlineSession, setOnlineSession] = useState<OnlineSessionState | null>(null);
  const [onlineClock, setOnlineClock] = useState<ClockState>(() => createInitialClock('none'));
  const [onlineConnection, setOnlineConnection] = useState<OnlineConnectionStatus>('disconnected');

  // Shared UI state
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
  const clockRef = useRef(clock);
  clockRef.current = clock;
  const onlineSessionRef = useRef<OnlineSessionState | null>(null);
  onlineSessionRef.current = onlineSession;
  const onlineClientRef = useRef<OnlineChessClient | null>(null);

  const isOnline = onlineSession !== null;
  const activeMoves = isOnline ? onlineSession.room.moves : moves;
  const activeTimeControlId = isOnline ? onlineSession.room.timeControlId : config.timeControlId;
  const activeClock = isOnline ? onlineClock : clock;

  const chess = useMemo(() => createChessFromMoves(activeMoves), [activeMoves]);

  const outcome = useMemo(() => {
    if (isOnline) {
      return getGameOutcome(chess, {
        timeoutLoser: onlineSession.room.timeoutLoser,
        resignedBy: onlineSession.room.resignedBy,
        agreedDraw: onlineSession.room.agreedDraw,
      });
    }
    return getGameOutcome(chess, { timeoutLoser, resignedBy });
  }, [isOnline, onlineSession, chess, timeoutLoser, resignedBy]);

  const isGameOver = outcome.status !== 'playing';
  const timeControl = useMemo(
    () => getTimeControlPreset(activeTimeControlId),
    [activeTimeControlId]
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
    if (activeMoves.length === 0) return null;
    const last = activeMoves[activeMoves.length - 1];
    return { from: last.from, to: last.to };
  }, [activeMoves]);

  // Persist offline session state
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

  // Initialize WebSocket client & auto-join ?room=XXXXXX on mount
  useEffect(() => {
    const client = new OnlineChessClient({
      onStatusChange: (status) => {
        setOnlineConnection(status);
      },
      onSocketError: (message) => {
        setEngineError(message);
      },
      onMessage: (msg) => {
        if (msg.type === 'error') {
          setEngineError(msg.message);
          if (msg.code === 'ROOM_NOT_FOUND' || msg.code === 'ROOM_FULL') {
            client.setActiveRoom(null);
            updateUrlRoomParam(null);
            setOnlineSession(null);
          }
          return;
        }

        if (msg.type === 'room_joined') {
          saveSeatToken(msg.roomCode, msg.seatToken);
          client.setActiveRoom(msg.roomCode, msg.seatToken);
          updateUrlRoomParam(msg.roomCode);

          setEngineError(null);
          setSelectedSquare(null);
          setPendingPromotion(null);
          setHint(null);
          setIsHintLoading(false);
          setIsBotThinking(false);
          setFlipped(msg.yourColor === 'b');
          setOnlineSession({ room: msg.state, yourColor: msg.yourColor });
          setOnlineClock({
            w: msg.state.clock.w,
            b: msg.state.clock.b,
            active: msg.state.clock.active,
            running: msg.state.clock.running,
          });
          return;
        }

        if (msg.type === 'room_state') {
          const prev = onlineSessionRef.current;
          if (!prev) return;

          const prevMovesLen = prev.room.moves.length;
          const nextMovesLen = msg.state.moves.length;

          if (nextMovesLen !== prevMovesLen) {
            setSelectedSquare(null);
            setPendingPromotion(null);
            setHint(null);
          }

          if (nextMovesLen > prevMovesLen) {
            const nextChess = createChessFromMoves(msg.state.moves);
            playMoveSound(nextChess, msg.state.moves[nextMovesLen - 1]);
          } else if (
            prev.room.status !== 'finished' &&
            msg.state.status === 'finished'
          ) {
            soundManager.play('gameOver');
          }

          setOnlineSession({ room: msg.state, yourColor: prev.yourColor });
          setOnlineClock({
            w: msg.state.clock.w,
            b: msg.state.clock.b,
            active: msg.state.clock.active,
            running: msg.state.clock.running,
          });
        }
      },
    });

    onlineClientRef.current = client;

    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      const code = extractRoomCode(roomParam);
      if (code.length >= 4) {
        const wsUrl = getDefaultWsUrl();
        client.connectAndSend(wsUrl, {
          type: 'join_room',
          roomCode: code,
          seatToken: loadSeatToken(code),
        });
      }
    }

    return () => {
      client.disconnect();
      onlineClientRef.current = null;
    };
  }, []);

  // Pre-warm Stockfish worker when in bot mode or online training hints
  useEffect(() => {
    if ((!isOnline && config.mode === 'bot') || (isOnline && onlineSession.room.allowHints)) {
      void stockfishService.init().catch(() => {});
    }
  }, [isOnline, config.mode, onlineSession?.room.allowHints]);

  const handleOfflineTimeout = useCallback(
    (loser: PlayerColor) => {
      if (isOnline || isGameOver) return;
      stockfishService.cancelPending();
      setIsBotThinking(false);
      setIsHintLoading(false);
      setPendingPromotion(null);
      setSelectedSquare(null);
      setTimeoutLoser(loser);
      soundManager.play('gameOver');
    },
    [isOnline, isGameOver]
  );

  useChessClock({
    enabled:
      hasClock &&
      !isGameOver &&
      (!isOnline || onlineSession.room.status === 'playing'),
    clock: activeClock,
    setClock: isOnline ? setOnlineClock : setClock,
    onTimeout: isOnline ? () => {} : handleOfflineTimeout,
  });

  const commitOfflineMove = useCallback(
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
        clockRef.current,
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
      playMoveSound(temp, record);

      return true;
    },
    [chess, timeControl.incrementMs, hasClock]
  );

  const commitOfflineMoveRef = useRef(commitOfflineMove);
  commitOfflineMoveRef.current = commitOfflineMove;
  const currentFen = chess.fen();

  // Trigger Stockfish bot move when in offline bot mode
  useEffect(() => {
    if (isOnline || config.mode !== 'bot' || isGameOver || currentTurn === config.playerColor) {
      setIsBotThinking(false);
      return;
    }

    const gen = gameGenerationRef.current;
    let cancelled = false;

    setIsBotThinking(true);
    setEngineError(null);

    stockfishService
      .requestBotMove(currentFen, config.difficulty)
      .then((botMove) => {
        if (cancelled || gen !== gameGenerationRef.current) return;
        setIsBotThinking(false);
        commitOfflineMoveRef.current(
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
  }, [
    isOnline,
    config.mode,
    config.playerColor,
    config.difficulty,
    currentTurn,
    isGameOver,
    currentFen,
  ]);

  const isHumanTurn = isOnline
    ? onlineSession.room.status === 'playing' &&
      !isGameOver &&
      currentTurn === onlineSession.yourColor
    : !isGameOver &&
      !isBotThinking &&
      (config.mode === 'local' || currentTurn === config.playerColor);

  const attemptUserMove = useCallback(
    (from: Square, to: Square) => {
      if (!isHumanTurn) return;

      const targets = getLegalTargets(chess, from);
      const target = targets.find((t) => t.square === to);
      if (!target) {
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

      if (isOnline) {
        setSelectedSquare(null);
        setHint(null);
        onlineClientRef.current?.send({ type: 'make_move', from, to });
        return;
      }

      commitOfflineMove(from, to);
    },
    [isHumanTurn, chess, currentTurn, isOnline, commitOfflineMove]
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
    if (isOnline) {
      const { from, to } = pendingPromotion;
      setPendingPromotion(null);
      setSelectedSquare(null);
      setHint(null);
      onlineClientRef.current?.send({
        type: 'make_move',
        from,
        to,
        promotion: piece,
      });
      return;
    }
    commitOfflineMove(pendingPromotion.from, pendingPromotion.to, piece);
  };

  const handleUndo = () => {
    if (isOnline) {
      if (
        onlineSession.room.status !== 'playing' ||
        activeMoves.length === 0 ||
        onlineSession.room.pendingUndoFrom
      ) {
        return;
      }
      onlineClientRef.current?.send({ type: 'request_undo' });
      soundManager.play('click');
      return;
    }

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

  const canUseHint = isOnline ? onlineSession.room.allowHints && isHumanTurn : isHumanTurn;

  const handleRequestHint = () => {
    if (!canUseHint || isHintLoading) return;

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
    if (isOnline) {
      onlineClientRef.current?.send({ type: 'resign' });
      return;
    }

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

  const leaveOnlineRoom = useCallback(() => {
    onlineClientRef.current?.disconnect();
    setOnlineSession(null);
    updateUrlRoomParam(null);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setHint(null);
    setEngineError(null);
    setFlipped(config.mode === 'bot' && config.playerColor === 'b');
  }, [config.mode, config.playerColor]);

  const handleStartNewGame = (payload: NewGamePayload) => {
    gameGenerationRef.current += 1;
    stockfishService.cancelPending();
    setIsBotThinking(false);
    setIsHintLoading(false);
    setPendingPromotion(null);
    setSelectedSquare(null);
    setHint(null);
    setEngineError(null);
    setNewGameModalOpen(false);
    soundManager.play('click');

    if (payload.mode === 'online') {
      saveWsUrl(payload.wsUrl);
      if (payload.action === 'create') {
        onlineClientRef.current?.connectAndSend(payload.wsUrl, {
          type: 'create_room',
          colorChoice: payload.colorChoice,
          timeControlId: payload.timeControlId,
          allowHints: payload.allowHints,
        });
      } else {
        onlineClientRef.current?.connectAndSend(payload.wsUrl, {
          type: 'join_room',
          roomCode: payload.roomCode,
          seatToken: loadSeatToken(payload.roomCode),
        });
      }
      return;
    }

    // Switching back to offline bot/local mode
    onlineClientRef.current?.disconnect();
    setOnlineSession(null);
    updateUrlRoomParam(null);

    const resolvedColor =
      payload.mode === 'bot' ? resolvePlayerColor(payload.colorChoice) : 'w';

    void stockfishService.newGame();

    setConfig({
      mode: payload.mode,
      difficulty: payload.difficulty,
      colorChoice: payload.colorChoice,
      playerColor: resolvedColor,
      timeControlId: payload.timeControlId,
    });
    setMoves([]);
    setClock(createInitialClock(payload.timeControlId));
    setFlipped(payload.mode === 'bot' && resolvedColor === 'b');
    setTimeoutLoser(null);
    setResignedBy(null);
  };

  const handleRematch = () => {
    if (isOnline) {
      onlineClientRef.current?.send({ type: 'request_rematch' });
      soundManager.play('click');
      return;
    }

    handleStartNewGame({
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
    if (isOnline) {
      const isMe = color === onlineSession.yourColor;
      const connected = onlineSession.room.presence[color];
      const connectionStatus: 'online' | 'offline' | 'waiting' = isMe
        ? onlineConnection === 'connected'
          ? 'online'
          : 'offline'
        : onlineSession.room.status === 'waiting'
          ? 'waiting'
          : connected
            ? 'online'
            : 'offline';

      return {
        name: isMe ? 'Вы' : 'Друг',
        subtitle: color === 'w' ? 'Белые' : 'Чёрные',
        isBot: false,
        connectionStatus,
      };
    }

    if (config.mode === 'local') {
      return {
        name: color === 'w' ? 'Белые' : 'Чёрные',
        subtitle: 'За одним экраном',
        isBot: false,
        connectionStatus: undefined,
      };
    }

    if (color === config.playerColor) {
      return {
        name: 'Вы',
        subtitle: color === 'w' ? 'Белые' : 'Чёрные',
        isBot: false,
        connectionStatus: undefined,
      };
    }

    return {
      name: `Stockfish · ${difficultyPreset.label}`,
      subtitle: difficultyPreset.eloLabel,
      isBot: true,
      connectionStatus: undefined,
    };
  };

  const topInfo = getPlayerInfo(topColor);
  const bottomInfo = getPlayerInfo(bottomColor);

  const canUndo = isOnline
    ? onlineSession.room.status === 'playing' &&
      activeMoves.length > 0 &&
      !onlineSession.room.pendingUndoFrom
    : computeUndoCount(
        config.mode,
        currentTurn,
        config.playerColor,
        moves.length,
        isBotThinking,
        isGameOver
      ) > 0;

  const canControlColor: PlayerColor | 'both' | null = isHumanTurn
    ? isOnline
      ? onlineSession.yourColor
      : config.mode === 'local'
        ? currentTurn
        : config.playerColor
    : null;

  const shareUrl = useMemo(() => {
    if (!onlineSession || typeof window === 'undefined') return '';
    const url = new URL(window.location.href);
    url.searchParams.set('room', onlineSession.room.roomCode);
    return url.toString();
  }, [onlineSession]);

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
                {isOnline
                  ? `Онлайн · Комната ${onlineSession.room.roomCode}`
                  : config.mode === 'bot'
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
          <div
            data-testid="error-banner"
            className="mb-4 px-4 py-2.5 rounded-xl bg-red-950/70 border border-red-500/40 text-red-200 text-sm flex items-center justify-between gap-3"
          >
            <span>{engineError}</span>
            <button
              type="button"
              onClick={() => {
                setEngineError(null);
                if (!isOnline && config.mode === 'bot' && !isGameOver && currentTurn !== config.playerColor) {
                  setMoves((prev) => [...prev]);
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-xs font-semibold cursor-pointer"
            >
              Скрыть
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
              isActiveTurn={
                !isGameOver &&
                (!isOnline || onlineSession.room.status === 'playing') &&
                currentTurn === topColor
              }
              isThinking={topInfo.isBot && isBotThinking}
              connectionStatus={topInfo.connectionStatus}
              hasClock={hasClock}
              clockMs={activeClock[topColor]}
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
              isActiveTurn={
                !isGameOver &&
                (!isOnline || onlineSession.room.status === 'playing') &&
                currentTurn === bottomColor
              }
              isThinking={bottomInfo.isBot && isBotThinking}
              connectionStatus={bottomInfo.connectionStatus}
              hasClock={hasClock}
              clockMs={activeClock[bottomColor]}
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
              moves={activeMoves}
              outcome={outcome}
              isBotMode={!isOnline && config.mode === 'bot'}
              isBotThinking={isBotThinking}
              isHintLoading={isHintLoading}
              hint={hint}
              canUndo={canUndo}
              canRequestHint={canUseHint}
              hintDisabledReason={
                isOnline && !onlineSession.room.allowHints
                  ? 'Подсказки отключены в обычной онлайн-партии'
                  : undefined
              }
              canResign={
                !isGameOver &&
                (isOnline ? onlineSession.room.status === 'playing' : moves.length > 0)
              }
              online={
                isOnline
                  ? {
                      room: onlineSession.room,
                      yourColor: onlineSession.yourColor,
                      connectionStatus: onlineConnection,
                      shareUrl,
                      onRespondUndo: (accept) =>
                        onlineClientRef.current?.send({ type: 'respond_undo', accept }),
                      onOfferDraw: () => onlineClientRef.current?.send({ type: 'offer_draw' }),
                      onRespondDraw: (accept) =>
                        onlineClientRef.current?.send({ type: 'respond_draw', accept }),
                      onRespondRematch: (accept) =>
                        onlineClientRef.current?.send({ type: 'respond_rematch', accept }),
                      onLeaveRoom: leaveOnlineRoom,
                    }
                  : undefined
              }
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
        initialMode={isOnline ? 'online' : config.mode}
        initialDifficulty={config.difficulty}
        initialColorChoice={config.colorChoice}
        initialTimeControlId={activeTimeControlId}
        onClose={() => setNewGameModalOpen(false)}
        onStart={handleStartNewGame}
      />
    </div>
  );
}

export default App;
