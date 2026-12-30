/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { HelpCircle, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { CarromBoard, CarromBoardHandle } from './components/CarromBoard';
import { carromAudio } from './game/audio';
import {
  BASELINE_MAX_X,
  BASELINE_MIN_X,
  Difficulty,
  GameMode,
  GameSnapshot,
  GameState,
  GameStats,
  Player,
  loadStats,
  saveStats,
} from './game/types';

const TABLE_BACKDROP_SRC = '/src/assets/images/carrom_table_backdrop_1798608871852.jpg';

const INITIAL_SNAPSHOT: GameSnapshot = {
  gameState: 'TITLE_MENU',
  mode: 'BOT',
  difficulty: 'MEDIUM',
  turn: 'white',
  turnPhase: 'AIM',
  whiteRemaining: 9,
  blackRemaining: 9,
  whitePocketed: 0,
  blackPocketed: 0,
  whiteScore: 0,
  blackScore: 0,
  queenOwner: null,
  queenPendingBy: null,
  queenOnBoard: true,
  winner: null,
  winReason: '',
  lastEvent: null,
  strikerValid: true,
  strikerX: 500,
  shotCount: 0,
  muted: false,
};

function CoinRack({ count, color, hasQueen }: { count: number; color: Player; hasQueen: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label={`${count} of 9 ${color} coins pocketed`}>
      {Array.from({ length: 9 }).map((_, idx) => {
        const filled = idx < count;
        return (
          <span
            key={idx}
            className={`inline-block h-3.5 w-3.5 rounded-full border transition-all duration-200 ${
              filled
                ? color === 'white'
                  ? 'border-[#8c693a] bg-[#f4e4c4] shadow-[inset_0_1px_2px_rgba(255,255,255,0.85)] scale-100'
                  : 'border-[#0c0a09] bg-[#2a2521] shadow-[inset_0_1px_2px_rgba(255,255,255,0.18)] scale-100'
                : 'border-[#f5efe4]/18 bg-transparent scale-90'
            }`}
          />
        );
      })}
      {hasQueen && (
        <span
          title="Queen claimed (+3)"
          className="ml-0.5 inline-block h-4 w-4 rounded-full border border-[#fde68a] bg-[#dc2626] shadow-[0_0_8px_rgba(220,38,38,0.55)]"
        />
      )}
    </div>
  );
}

export default function App() {
  const boardRef = useRef<CarromBoardHandle | null>(null);
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [mode, setMode] = useState<GameMode>('BOT');
  const [difficulty, setDifficulty] = useState<Difficulty>('MEDIUM');
  const [snap, setSnap] = useState<GameSnapshot>(INITIAL_SNAPSHOT);
  const [muted, setMuted] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [stats, setStats] = useState<GameStats>(() => loadStats());

  const handleSnapshot = useCallback((next: GameSnapshot) => {
    setSnap(next);
    if (next.gameState === 'GAME_OVER') {
      setGameState('GAME_OVER');
    }
  }, []);

  const handleMatchFinished = useCallback(
    (winner: Player | 'draw', claimedQueenByWhite: boolean) => {
      setStats((prev) => {
        const isWin = winner === 'white';
        const isLoss = winner === 'black';
        const isDraw = winner === 'draw';
        const currentStreak = isWin ? prev.currentStreak + 1 : 0;
        const updated: GameStats = {
          wins: prev.wins + (isWin ? 1 : 0),
          losses: prev.losses + (isLoss ? 1 : 0),
          draws: prev.draws + (isDraw ? 1 : 0),
          matches: prev.matches + 1,
          currentStreak,
          bestStreak: Math.max(prev.bestStreak, currentStreak),
          queensClaimed: prev.queensClaimed + (claimedQueenByWhite ? 1 : 0),
        };
        saveStats(updated);
        return updated;
      });
    },
    []
  );

  const startGame = () => {
    carromAudio.unlock();
    setShowRules(false);
    setGameState('PLAYING');
    boardRef.current?.resetMatch(mode, difficulty);
  };

  const restartMatch = () => {
    carromAudio.unlock();
    setShowRules(false);
    setGameState('PLAYING');
    boardRef.current?.resetMatch(mode, difficulty);
  };

  const returnToMenu = () => {
    setShowRules(false);
    setGameState('TITLE_MENU');
  };

  const toggleMute = () => {
    const nextMuted = carromAudio.toggleMute();
    setMuted(nextMuted);
  };

  // Keyboard shortcuts: Left/Right arrows slide striker, Escape closes modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showRules) {
          setShowRules(false);
        }
        return;
      }
      if (gameState !== 'PLAYING') return;
      if (snap.turnPhase !== 'AIM') return;
      if (mode === 'BOT' && snap.turn === 'black') return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        boardRef.current?.nudgeStriker(-14);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        boardRef.current?.nudgeStriker(14);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, mode, showRules, snap.turn, snap.turnPhase]);

  const isPlayerTurn =
    gameState === 'PLAYING' &&
    snap.turnPhase === 'AIM' &&
    !(mode === 'BOT' && snap.turn === 'black');

  const blackLabel = mode === 'BOT' ? `Bot (${difficulty === 'EASY' ? 'Casual' : difficulty === 'MEDIUM' ? 'Classic' : 'Master'})` : 'Player 2';
  const whiteLabel = mode === 'BOT' ? 'You' : 'Player 1';

  const statusText = (() => {
    if (gameState === 'TITLE_MENU') return '';
    if (snap.turnPhase === 'BOT_THINKING') return 'Bot is lining up a shot…';
    if (snap.turnPhase === 'MOVING' || snap.turnPhase === 'SETTLING') return 'Pieces in motion';
    if (snap.queenPendingBy) {
      return `Cover the Queen — sink one ${snap.queenPendingBy} coin`;
    }
    if (snap.lastEvent?.text) return snap.lastEvent.text;
    return `${snap.turn === 'white' ? whiteLabel : blackLabel} to shoot`;
  })();

  const statusToneClass =
    snap.lastEvent?.tone === 'foul'
      ? 'text-[#fca5a5]'
      : snap.lastEvent?.tone === 'queen'
        ? 'text-[#fcd34d]'
        : snap.lastEvent?.tone === 'good'
          ? 'text-[#6ee7b7]'
          : 'text-[#e7decb]/85';

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0d1f18] text-[#f5efe4] flex flex-col">
      {/* Lush clubroom green felt tabletop background */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <img
          src={TABLE_BACKDROP_SRC}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_52%,rgba(12,30,22,0.18)_0%,rgba(6,16,12,0.72)_68%,rgba(4,10,7,0.92)_100%)]" />
      </div>

      {/* Top Bar Contract: Single row, 3 crisp zones, zero pills */}
      <header className="relative z-20 flex h-14 shrink-0 items-center justify-between gap-8 border-b border-[#f5efe4]/10 bg-[#081510]/65 px-5 backdrop-blur-md">
        <button
          onClick={returnToMenu}
          className="font-display text-xl font-semibold tracking-tight text-[#f7eedc] whitespace-nowrap shrink-0 hover:text-[#fcd34d] transition-colors"
        >
          Carrom Club
        </button>

        <nav className="hidden sm:flex items-center gap-6 text-sm text-[#d9cfb8]">
          <button
            onClick={() => setShowRules(true)}
            className="whitespace-nowrap shrink-0 hover:text-[#f7eedc] transition-colors"
          >
            Rules
          </button>
          <span aria-hidden="true" className="text-[#f5efe4]/20">·</span>
          <button
            onClick={returnToMenu}
            className="whitespace-nowrap shrink-0 hover:text-[#f7eedc] transition-colors"
          >
            Mode
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setShowRules(true)}
            aria-label="How to play"
            className="sm:hidden flex h-10 w-10 items-center justify-center rounded-lg text-[#e6dcc6] hover:bg-[#f5efe4]/10 transition-colors"
          >
            <HelpCircle className="h-4.5 w-4.5" />
          </button>
          <button
            onClick={toggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#e6dcc6] hover:bg-[#f5efe4]/10 transition-colors"
          >
            {muted ? <VolumeX className="h-4.5 w-4.5" /> : <Volume2 className="h-4.5 w-4.5" />}
          </button>
          {gameState !== 'TITLE_MENU' && (
            <button
              onClick={restartMatch}
              className="flex items-center gap-1.5 rounded-lg bg-[#f5efe4]/10 px-3.5 py-2 text-xs font-medium text-[#f7eedc] hover:bg-[#f5efe4]/18 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restart
            </button>
          )}
        </div>
      </header>

      {/* Main Playfield Layout */}
      <main className="relative z-10 flex-1 min-h-0 flex flex-col lg:flex-row items-center justify-center gap-4 lg:gap-8 px-3 sm:px-6 py-2 lg:py-4">
        {/* Desktop Left Panel: White Player */}
        <aside className="hidden lg:flex w-52 shrink-0 flex-col justify-center gap-6">
          <div
            className={`border-t pt-4 transition-colors duration-200 ${
              snap.turn === 'white' && gameState === 'PLAYING'
                ? 'border-[#f59e0b]'
                : 'border-[#f5efe4]/15'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-semibold text-[#f7eedc]">{whiteLabel}</span>
              <span className="text-xs text-[#cbbda0]">White</span>
            </div>
            <div className="mt-2 font-mono-tabular text-4xl font-semibold text-[#fff9ec]">
              {snap.whiteScore}
            </div>
            <div className="mt-3">
              <CoinRack count={snap.whitePocketed} color="white" hasQueen={snap.queenOwner === 'white'} />
            </div>
            <div className="mt-3 text-xs text-[#cbbda0]">
              {snap.whiteRemaining} remaining
              {snap.turn === 'white' && gameState === 'PLAYING' && (
                <span className="text-[#fcd34d]"> · Your turn</span>
              )}
            </div>
          </div>

          <div className="border-t border-[#f5efe4]/12 pt-4 text-xs leading-relaxed text-[#cbbda0]/85">
            <p className="font-medium text-[#e9dfc8]">Quick Controls</p>
            <p className="mt-1.5">Drag the striker back to aim power and angle. Release to flick.</p>
            <p className="mt-1">Use the baseline bar or arrow keys to slide position.</p>
          </div>
        </aside>

        {/* Mobile Compact Score Strip */}
        <div className="flex lg:hidden w-full max-w-[520px] items-center justify-between gap-4 px-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className={`h-3.5 w-3.5 shrink-0 rounded-full border ${snap.turn === 'white' && gameState === 'PLAYING' ? 'border-[#f59e0b] bg-[#f4e4c4] ring-2 ring-[#f59e0b]/45' : 'border-[#8c693a] bg-[#f4e4c4]'}`} />
            <span className="text-sm font-medium text-[#f7eedc] truncate">{whiteLabel}</span>
            <span className="font-mono-tabular text-base font-semibold text-[#fff9ec]">{snap.whiteScore}</span>
          </div>

          <span className="text-xs text-[#cbbda0]/75 whitespace-nowrap">
            {snap.queenOwner ? 'Queen claimed' : snap.queenPendingBy ? 'Cover Queen' : 'Queen live'}
          </span>

          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-mono-tabular text-base font-semibold text-[#fff9ec]">{snap.blackScore}</span>
            <span className="text-sm font-medium text-[#f7eedc] truncate">{blackLabel}</span>
            <span className={`h-3.5 w-3.5 shrink-0 rounded-full border ${snap.turn === 'black' && gameState === 'PLAYING' ? 'border-[#f59e0b] bg-[#2a2521] ring-2 ring-[#f59e0b]/45' : 'border-[#0c0a09] bg-[#2a2521]'}`} />
          </div>
        </div>

        {/* Center Dominant Carrom Board + Baseline Slider */}
        <div className="flex flex-col items-center justify-center gap-2.5 w-full max-w-[min(92vw,calc(100vh-148px))] lg:max-w-[min(56vw,calc(100vh-148px))]">
          <div className="relative w-full aspect-square">
            <CarromBoard
              ref={boardRef}
              gameState={gameState}
              mode={mode}
              difficulty={difficulty}
              onSnapshot={handleSnapshot}
              onMatchFinished={handleMatchFinished}
            />
          </div>

          {/* Interactive Baseline Striker Slider & Turn Status */}
          <div className="flex w-full items-center justify-between gap-4 px-1 pt-0.5">
            <p className={`text-xs sm:text-sm truncate min-w-0 flex-1 ${statusToneClass}`}>
              {statusText}
            </p>
            {gameState === 'PLAYING' && (
              <div className="flex items-center gap-2.5 shrink-0 w-36 sm:w-44">
                <label htmlFor="striker-pos" className="text-[11px] text-[#cbbda0] whitespace-nowrap">
                  Slide
                </label>
                <input
                  id="striker-pos"
                  type="range"
                  min={BASELINE_MIN_X}
                  max={BASELINE_MAX_X}
                  step={1}
                  value={Math.round(snap.strikerX)}
                  disabled={!isPlayerTurn}
                  onChange={(e) => boardRef.current?.setStrikerX(Number(e.target.value))}
                  aria-label="Slide striker along baseline"
                  className="striker-slider w-full disabled:opacity-35"
                />
              </div>
            )}
          </div>
        </div>

        {/* Desktop Right Panel: Black / Bot Player */}
        <aside className="hidden lg:flex w-52 shrink-0 flex-col justify-center gap-6">
          <div
            className={`border-t pt-4 transition-colors duration-200 ${
              snap.turn === 'black' && gameState === 'PLAYING'
                ? 'border-[#f59e0b]'
                : 'border-[#f5efe4]/15'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-semibold text-[#f7eedc]">{blackLabel}</span>
              <span className="text-xs text-[#cbbda0]">Black</span>
            </div>
            <div className="mt-2 font-mono-tabular text-4xl font-semibold text-[#fff9ec]">
              {snap.blackScore}
            </div>
            <div className="mt-3">
              <CoinRack count={snap.blackPocketed} color="black" hasQueen={snap.queenOwner === 'black'} />
            </div>
            <div className="mt-3 text-xs text-[#cbbda0]">
              {snap.blackRemaining} remaining
              {snap.turn === 'black' && gameState === 'PLAYING' && (
                <span className="text-[#fcd34d]"> · Active</span>
              )}
            </div>
          </div>

          <div className="border-t border-[#f5efe4]/12 pt-4 text-xs text-[#cbbda0]">
            <p className="font-medium text-[#e9dfc8]">Match Info</p>
            <div className="mt-2 flex flex-col gap-1.5 font-mono-tabular text-[#d9cfb8]">
              <div className="flex justify-between">
                <span className="font-sans text-[#cbbda0]">Shots</span>
                <span>{snap.shotCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans text-[#cbbda0]">Queen</span>
                <span className="font-sans text-[#fcd34d]">
                  {snap.queenOwner
                    ? snap.queenOwner === 'white'
                      ? 'White (+3)'
                      : 'Black (+3)'
                    : snap.queenPendingBy
                      ? 'Pending cover'
                      : 'On board'}
                </span>
              </div>
              {stats.matches > 0 && (
                <div className="flex justify-between">
                  <span className="font-sans text-[#cbbda0]">Best Streak</span>
                  <span>{stats.bestStreak}</span>
                </div>
              )}
            </div>
          </div>
        </aside>
      </main>

      {/* Title Menu Overlay */}
      {gameState === 'TITLE_MENU' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#06120d]/58 px-4 backdrop-blur-[3px]">
          <div className="w-full max-w-md rounded-2xl border border-[#f5efe4]/16 bg-[#10241c]/95 p-7 shadow-[0_28px_80px_rgba(0,0,0,0.65)]">
            <h1 className="font-display text-4xl font-semibold tracking-tight text-[#faf2e1] text-balance">
              Carrom Club
            </h1>
            <p className="mt-2 text-sm text-[#d2c7b1]">
              Flick, bank, and cover the Queen on a classic wooden board.
            </p>

            {/* Mode Segmented Control */}
            <div className="mt-6">
              <div className="mb-2 text-xs font-medium text-[#cbbda0]">Mode</div>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#091611] p-1">
                <button
                  onClick={() => setMode('BOT')}
                  className={`rounded-md py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                    mode === 'BOT'
                      ? 'bg-[#f4e6ca] text-[#1c130d] shadow-sm'
                      : 'text-[#d2c7b1] hover:text-[#faf2e1]'
                  }`}
                >
                  vs Bot
                </button>
                <button
                  onClick={() => setMode('PVP')}
                  className={`rounded-md py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                    mode === 'PVP'
                      ? 'bg-[#f4e6ca] text-[#1c130d] shadow-sm'
                      : 'text-[#d2c7b1] hover:text-[#faf2e1]'
                  }`}
                >
                  2 Players
                </button>
              </div>
            </div>

            {/* Difficulty Segmented Control (when vs Bot) */}
            {mode === 'BOT' && (
              <div className="mt-4">
                <div className="mb-2 text-xs font-medium text-[#cbbda0]">Difficulty</div>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#091611] p-1">
                  {([
                    { id: 'EASY', label: 'Casual' },
                    { id: 'MEDIUM', label: 'Classic' },
                    { id: 'HARD', label: 'Master' },
                  ] as const).map((d) => (
                    <button
                      key={d.id}
                      onClick={() => setDifficulty(d.id)}
                      className={`rounded-md py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        difficulty === d.id
                          ? 'bg-[#d97706] text-[#fff9ec]'
                          : 'text-[#d2c7b1] hover:text-[#faf2e1]'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              onClick={startGame}
              className="mt-6 w-full rounded-xl bg-[#f4e6ca] px-6 py-3 text-sm font-semibold text-[#1c130d] hover:bg-[#fff6e3] transition-colors shadow-[0_8px_24px_rgba(0,0,0,0.3)]"
            >
              Start Game
            </button>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#f5efe4]/10 pt-4 text-xs text-[#cbbda0]">
              <button
                onClick={() => setShowRules(true)}
                className="underline decoration-[#f5efe4]/30 underline-offset-4 hover:text-[#faf2e1] transition-colors"
              >
                How to play
              </button>
              {stats.matches > 0 ? (
                <div className="flex items-center gap-2 font-mono-tabular">
                  <span>{stats.wins} W</span>
                  <span aria-hidden="true" className="text-[#f5efe4]/25">·</span>
                  <span>{stats.matches} played</span>
                  <span aria-hidden="true" className="text-[#f5efe4]/25">·</span>
                  <span>{stats.bestStreak} streak</span>
                </div>
              ) : (
                <span>Drag back on striker to flick</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {gameState === 'GAME_OVER' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#06120d]/68 px-4 backdrop-blur-[4px]">
          <div className="w-full max-w-sm rounded-2xl border border-[#f5efe4]/16 bg-[#10241c]/96 p-7 text-center shadow-[0_28px_80px_rgba(0,0,0,0.7)]">
            <p className="text-xs font-medium text-[#fcd34d]">Match Complete</p>
            <h2 className="mt-2 font-display text-3xl font-semibold text-[#faf2e1]">
              {snap.winner === 'draw'
                ? 'Draw Game'
                : snap.winner === 'white'
                  ? mode === 'BOT'
                    ? 'You Won'
                    : 'White Wins'
                  : mode === 'BOT'
                    ? 'Bot Wins'
                    : 'Black Wins'}
            </h2>
            <p className="mt-2 text-sm text-[#d2c7b1]">{snap.winReason}</p>

            <div className="mt-6 grid grid-cols-2 gap-4 border-y border-[#f5efe4]/12 py-4">
              <div>
                <div className="text-xs text-[#cbbda0]">{whiteLabel}</div>
                <div className="mt-1 font-mono-tabular text-3xl font-semibold text-[#fff9ec]">
                  {snap.whiteScore}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#cbbda0]">{blackLabel}</div>
                <div className="mt-1 font-mono-tabular text-3xl font-semibold text-[#fff9ec]">
                  {snap.blackScore}
                </div>
              </div>
            </div>

            <div className="mt-4 text-xs text-[#cbbda0] font-mono-tabular">
              {snap.shotCount} shots · {stats.wins} career wins · {stats.bestStreak} best streak
            </div>

            <div className="mt-6 flex items-center gap-3">
              <button
                onClick={returnToMenu}
                className="flex-1 rounded-xl border border-[#f5efe4]/18 px-4 py-2.5 text-sm font-medium text-[#e9dfc8] hover:bg-[#f5efe4]/10 transition-colors"
              >
                Menu
              </button>
              <button
                onClick={restartMatch}
                className="flex-1 rounded-xl bg-[#f4e6ca] px-4 py-2.5 text-sm font-semibold text-[#1c130d] hover:bg-[#fff6e3] transition-colors"
              >
                Play Again
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rules Modal */}
      {showRules && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#06120d]/72 px-4 backdrop-blur-[3px]"
          onClick={() => setShowRules(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#f5efe4]/16 bg-[#10241c] p-6 shadow-[0_24px_70px_rgba(0,0,0,0.72)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-2xl font-semibold text-[#faf2e1]">How to Play</h2>
              <button
                onClick={() => setShowRules(false)}
                aria-label="Close rules"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#d2c7b1] hover:bg-[#f5efe4]/10 hover:text-[#faf2e1] transition-colors"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm leading-relaxed text-[#d9cfb8]">
              <p>
                <span className="font-semibold text-[#faf2e1]">Aim and Flick:</span> Drag backward from your striker to set direction and power, then release. Slide left or right along your baseline by clicking the rail, using the slider, or pressing arrow keys.
              </p>
              <p>
                <span className="font-semibold text-[#faf2e1]">Keep Your Turn:</span> Potting one or more of your own coins awards an extra shot. First player to pocket all 9 coins wins.
              </p>
              <p>
                <span className="font-semibold text-[#faf2e1]">The Red Queen (+3):</span> After sinking the Queen, pocket one of your own coins on the same or next turn to cover and keep it. Otherwise it returns to the center.
              </p>
              <p>
                <span className="font-semibold text-[#faf2e1]">Fouls:</span> Sinking the striker ends your turn and returns one of your pocketed coins to the center.
              </p>
            </div>

            <button
              onClick={() => setShowRules(false)}
              className="mt-6 w-full rounded-xl bg-[#f4e6ca] px-4 py-2.5 text-sm font-semibold text-[#1c130d] hover:bg-[#fff6e3] transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
