import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  computeUndoCount,
  createChessFromMoves,
  getCapturedMaterial,
  getCheckedKingSquare,
  getGameOutcome,
  getLegalTargets,
  needsPromotion,
} from '../chessSession';

describe('chessSession', () => {
  it('supports castling, en passant, and pawn promotion via chess.js replay', () => {
    // En passant setup: 1. e4 a6 2. e5 d5 3. exd6
    const epChess = createChessFromMoves(['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']);
    expect(epChess.get('d6')).toEqual({ type: 'p', color: 'w' });
    expect(epChess.get('d5')).toBeUndefined();

    // Castling setup
    const castleChess = createChessFromMoves(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1']);
    expect(castleChess.get('g1')).toEqual({ type: 'k', color: 'w' });
    expect(castleChess.get('f1')).toEqual({ type: 'r', color: 'w' });

    // Promotion detection & execution
    const promoBoard = new Chess('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(needsPromotion(promoBoard, 'a7', 'a8')).toBe(true);
    expect(needsPromotion(promoBoard, 'e1', 'e2')).toBe(false);
    const targets = getLegalTargets(promoBoard, 'a7');
    expect(targets).toEqual([{ square: 'a8', isCapture: false, isPromotion: true }]);
  });

  it('detects checkmate, stalemate, threefold repetition, and insufficient material', () => {
    // Fool's mate
    const mateChess = createChessFromMoves(['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    expect(getCheckedKingSquare(mateChess)).toBe('e1');
    expect(getGameOutcome(mateChess)).toEqual({
      status: 'checkmate',
      winner: 'b',
      title: 'Победа чёрных',
      subtitle: 'Мат',
    });

    // Stalemate
    const staleChess = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(getGameOutcome(staleChess)).toEqual({
      status: 'stalemate',
      title: 'Ничья',
      subtitle: 'Пат',
    });

    // Threefold repetition
    const repChess = createChessFromMoves([
      'g1f3',
      'g8f6',
      'f3g1',
      'f6g8',
      'g1f3',
      'g8f6',
      'f3g1',
      'f6g8',
    ]);
    expect(getGameOutcome(repChess)).toEqual({
      status: 'draw_repetition',
      title: 'Ничья',
      subtitle: 'Троекратное повторение позиции',
    });

    // Insufficient material (K vs K+N)
    const insuffChess = new Chess('4k3/8/8/8/8/8/4N3/4K3 w - - 0 1');
    expect(getGameOutcome(insuffChess)).toEqual({
      status: 'draw_insufficient',
      title: 'Ничья',
      subtitle: 'Недостаточно материала для мата',
    });
  });

  it('computes timeout and resignation outcomes', () => {
    const chess = new Chess();
    expect(getGameOutcome(chess, { timeoutLoser: 'w' })).toEqual({
      status: 'timeout',
      winner: 'b',
      title: 'Победа чёрных',
      subtitle: 'Время вышло',
    });
    expect(getGameOutcome(chess, { resignedBy: 'b' })).toEqual({
      status: 'resigned',
      winner: 'w',
      title: 'Победа белых',
      subtitle: 'Чёрные сдались',
    });
  });

  it('computes captured material sorted by piece value and advantage', () => {
    // 1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 -> White captured pawn (+0 net? Wait: Black recaptured pawn, equal)
    // Better: 1. e4 d5 2. exd5 e6 3. dxe6 (White captured 2 pawns)
    const chess = createChessFromMoves(['e2e4', 'd7d5', 'e4d5', 'e7e6', 'd5e6']);
    const material = getCapturedMaterial(chess);
    expect(material.capturedByWhite).toEqual(['p', 'p']);
    expect(material.capturedByBlack).toEqual([]);
    expect(material.whiteAdvantage).toBe(2);
    expect(material.blackAdvantage).toBe(0);
  });

  it('calculates undo ply count accurately for local and bot modes', () => {
    // Local mode always undoes 1 ply when moves exist
    expect(computeUndoCount('local', 'w', 'w', 0, false, false)).toBe(0);
    expect(computeUndoCount('local', 'b', 'w', 1, false, false)).toBe(1);
    expect(computeUndoCount('local', 'w', 'w', 4, false, true)).toBe(1);

    // Bot mode (player is white)
    // Initial state: 0 moves
    expect(computeUndoCount('bot', 'w', 'w', 0, false, false)).toBe(0);
    // Player just moved (turn is 'b', bot thinking): undo 1 ply
    expect(computeUndoCount('bot', 'b', 'w', 1, true, false)).toBe(1);
    // Player delivered checkmate (turn is 'b', game over): undo 1 ply
    expect(computeUndoCount('bot', 'b', 'w', 7, false, true)).toBe(1);
    // Normal player turn after bot replied (turn is 'w', 2+ plies): undo 2 plies
    expect(computeUndoCount('bot', 'w', 'w', 2, false, false)).toBe(2);

    // Bot mode (player is black)
    // Bot played 1. e4 (turn is 'b', only 1 ply): cannot undo bot's opening move
    expect(computeUndoCount('bot', 'b', 'b', 1, false, false)).toBe(0);
    // Bot played 1. e4, black played 1...e5, bot replied 2. Nf3 -> 3 plies, turn is 'b': undo 2 plies
    expect(computeUndoCount('bot', 'b', 'b', 3, false, false)).toBe(2);
  });
});
