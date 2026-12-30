export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';
export type GameMode = 'BOT' | 'PVP';
export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type PieceColor = 'white' | 'black' | 'queen' | 'striker';
export type Player = 'white' | 'black';

export interface Piece {
  id: string;
  color: PieceColor;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  pocketed: boolean;
  /** 0 = on board, 0..1 = shrinking/dropping into pocket */
  fallProgress: number;
  pocketX: number;
  pocketY: number;
  /** Subtle spin angle for visual realism */
  angle: number;
  omega: number;
}

export interface Pocket {
  id: number;
  x: number;
  y: number;
  radius: number;
}

export interface TurnEvent {
  text: string;
  tone: 'neutral' | 'good' | 'queen' | 'foul';
  timestamp: number;
}

export interface GameStats {
  wins: number;
  losses: number;
  draws: number;
  matches: number;
  currentStreak: number;
  bestStreak: number;
  queensClaimed: number;
}

export interface GameSnapshot {
  gameState: GameState;
  mode: GameMode;
  difficulty: Difficulty;
  turn: Player;
  turnPhase: 'AIM' | 'MOVING' | 'BOT_THINKING' | 'SETTLING';
  whiteRemaining: number;
  blackRemaining: number;
  whitePocketed: number;
  blackPocketed: number;
  whiteScore: number;
  blackScore: number;
  queenOwner: Player | null;
  queenPendingBy: Player | null;
  queenOnBoard: boolean;
  winner: Player | 'draw' | null;
  winReason: string;
  lastEvent: TurnEvent | null;
  strikerValid: boolean;
  strikerX: number;
  shotCount: number;
  muted: boolean;
}

// Logical coordinate system (resolution independent)
export const BOARD_SIZE = 1000;
export const FRAME_WIDTH = 78;
export const PLAY_MIN = FRAME_WIDTH;
export const PLAY_MAX = BOARD_SIZE - FRAME_WIDTH;
export const CENTER = BOARD_SIZE / 2;

export const POCKET_R = 39;
export const POCKET_INSET = 25;

export const COIN_R = 20.5;
export const STRIKER_R = 27.5;
export const COIN_MASS = 1.0;
export const STRIKER_MASS = 2.6;

export const BASELINE_OFFSET = 160;
export const BASELINE_MIN_X = 232;
export const BASELINE_MAX_X = 768;
export const BASELINE_WHITE_Y = PLAY_MAX - BASELINE_OFFSET; // 762 (bottom)
export const BASELINE_BLACK_Y = PLAY_MIN + BASELINE_OFFSET; // 238 (top)

export const MAX_DRAG_DIST = 175;
export const MIN_DRAG_DIST = 18;
export const MAX_SHOT_SPEED = 1480;

export const POCKETS: Pocket[] = [
  { id: 0, x: PLAY_MIN + POCKET_INSET, y: PLAY_MIN + POCKET_INSET, radius: POCKET_R },
  { id: 1, x: PLAY_MAX - POCKET_INSET, y: PLAY_MIN + POCKET_INSET, radius: POCKET_R },
  { id: 2, x: PLAY_MIN + POCKET_INSET, y: PLAY_MAX - POCKET_INSET, radius: POCKET_R },
  { id: 3, x: PLAY_MAX - POCKET_INSET, y: PLAY_MAX - POCKET_INSET, radius: POCKET_R },
];

export const DEFAULT_STATS: GameStats = {
  wins: 0,
  losses: 0,
  draws: 0,
  matches: 0,
  currentStreak: 0,
  bestStreak: 0,
  queensClaimed: 0,
};

export const STATS_STORAGE_KEY = 'carrom_club_stats_v1';

export function loadStats(): GameStats {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATS };
    const parsed = JSON.parse(raw) as Partial<GameStats>;
    return {
      wins: Number(parsed.wins) || 0,
      losses: Number(parsed.losses) || 0,
      draws: Number(parsed.draws) || 0,
      matches: Number(parsed.matches) || 0,
      currentStreak: Number(parsed.currentStreak) || 0,
      bestStreak: Number(parsed.bestStreak) || 0,
      queensClaimed: Number(parsed.queensClaimed) || 0,
    };
  } catch {
    return { ...DEFAULT_STATS };
  }
}

export function saveStats(stats: GameStats): void {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}
