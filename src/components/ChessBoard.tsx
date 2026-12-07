import { useMemo, useRef, useState } from 'react';
import type { Chess, PieceSymbol, Square } from 'chess.js';
import type { BoardTheme, HintResult, LegalTarget, PlayerColor } from '../types/chess';
import { PieceSvg } from './PieceSvg';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;
const PROMOTION_PIECES: Array<{ type: 'q' | 'r' | 'b' | 'n'; label: string }> = [
  { type: 'q', label: 'Ферзь' },
  { type: 'r', label: 'Ладья' },
  { type: 'b', label: 'Слон' },
  { type: 'n', label: 'Конь' },
];

interface ChessBoardProps {
  chess: Chess;
  flipped: boolean;
  theme: BoardTheme;
  interactive: boolean;
  canControlColor: PlayerColor | 'both' | null;
  selectedSquare: Square | null;
  legalTargets: LegalTarget[];
  lastMove: { from: Square; to: Square } | null;
  checkedKingSquare: Square | null;
  hint: HintResult | null;
  pendingPromotion: { from: Square; to: Square; color: PlayerColor } | null;
  onSelectSquare: (square: Square) => void;
  onAttemptMove: (from: Square, to: Square) => void;
  onChoosePromotion: (piece: 'q' | 'r' | 'b' | 'n') => void;
  onCancelPromotion: () => void;
}

interface DragState {
  from: Square;
  color: PlayerColor;
  type: PieceSymbol;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
  wasAlreadySelected: boolean;
  squareSize: number;
  hoverSquare: Square | null;
}

function squareToCoords(square: Square, flipped: boolean): { col: number; row: number } {
  const fileIdx = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const rankIdx = RANKS.indexOf(square[1] as (typeof RANKS)[number]);
  return {
    col: flipped ? 7 - fileIdx : fileIdx,
    row: flipped ? 7 - rankIdx : rankIdx,
  };
}

