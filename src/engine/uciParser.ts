import type { PieceSymbol, Square } from 'chess.js';

export interface ParsedUciMove {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
  uci: string;
}

export interface ParsedUciInfo {
  multipv: number;
  depth: number;
  scoreCp?: number;
  scoreMate?: number;
  pvMove?: string;
}

const UCI_MOVE_RE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;

export function parseUciMove(token: string): ParsedUciMove | null {
  const trimmed = token.trim().toLowerCase();
  const match = UCI_MOVE_RE.exec(trimmed);
  if (!match) return null;

  return {
    from: match[1] as Square,
    to: match[2] as Square,
    promotion: match[3] as PieceSymbol | undefined,
    uci: trimmed,
  };
}

export function parseBestMove(line: string): ParsedUciMove | null {
  const match = /\bbestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)/.exec(line.trim());
  if (!match) return null;
  return parseUciMove(match[1]);
}

export function parseInfoLine(line: string): ParsedUciInfo | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('info ')) return null;

  const tokens = trimmed.split(/\s+/);
  let multipv = 1;
  let depth = 0;
  let scoreCp: number | undefined;
  let scoreMate: number | undefined;
  let pvMove: string | undefined;

  for (let i = 1; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok === 'multipv' && i + 1 < tokens.length) {
      const parsed = Number.parseInt(tokens[i + 1], 10);
      if (!Number.isNaN(parsed)) multipv = parsed;
      i += 1;
    } else if (tok === 'depth' && i + 1 < tokens.length) {
      const parsed = Number.parseInt(tokens[i + 1], 10);
      if (!Number.isNaN(parsed)) depth = parsed;
      i += 1;
    } else if (tok === 'score' && i + 2 < tokens.length) {
      const kind = tokens[i + 1];
      const val = Number.parseInt(tokens[i + 2], 10);
      if (!Number.isNaN(val)) {
        if (kind === 'cp') {
          scoreCp = val;
          scoreMate = undefined;
        } else if (kind === 'mate') {
          scoreMate = val;
          scoreCp = undefined;
        }
      }
      i += 2;
    } else if (tok === 'pv' && i + 1 < tokens.length) {
      if (UCI_MOVE_RE.test(tokens[i + 1].toLowerCase())) {
        pvMove = tokens[i + 1].toLowerCase();
      }
      break;
    }
  }

  if (!pvMove && scoreCp === undefined && scoreMate === undefined) {
    return null;
  }

  return {
    multipv,
    depth,
    scoreCp,
    scoreMate,
    pvMove,
  };
}

export function selectBeginnerMove(
  candidates: ParsedUciInfo[],
  fallbackMove: ParsedUciMove,
  randomFn: () => number = Math.random
): ParsedUciMove {
  const valid = candidates
    .filter((item): item is ParsedUciInfo & { pvMove: string } => Boolean(item.pvMove))
    .sort((a, b) => a.multipv - b.multipv);

  if (valid.length === 0) {
    return fallbackMove;
  }

  // If the top line is a mate-in-1 for the engine, still take it sometimes (50%), or if forced.
  // Avoid dropping a forced mate only if the top line is mate in 1 and there's only 1 move.
  const top = valid[0];
  if (valid.length === 1) {
    return parseUciMove(top.pvMove) ?? fallbackMove;
  }

  // Keep moves that are not absurd blunders when avoidable, or pick with human-like beginner weights.
  const weights = [0.42, 0.28, 0.18, 0.12];
  const slice = valid.slice(0, Math.min(4, valid.length));

  // If there's a mate-in-1 on rank 1, play it 75% of the time so beginner doesn't miss obvious mates forever
  if (top.scoreMate === 1 && randomFn() < 0.75) {
    return parseUciMove(top.pvMove) ?? fallbackMove;
  }

  const totalWeight = slice.reduce((acc, _item, idx) => acc + (weights[idx] ?? 0.1), 0);
  let roll = randomFn() * totalWeight;

  for (let i = 0; i < slice.length; i += 1) {
    roll -= weights[i] ?? 0.1;
    if (roll <= 0) {
      return parseUciMove(slice[i].pvMove) ?? fallbackMove;
    }
  }

  return parseUciMove(slice[0].pvMove) ?? fallbackMove;
}
