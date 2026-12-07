import { describe, expect, it } from 'vitest';
import { parseBestMove, parseInfoLine, parseUciMove, selectBeginnerMove } from '../uciParser';

describe('uciParser', () => {
  it('parses standard and promotion UCI moves', () => {
    expect(parseUciMove('e2e4')).toEqual({
      from: 'e2',
      to: 'e4',
      promotion: undefined,
      uci: 'e2e4',
    });
    expect(parseUciMove('a7a8q')).toEqual({
      from: 'a7',
      to: 'a8',
      promotion: 'q',
      uci: 'a7a8q',
    });
    expect(parseUciMove('invalid')).toBeNull();
  });

  it('parses Stockfish bestmove lines with or without ponder', () => {
    expect(parseBestMove('bestmove g1f3 ponder d7d5')).toEqual({
      from: 'g1',
      to: 'f3',
      promotion: undefined,
      uci: 'g1f3',
    });
    expect(parseBestMove('bestmove e7e8n')).toEqual({
      from: 'e7',
      to: 'e8',
      promotion: 'n',
      uci: 'e7e8n',
    });
    expect(parseBestMove('bestmove (none)')).toBeNull();
  });

  it('parses multipv info lines with cp and mate scores', () => {
    expect(
      parseInfoLine(
        'info depth 12 seldepth 18 multipv 1 score cp 34 nodes 12345 nps 500000 pv e2e4 e7e5'
      )
    ).toEqual({
      multipv: 1,
      depth: 12,
      scoreCp: 34,
      scoreMate: undefined,
      pvMove: 'e2e4',
    });

    expect(
      parseInfoLine('info depth 8 multipv 2 score mate -3 pv h5f7 e8d8')
    ).toEqual({
      multipv: 2,
      depth: 8,
      scoreCp: undefined,
      scoreMate: -3,
      pvMove: 'h5f7',
    });

    expect(parseInfoLine('info currmove e2e4 currmovenumber 1')).toBeNull();
  });

  it('selects beginner move across multipv candidates deterministically with RNG', () => {
    const candidates = [
      { multipv: 1, depth: 2, scoreCp: 50, pvMove: 'e2e4' },
      { multipv: 2, depth: 2, scoreCp: 30, pvMove: 'd2d4' },
      { multipv: 3, depth: 2, scoreCp: 10, pvMove: 'g1f3' },
      { multipv: 4, depth: 2, scoreCp: -20, pvMove: 'b1c3' },
    ];
    const fallback = { from: 'e2' as const, to: 'e4' as const, uci: 'e2e4' };

    expect(selectBeginnerMove(candidates, fallback, () => 0.1).uci).toBe('e2e4');
    expect(selectBeginnerMove(candidates, fallback, () => 0.5).uci).toBe('d2d4');
    expect(selectBeginnerMove(candidates, fallback, () => 0.95).uci).toBe('b1c3');
  });
});