export function ChessBoard({
  chess,
  flipped,
  theme,
  interactive,
  canControlColor,
  selectedSquare,
  legalTargets,
  lastMove,
  checkedKingSquare,
  hint,
  pendingPromotion,
  onSelectSquare,
  onAttemptMove,
  onChoosePromotion,
  onCancelPromotion,
}: ChessBoardProps) {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);

  const legalMap = useMemo(() => {
    const map = new Map<Square, LegalTarget>();
    for (const target of legalTargets) {
      map.set(target.square, target);
    }
    return map;
  }, [legalTargets]);

  const orderedRanks = useMemo(() => (flipped ? [...RANKS].reverse() : [...RANKS]), [flipped]);
  const orderedFiles = useMemo(() => (flipped ? [...FILES].reverse() : [...FILES]), [flipped]);

  const boardMatrix = chess.board();

  const getSquareFromClientPoint = (clientX: number, clientY: number): Square | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }
    const col = Math.min(7, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 8)));
    const row = Math.min(7, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * 8)));
    const file = orderedFiles[col];
    const rank = orderedRanks[row];
    return `${file}${rank}` as Square;
  };

  const canDragPiece = (pieceColor: PlayerColor): boolean => {
    if (!interactive || pendingPromotion || !canControlColor) return false;
    return canControlColor === 'both' || canControlColor === pieceColor;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !interactive || pendingPromotion) return;

    const sq = getSquareFromClientPoint(e.clientX, e.clientY);
    if (!sq) return;

    const piece = chess.get(sq);
    const isTargetOfSelected = selectedSquare !== null && legalMap.has(sq);

    // If user clicks a legal capture square of their currently selected piece, treat as click-move, not drag
    if (isTargetOfSelected && (!piece || !canDragPiece(piece.color))) {
      onSelectSquare(sq);
      return;
    }

    if (piece && canDragPiece(piece.color)) {
      const rect = boardRef.current?.getBoundingClientRect();
      const squareSize = rect ? rect.width / 8 : 64;
      const wasAlreadySelected = selectedSquare === sq;

      if (!wasAlreadySelected) {
        onSelectSquare(sq);
      }

      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({
        from: sq,
        color: piece.color,
        type: piece.type,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        active: false,
        wasAlreadySelected,
        squareSize,
        hoverSquare: sq,
      });
      return;
    }

    // Empty square or opponent piece (not a legal target)
    onSelectSquare(sq);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const movedEnough = drag.active || Math.hypot(dx, dy) >= 6;
    const hoverSquare = movedEnough ? getSquareFromClientPoint(e.clientX, e.clientY) : drag.hoverSquare;

    setDrag((prev) =>
      prev
        ? {
            ...prev,
            x: e.clientX,
            y: e.clientY,
            active: movedEnough,
            hoverSquare,
          }
        : null
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const currentDrag = drag;
    setDrag(null);

    if (currentDrag.active) {
      const targetSq = getSquareFromClientPoint(e.clientX, e.clientY);
      if (targetSq && targetSq !== currentDrag.from) {
        onAttemptMove(currentDrag.from, targetSq);
      }
      return;
    }

    // Short tap on an already-selected piece toggles selection off
    if (currentDrag.wasAlreadySelected) {
      onSelectSquare(currentDrag.from);
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDrag(null);
  };

  const hintArrow = useMemo(() => {
    if (!hint) return null;
    const from = squareToCoords(hint.from, flipped);
    const to = squareToCoords(hint.to, flipped);
    const x1 = from.col * 100 + 50;
    const y1 = from.row * 100 + 50;
    const x2 = to.col * 100 + 50;
    const y2 = to.row * 100 + 50;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = 28;
    const endX = x2 - Math.cos(angle) * 14;
    const endY = y2 - Math.sin(angle) * 14;
    const p1x = x2 - headLen * Math.cos(angle - Math.PI / 6);
    const p1y = y2 - headLen * Math.sin(angle - Math.PI / 6);
    const p2x = x2 - headLen * Math.cos(angle + Math.PI / 6);
    const p2y = y2 - headLen * Math.sin(angle + Math.PI / 6);

    return {
      x1,
      y1,
      endX,
      endY,
      headPoints: `${x2},${y2} ${p1x},${p1y} ${p2x},${p2y}`,
    };
  }, [hint, flipped]);

  const promoCoords = useMemo(() => {
    if (!pendingPromotion) return null;
    const coords = squareToCoords(pendingPromotion.to, flipped);
    const opensDownward = coords.row === 0;
    return {
      col: coords.col,
      opensDownward,
    };
  }, [pendingPromotion, flipped]);

  return (
    <div className={`relative w-full aspect-square rounded-xl p-1.5 sm:p-2 border shadow-2xl ${theme.frameClass}`}>
      <div
        ref={boardRef}
        data-testid="chess-board"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        style={{ touchAction: 'none' }}
        className="relative grid grid-cols-8 grid-rows-8 w-full h-full rounded-lg overflow-hidden select-none shadow-inner"
      >
        {orderedRanks.map((rank, rowIdx) =>
          orderedFiles.map((file, colIdx) => {
            const square = `${file}${rank}` as Square;
            const fileOrigIdx = FILES.indexOf(file);
            const rankOrigIdx = RANKS.indexOf(rank);
            const isLight = (fileOrigIdx + rankOrigIdx) % 2 === 0;
            const piece = boardMatrix[rankOrigIdx][fileOrigIdx];

            const isSelected = selectedSquare === square;
            const isLastMove = lastMove?.from === square || lastMove?.to === square;
            const legalTarget = legalMap.get(square);
            const isChecked = checkedKingSquare === square;
            const isDragHover = drag?.active && drag.hoverSquare === square && legalTarget !== undefined;
            const isDraggedSource = drag?.active && drag.from === square;

            let bgColor = isLight ? theme.lightSquare : theme.darkSquare;
            if (isLastMove) {
              bgColor = isLight ? theme.lastMoveLight : theme.lastMoveDark;
            }
            if (isSelected) {
              bgColor = isLight ? theme.selectedLight : theme.selectedDark;
            }

            const coordColor = isLight ? theme.coordOnLight : theme.coordOnDark;
            const showRankCoord = colIdx === 0;
            const showFileCoord = rowIdx === 7;
            const isMovable = piece ? canDragPiece(piece.color) : false;

            return (
              <div
                key={square}
                data-square={square}
                style={{ backgroundColor: bgColor }}
                className={`relative flex items-center justify-center transition-colors duration-100 ${
                  isMovable ? 'cursor-grab active:cursor-grabbing' : legalTarget ? 'cursor-pointer' : 'cursor-default'
                }`}
              >
                {isChecked && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(239,68,68,0.88) 0%, rgba(220,38,38,0.55) 55%, rgba(220,38,38,0) 78%)',
                    }}
                  />
                )}

                {isDragHover && (
                  <div className="absolute inset-0 bg-emerald-400/35 ring-2 ring-inset ring-emerald-300 pointer-events-none" />
                )}

                {showRankCoord && (
                  <span
                    style={{ color: coordColor }}
                    className="absolute top-0.5 left-1 text-[10px] sm:text-xs font-bold leading-none pointer-events-none opacity-85"
                  >
                    {rank}
                  </span>
                )}

                {showFileCoord && (
                  <span
                    style={{ color: coordColor }}
                    className="absolute bottom-0.5 right-1 text-[10px] sm:text-xs font-bold leading-none pointer-events-none opacity-85"
                  >
                    {file}
                  </span>
                )}

                {piece && !isDraggedSource && (
                  <div className="relative z-10 w-[84%] h-[84%] pointer-events-none drop-shadow-[0_2px_3px_rgba(0,0,0,0.28)]">
                    <PieceSvg color={piece.color} type={piece.type} />
                  </div>
                )}

                {legalTarget && !legalTarget.isCapture && (
                  <div className="absolute z-20 w-[28%] h-[28%] rounded-full bg-slate-950/30 pointer-events-none" />
                )}

                {legalTarget && legalTarget.isCapture && (
                  <div className="absolute inset-[6%] z-20 rounded-full border-[4px] sm:border-[5px] border-slate-950/35 pointer-events-none" />
                )}
              </div>
            );
          })
        )}

        {/* Hint arrow overlay */}
        {hintArrow && (
          <svg
            viewBox="0 0 800 800"
            data-testid="hint-arrow"
            className="absolute inset-0 w-full h-full pointer-events-none z-30"
          >
            <line
              x1={hintArrow.x1}
              y1={hintArrow.y1}
              x2={hintArrow.endX}
              y2={hintArrow.endY}
              stroke="rgba(16, 185, 129, 0.85)"
              strokeWidth="18"
              strokeLinecap="round"
            />
            <polygon points={hintArrow.headPoints} fill="rgba(16, 185, 129, 0.95)" />
          </svg>
        )}

        {/* Pawn promotion popover */}
        {pendingPromotion && promoCoords && (
          <div
            className="absolute inset-0 z-40 bg-slate-950/45 backdrop-blur-[1px]"
            onPointerDown={(e) => {
              e.stopPropagation();
              onCancelPromotion();
            }}
          >
            <div
              onPointerDown={(e) => e.stopPropagation()}
              style={{
                left: `${promoCoords.col * 12.5}%`,
                top: promoCoords.opensDownward ? '0%' : undefined,
                bottom: promoCoords.opensDownward ? undefined : '0%',
                width: '12.5%',
              }}
              className="absolute flex flex-col bg-slate-900 border border-slate-600 rounded-lg shadow-2xl overflow-hidden"
            >
              {(promoCoords.opensDownward ? PROMOTION_PIECES : [...PROMOTION_PIECES].reverse()).map(
                ({ type, label }) => (
                  <button
                    key={type}
                    type="button"
                    title={label}
                    aria-label={label}
                    onClick={() => onChoosePromotion(type)}
                    className="aspect-square w-full p-1.5 hover:bg-emerald-500/30 active:bg-emerald-500/40 transition-colors flex items-center justify-center cursor-pointer"
                  >
                    <PieceSvg color={pendingPromotion.color} type={type} />
                  </button>
                )
              )}
            </div>
          </div>
        )}
      </div>

      {/* Floating dragged piece */}
      {drag?.active && (
        <div
          style={{
            position: 'fixed',
            left: drag.x - drag.squareSize * 0.52,
            top: drag.y - drag.squareSize * 0.52,
            width: drag.squareSize * 1.04,
            height: drag.squareSize * 1.04,
            pointerEvents: 'none',
            zIndex: 60,
          }}
          className="drop-shadow-[0_10px_14px_rgba(0,0,0,0.45)]"
        >
          <PieceSvg color={drag.color} type={drag.type} />
        </div>
      )}
    </div>
  );
}
