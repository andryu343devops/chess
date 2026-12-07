import type { PieceSymbol, Square } from 'chess.js';

export type GameMode = 'bot' | 'local' | 'online';

export type PlayerColor = 'w' | 'b';

export type ColorChoice = 'w' | 'b' | 'random';

export type DifficultyId =
  | 'beginner'
  | 'casual'
  | 'club'
  | 'strong'
  | 'master'
  | 'max';

export interface DifficultyPreset {
  id: DifficultyId;
  label: string;
  eloLabel: string;
  description: string;
}

export const DIFFICULTY_PRESETS: DifficultyPreset[] = [
  {
    id: 'beginner',
    label: 'Новичок',
    eloLabel: '~700',
    description: 'Дружелюбный уровень, прощает ошибки',
  },
  {
    id: 'casual',
    label: 'Любитель',
    eloLabel: '~1100',
    description: 'Уверенная базовая тактика',
  },
  {
    id: 'club',
    label: 'Разрядник',
    eloLabel: '~1500',
    description: 'Крепкая клубная игра',
  },
  {
    id: 'strong',
    label: 'Сильный',
    eloLabel: '~1900',
    description: 'Точный расчёт и позиционное давление',
  },
  {
    id: 'master',
    label: 'Мастер',
    eloLabel: '~2300',
    description: 'Высокий турнирный уровень',
  },
  {
    id: 'max',
    label: 'Максимум',
    eloLabel: 'Stockfish',
    description: 'Полная сила Stockfish 19',
  },
];

export type BoardThemeId = 'wood' | 'tournament' | 'slate';

export interface BoardTheme {
  id: BoardThemeId;
  label: string;
  lightSquare: string;
  darkSquare: string;
  coordOnLight: string;
  coordOnDark: string;
  selectedLight: string;
  selectedDark: string;
  lastMoveLight: string;
  lastMoveDark: string;
  frameClass: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  wood: {
    id: 'wood',
    label: 'Дерево',
    lightSquare: '#f0d9b5',
    darkSquare: '#b58863',
    coordOnLight: '#966844',
    coordOnDark: '#f0d9b5',
    selectedLight: '#f6f682',
    selectedDark: '#d6ca45',
    lastMoveLight: '#cdd26a',
    lastMoveDark: '#aaa23a',
    frameClass: 'border-amber-900/60 bg-amber-950/40',
  },
  tournament: {
    id: 'tournament',
    label: 'Турнирный',
    lightSquare: '#eeeed2',
    darkSquare: '#769656',
    coordOnLight: '#5a7640',
    coordOnDark: '#eeeed2',
    selectedLight: '#f7f769',
    selectedDark: '#bbcb2b',
    lastMoveLight: '#d6e26c',
    lastMoveDark: '#9bb63b',
    frameClass: 'border-emerald-900/60 bg-emerald-950/30',
  },
  slate: {
    id: 'slate',
    label: 'Тёмный',
    lightSquare: '#cbd5e1',
    darkSquare: '#475569',
    coordOnLight: '#334155',
    coordOnDark: '#cbd5e1',
    selectedLight: '#fde68a',
    selectedDark: '#ca8a04',
    lastMoveLight: '#93c5fd',
    lastMoveDark: '#3b82f6',
    frameClass: 'border-slate-700/80 bg-slate-900/60',
  },
};

export type TimeControlId =
  | 'none'
  | 'bullet_1_0'
  | 'blitz_3_2'
  | 'blitz_5_0'
  | 'rapid_10_0'
  | 'rapid_15_10';

export interface TimeControlPreset {
  id: TimeControlId;
  label: string;
  shortLabel: string;
  initialMs: number;
  incrementMs: number;
}

export const TIME_CONTROLS: TimeControlPreset[] = [
  {
    id: 'none',
    label: 'Без часов',
    shortLabel: '∞',
    initialMs: 0,
    incrementMs: 0,
  },
  {
    id: 'bullet_1_0',
    label: 'Пуля · 1+0',
    shortLabel: '1+0',
    initialMs: 60_000,
    incrementMs: 0,
  },
  {
    id: 'blitz_3_2',
    label: 'Блиц · 3+2',
    shortLabel: '3+2',
    initialMs: 180_000,
    incrementMs: 2_000,
  },
  {
    id: 'blitz_5_0',
    label: 'Блиц · 5+0',
    shortLabel: '5+0',
    initialMs: 300_000,
    incrementMs: 0,
  },
  {
    id: 'rapid_10_0',
    label: 'Рапид · 10+0',
    shortLabel: '10+0',
    initialMs: 600_000,
    incrementMs: 0,
  },
  {
    id: 'rapid_15_10',
    label: 'Рапид · 15+10',
    shortLabel: '15+10',
    initialMs: 900_000,
    incrementMs: 10_000,
  },
];

export interface ClockState {
  w: number;
  b: number;
  active: PlayerColor | null;
  running: boolean;
}

export interface MoveRecord {
  san: string;
  uci: string;
  from: Square;
  to: Square;
  color: PlayerColor;
  promotion?: PieceSymbol;
  fenAfter: string;
  clockAfter: {
    w: number;
    b: number;
  };
}

export interface HintResult {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
  san?: string;
  scoreCp?: number;
  scoreMate?: number;
}

export type GameOutcomeStatus =
  | 'playing'
  | 'checkmate'
  | 'stalemate'
  | 'draw_repetition'
  | 'draw_fifty'
  | 'draw_insufficient'
  | 'draw_agreement'
  | 'timeout'
  | 'resigned';

export interface GameOutcome {
  status: GameOutcomeStatus;
  winner?: PlayerColor;
  title: string;
  subtitle: string;
}

export interface GameConfig {
  mode: Exclude<GameMode, 'online'>;
  difficulty: DifficultyId;
  colorChoice: ColorChoice;
  playerColor: PlayerColor;
  timeControlId: TimeControlId;
}

export interface LegalTarget {
  square: Square;
  isCapture: boolean;
  isPromotion: boolean;
}
