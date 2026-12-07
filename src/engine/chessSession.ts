import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { GameMode, GameOutcome, LegalTarget, MoveRecord, PlayerColor } from '../types/chess';

const PIECE_ORDER: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];
const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function createChessFromMoves(moves: Array<Pick<MoveRecord, 'uci'> | string>): Chess {
  const chess = new Chess();
  for (const item of moves) {
    const uci = typeof item === 'string' ? item : item.uci;
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion = uci.length > 4 ? (uci[4] as PieceSymbol) : undefined;
    chess.move({ from, to, promotion });
  }
  return chess;
}

export function moveToUci(move: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return `${move.from}${move.to}${move.promotion ?? ''}`;
}

export function getLegalTargets(chess: Chess, square: Square): LegalTarget[] {
  const moves = chess.moves({ square, verbose: true });
  const byTarget = new Map<Square, LegalTarget>();

  for (const move of moves) {
    const existing = byTarget.get(move.to);
    const isCapture = move.isCapture() || move.isEnPassant();
    const isPromotion = move.isPromotion();
    if (!existing) {
      byTarget.set(move.to, {
        square: move.to,
        isCapture,
        isPromotion,
      });
    } else {
      existing.isCapture = existing.isCapture || isCapture;
      existing.isPromotion = existing.isPromotion || isPromotion;
    }
  }

  return Array.from(byTarget.values());
}

export function needsPromotion(chess: Chess, from: Square, to: Square): boolean {
  const moves = chess.moves({ square: from, verbose: true });
  return moves.some((move) => move.to === to && move.isPromotion());
}

export function getCheckedKingSquare(chess: Chess): Square | null {
  if (!chess.inCheck()) return null;
  const turn = chess.turn();
  const board = chess.board();
  for (let rankIdx = 0; rankIdx < 8; rankIdx += 1) {
    for (let fileIdx = 0; fileIdx < 8; fileIdx += 1) {
      const piece = board[rankIdx][fileIdx];
      if (piece && piece.type === 'k' && piece.color === turn) {
        return piece.square;
      }
    }
  }
  return null;
}

export function getGameOutcome(
  chess: Chess,
  options?: {
    timeoutLoser?: PlayerColor | null;
    resignedBy?: PlayerColor | null;
    agreedDraw?: boolean;
  }
): GameOutcome {
  if (options?.timeoutLoser) {
    const winner: PlayerColor = options.timeoutLoser === 'w' ? 'b' : 'w';
    return {
      status: 'timeout',
      winner,
      title: winner === 'w' ? 'Победа белых' : 'Победа чёрных',
      subtitle: 'Время вышло',
    };
  }

  if (options?.resignedBy) {
    const winner: PlayerColor = options.resignedBy === 'w' ? 'b' : 'w';
    return {
      status: 'resigned',
      winner,
      title: winner === 'w' ? 'Победа белых' : 'Победа чёрных',
      subtitle: options.resignedBy === 'w' ? 'Белые сдались' : 'Чёрные сдались',
    };
  }

  if (options?.agreedDraw) {
    return {
      status: 'draw_agreement',
      title: 'Ничья',
      subtitle: 'По соглашению сторон',
    };
  }

  if (chess.isCheckmate()) {
    const winner: PlayerColor = chess.turn() === 'w' ? 'b' : 'w';
    return {
      status: 'checkmate',
      winner,
      title: winner === 'w' ? 'Победа белых' : 'Победа чёрных',
      subtitle: 'Мат',
    };
  }

  if (chess.isStalemate()) {
    return {
      status: 'stalemate',
      title: 'Ничья',
      subtitle: 'Пат',
    };
  }

  if (chess.isThreefoldRepetition()) {
    return {
      status: 'draw_repetition',
      title: 'Ничья',
      subtitle: 'Троекратное повторение позиции',
    };
  }

  if (chess.isInsufficientMaterial()) {
    return {
      status: 'draw_insufficient',
      title: 'Ничья',
      subtitle: 'Недостаточно материала для мата',
    };
  }

  if (chess.isDrawByFiftyMoves() || chess.isDraw()) {
    return {
      status: 'draw_fifty',
      title: 'Ничья',
      subtitle: 'Правило 50 ходов',
    };
  }

  return {
    status: 'playing',
    title: chess.turn() === 'w' ? 'Ход белых' : 'Ход чёрных',
    subtitle: chess.inCheck() ? 'Шах' : 'Партия идёт',
  };
}

export interface CapturedMaterial {
  capturedByWhite: PieceSymbol[];
  capturedByBlack: PieceSymbol[];
  whiteAdvantage: number;
  blackAdvantage: number;
}

export function getCapturedMaterial(chess: Chess): CapturedMaterial {
  const history = chess.history({ verbose: true });
  const capturedByWhite: PieceSymbol[] = [];
  const capturedByBlack: PieceSymbol[] = [];

  for (const move of history) {
    if (move.captured) {
      if (move.color === 'w') {
        capturedByWhite.push(move.captured);
      } else {
        capturedByBlack.push(move.captured);
      }
    }
  }

  const orderIndex = (p: PieceSymbol) => {
    const idx = PIECE_ORDER.indexOf(p);
    return idx === -1 ? 99 : idx;
  };

  capturedByWhite.sort((a, b) => orderIndex(a) - orderIndex(b));
  capturedByBlack.sort((a, b) => orderIndex(a) - orderIndex(b));

  let whiteMaterial = 0;
  let blackMaterial = 0;
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece) continue;
      const val = PIECE_VALUES[piece.type] ?? 0;
      if (piece.color === 'w') {
        whiteMaterial += val;
      } else {
        blackMaterial += val;
      }
    }
  }

  const diff = whiteMaterial - blackMaterial;

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: diff > 0 ? diff : 0,
    blackAdvantage: diff < 0 ? -diff : 0,
  };
}

export function computeUndoCount(
  mode: Exclude<GameMode, 'online'>,
  turn: PlayerColor,
  playerColor: PlayerColor,
  moveCount: number,
  isBotThinking: boolean,
  _isGameOver: boolean
): number {
  if (moveCount <= 0) return 0;

  if (mode === 'local') {
    return 1;
  }

  // Bot mode: return to the human player's previous turn cleanly.
  if (isBotThinking || turn !== playerColor) {
    return 1;
  }

  if (moveCount >= 2) {
    return 2;
  }

  // Only 1 ply played and it is already human player's turn -> bot opened first.
  return 0;
}
