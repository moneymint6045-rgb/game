import React, { useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { carromAudio } from '../game/audio';
import {
  computeAimPreview,
  computeBotShot,
  createInitialPieces,
  createStriker,
  findClearStrikerX,
  findOpenCenterSpot,
  getBaselineY,
  isStrikerSpotClear,
  stepPhysics,
} from '../game/physics';
import { BotAimVisual, CarromRenderer, DragAimState, DustParticle, PocketRipple } from '../game/renderer';
import {
  BASELINE_MAX_X,
  BASELINE_MIN_X,
  BOARD_SIZE,
  Difficulty,
  GameMode,
  GameSnapshot,
  GameState,
  MAX_DRAG_DIST,
  MAX_SHOT_SPEED,
  MIN_DRAG_DIST,
  Piece,
  Player,
  STRIKER_R,
  TurnEvent,
} from '../game/types';

export interface CarromBoardHandle {
  resetMatch: (mode?: GameMode, difficulty?: Difficulty) => void;
  setStrikerX: (x: number) => void;
  nudgeStriker: (dx: number) => void;
  setPaused: (paused: boolean) => void;
}

interface CarromBoardProps {
  gameState: GameState;
  mode: GameMode;
  difficulty: Difficulty;
  onSnapshot: (snap: GameSnapshot) => void;
  onMatchFinished: (winner: Player | 'draw', claimedQueenByWhite: boolean) => void;
}

interface ShotSummary {
  whitePocketed: number;
  blackPocketed: number;
  queenPocketed: boolean;
  strikerFouled: boolean;
  firstHitColor: string | null;
}

export const CarromBoard = React.forwardRef<CarromBoardHandle, CarromBoardProps>(
  ({ gameState, mode, difficulty, onSnapshot, onMatchFinished }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const rendererRef = useRef<CarromRenderer>(new CarromRenderer());

    // Live mutable simulation state (kept out of React state for 60–120fps physics)
    const simRef = useRef<{
      pieces: Piece[];
      gameState: GameState;
      mode: GameMode;
      difficulty: Difficulty;
      turn: Player;
      turnPhase: 'AIM' | 'MOVING' | 'BOT_THINKING' | 'SETTLING';
      queenOwner: Player | null;
      queenPendingBy: Player | null;
      winner: Player | 'draw' | null;
      winReason: string;
      lastEvent: TurnEvent | null;
      shotCount: number;
      shotSummary: ShotSummary;
      dragMode: 'none' | 'aim' | 'slide';
      dragAim: DragAimState;
      hoveringStriker: boolean;
      botTimer: number;
      botTargetX: number;
      botPlannedShot: { vx: number; vy: number; dirX: number; dirY: number } | null;
      botAimVisual: BotAimVisual | null;
      particles: DustParticle[];
      ripples: PocketRipple[];
      lastNotify: number;
      finishReported: boolean;
      settleTimer: number;
    }>({
      pieces: createInitialPieces(),
      gameState,
      mode,
      difficulty,
      turn: 'white',
      turnPhase: 'AIM',
      queenOwner: null,
      queenPendingBy: null,
      winner: null,
      winReason: '',
      lastEvent: null,
      shotCount: 0,
      shotSummary: {
        whitePocketed: 0,
        blackPocketed: 0,
        queenPocketed: false,
        strikerFouled: false,
        firstHitColor: null,
      },
      dragMode: 'none',
      dragAim: { active: false, dirX: 0, dirY: -1, power: 0, pullDist: 0, preview: null },
      hoveringStriker: false,
      botTimer: 0,
      botTargetX: 500,
      botPlannedShot: null,
      botAimVisual: null,
      particles: [],
      ripples: [],
      lastNotify: 0,
      finishReported: false,
      settleTimer: 0,
    });

    const emitSnapshot = useCallback(
      (force = false) => {
        const s = simRef.current;
        const now = performance.now();
        if (!force && now - s.lastNotify < 65) return;
        s.lastNotify = now;

        const whiteRemaining = s.pieces.filter((p) => p.color === 'white' && !p.pocketed).length;
        const blackRemaining = s.pieces.filter((p) => p.color === 'black' && !p.pocketed).length;
        const whitePocketed = 9 - whiteRemaining;
        const blackPocketed = 9 - blackRemaining;
        const queen = s.pieces.find((p) => p.color === 'queen');
        const queenOnBoard = !!queen && !queen.pocketed;
        const striker = s.pieces.find((p) => p.color === 'striker');
        const strikerValid =
          !!striker && !striker.pocketed && isStrikerSpotClear(s.pieces, striker.x, striker.y);

        const whiteScore = whitePocketed + (s.queenOwner === 'white' ? 3 : 0);
        const blackScore = blackPocketed + (s.queenOwner === 'black' ? 3 : 0);

        onSnapshot({
          gameState: s.gameState,
          mode: s.mode,
          difficulty: s.difficulty,
          turn: s.turn,
          turnPhase: s.turnPhase,
          whiteRemaining,
          blackRemaining,
          whitePocketed,
          blackPocketed,
          whiteScore,
          blackScore,
          queenOwner: s.queenOwner,
          queenPendingBy: s.queenPendingBy,
          queenOnBoard,
          winner: s.winner,
          winReason: s.winReason,
          lastEvent: s.lastEvent,
          strikerValid,
          strikerX: striker ? striker.x : 500,
          shotCount: s.shotCount,
          muted: carromAudio.isMuted(),
        });
      },
      [onSnapshot]
    );

    const setEvent = useCallback((text: string, tone: TurnEvent['tone']) => {
      simRef.current.lastEvent = { text, tone, timestamp: Date.now() };
    }, []);

    const spawnBurst = (x: number, y: number, count: number, color: string) => {
      const s = simRef.current;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 40 + Math.random() * 140;
        s.particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          life: 0.25 + Math.random() * 0.22,
          maxLife: 0.45,
          size: 2.2 + Math.random() * 3.2,
          color,
        });
      }
      if (s.particles.length > 80) {
        s.particles.splice(0, s.particles.length - 80);
      }
    };

    const prepareTurn = useCallback(
      (player: Player) => {
        const s = simRef.current;
        s.turn = player;
        s.dragMode = 'none';
        s.dragAim = { active: false, dirX: 0, dirY: player === 'white' ? -1 : 1, power: 0, pullDist: 0, preview: null };
        s.botAimVisual = null;
        s.botPlannedShot = null;
        s.shotSummary = {
          whitePocketed: 0,
          blackPocketed: 0,
          queenPocketed: false,
          strikerFouled: false,
          firstHitColor: null,
        };

        // Recreate or reposition striker on active player's baseline
        const by = getBaselineY(player);
        const existingIdx = s.pieces.findIndex((p) => p.color === 'striker');
        const safeX = findClearStrikerX(s.pieces, 500, by);
        if (existingIdx >= 0) {
          s.pieces[existingIdx] = createStriker(safeX, by);
        } else {
          s.pieces.push(createStriker(safeX, by));
        }

        if (s.mode === 'BOT' && player === 'black' && s.gameState === 'PLAYING') {
          s.turnPhase = 'BOT_THINKING';
          s.botTimer = 0;
          const shot = computeBotShot(s.pieces, 'black', s.queenPendingBy === 'black', s.difficulty);
          const len = Math.hypot(shot.vx, shot.vy) || 1;
          s.botTargetX = shot.strikerX;
          s.botPlannedShot = {
            vx: shot.vx,
            vy: shot.vy,
            dirX: shot.vx / len,
            dirY: shot.vy / len,
          };
        } else {
          s.turnPhase = 'AIM';
        }
        emitSnapshot(true);
      },
      [emitSnapshot]
    );

    const resolveShot = useCallback(() => {
      const s = simRef.current;
      const sum = s.shotSummary;
      const cur = s.turn;
      const opp: Player = cur === 'white' ? 'black' : 'white';
      const ownPocketed = cur === 'white' ? sum.whitePocketed : sum.blackPocketed;
      const oppPocketed = cur === 'white' ? sum.blackPocketed : sum.whitePocketed;

      let keepTurn = false;
      let eventText = '';
      let eventTone: TurnEvent['tone'] = 'neutral';

      const returnCoinToCenter = (color: Player) => {
        const pocketedCoin = s.pieces.find((p) => p.color === color && p.pocketed);
        if (!pocketedCoin) return false;
        const spot = findOpenCenterSpot(s.pieces);
        pocketedCoin.pocketed = false;
        pocketedCoin.fallProgress = 0;
        pocketedCoin.x = spot.x;
        pocketedCoin.y = spot.y;
        pocketedCoin.vx = 0;
        pocketedCoin.vy = 0;
        pocketedCoin.omega = 0;
        return true;
      };

      const returnQueenToCenter = () => {
        const queen = s.pieces.find((p) => p.color === 'queen');
        if (!queen) return;
        const spot = findOpenCenterSpot(s.pieces);
        queen.pocketed = false;
        queen.fallProgress = 0;
        queen.x = spot.x;
        queen.y = spot.y;
        queen.vx = 0;
        queen.vy = 0;
        queen.omega = 0;
        s.queenPendingBy = null;
      };

      // 1. Foul: striker pocketed
      if (sum.strikerFouled) {
        carromAudio.playFoul();
        const penalized = returnCoinToCenter(cur);
        if (sum.queenPocketed || s.queenPendingBy === cur) {
          returnQueenToCenter();
          eventText = 'Foul — Striker potted. Queen returned to center.';
        } else {
          eventText = penalized
            ? 'Foul — Striker potted. One coin returned.'
            : 'Foul — Striker potted. Turn passes.';
        }
        eventTone = 'foul';
        keepTurn = false;
      } else {
        // 2. Queen handling
        if (sum.queenPocketed) {
          if (ownPocketed > 0) {
            s.queenOwner = cur;
            s.queenPendingBy = null;
            carromAudio.playQueenCover();
            eventText = `${cur === 'white' ? 'White' : 'Black'} potted and covered the Queen (+3).`;
            eventTone = 'queen';
            keepTurn = true;
          } else {
            s.queenPendingBy = cur;
            eventText = 'Queen potted — sink your coin now to cover it.';
            eventTone = 'queen';
            keepTurn = true;
          }
        } else if (s.queenPendingBy === cur) {
          if (ownPocketed > 0) {
            s.queenOwner = cur;
            s.queenPendingBy = null;
            carromAudio.playQueenCover();
            eventText = `Queen covered by ${cur === 'white' ? 'White' : 'Black'} (+3).`;
            eventTone = 'queen';
            keepTurn = true;
          } else {
            returnQueenToCenter();
            eventText = 'Queen not covered — returned to center.';
            eventTone = 'neutral';
            keepTurn = false;
          }
        } else if (ownPocketed > 0) {
          keepTurn = true;
          eventText = ownPocketed > 1 ? `Double pot! ${cur === 'white' ? 'White' : 'Black'} shoots again.` : `${cur === 'white' ? 'White' : 'Black'} scored — shoot again.`;
          eventTone = 'good';
        } else if (oppPocketed > 0) {
          keepTurn = false;
          eventText = `Opponent coin potted. ${opp === 'white' ? 'White' : 'Black'}'s turn.`;
          eventTone = 'neutral';
        }
      }

      // Check victory condition
      const whiteRem = s.pieces.filter((p) => p.color === 'white' && !p.pocketed).length;
      const blackRem = s.pieces.filter((p) => p.color === 'black' && !p.pocketed).length;

      if (whiteRem === 0 || blackRem === 0) {
        // If Queen is still sitting on board when a player clears all coins, it cannot be covered — award based on total points
        if (s.queenPendingBy) {
          returnQueenToCenter();
        }
        const whiteScore = (9 - whiteRem) + (s.queenOwner === 'white' ? 3 : 0);
        const blackScore = (9 - blackRem) + (s.queenOwner === 'black' ? 3 : 0);

        if (whiteRem === 0 && blackRem > 0) {
          s.winner = 'white';
          s.winReason = s.queenOwner === 'white' ? 'Cleared all coins and claimed the Queen.' : 'Cleared all 9 white coins first.';
        } else if (blackRem === 0 && whiteRem > 0) {
          s.winner = 'black';
          s.winReason = s.queenOwner === 'black' ? 'Cleared all coins and claimed the Queen.' : 'Cleared all 9 black coins first.';
        } else {
          s.winner = whiteScore > blackScore ? 'white' : blackScore > whiteScore ? 'black' : 'draw';
          s.winReason = s.winner === 'draw' ? 'Board cleared with an even score.' : 'Board cleared — higher final score.';
        }

        s.gameState = 'GAME_OVER';
        s.turnPhase = 'AIM';
        carromAudio.playVictory();
        setEvent(
          s.winner === 'draw' ? 'Match drawn!' : `${s.winner === 'white' ? 'White' : 'Black'} wins the board!`,
          'queen'
        );
        emitSnapshot(true);

        if (!s.finishReported) {
          s.finishReported = true;
          onMatchFinished(s.winner, s.queenOwner === 'white');
        }
        return;
      }

      if (eventText) {
        setEvent(eventText, eventTone);
      }

      prepareTurn(keepTurn ? cur : opp);
    }, [emitSnapshot, onMatchFinished, prepareTurn, setEvent]);

    const resetMatch = useCallback(
      (nextMode?: GameMode, nextDifficulty?: Difficulty) => {
        const s = simRef.current;
        if (nextMode) s.mode = nextMode;
        if (nextDifficulty) s.difficulty = nextDifficulty;
        s.pieces = createInitialPieces();
        s.gameState = 'PLAYING';
        s.queenOwner = null;
        s.queenPendingBy = null;
        s.winner = null;
        s.winReason = '';
        s.shotCount = 0;
        s.finishReported = false;
        s.particles = [];
        s.ripples = [];
        s.lastEvent = { text: 'White breaks first — drag striker back to flick.', tone: 'neutral', timestamp: Date.now() };
        prepareTurn('white');
      },
      [prepareTurn]
    );

    const setStrikerX = useCallback(
      (x: number) => {
        const s = simRef.current;
        if (s.turnPhase !== 'AIM' || s.gameState !== 'PLAYING') return;
        if (s.mode === 'BOT' && s.turn === 'black') return;
        const striker = s.pieces.find((p) => p.color === 'striker');
        if (!striker || striker.pocketed) return;
        striker.x = Math.max(BASELINE_MIN_X, Math.min(BASELINE_MAX_X, x));
        emitSnapshot(true);
      },
      [emitSnapshot]
    );

    const nudgeStriker = useCallback(
      (dx: number) => {
        const s = simRef.current;
        const striker = s.pieces.find((p) => p.color === 'striker');
        if (!striker) return;
        setStrikerX(striker.x + dx);
      },
      [setStrikerX]
    );

    const setPaused = useCallback(
      (paused: boolean) => {
        simRef.current.gameState = paused ? 'PAUSED' : 'PLAYING';
        emitSnapshot(true);
      },
      [emitSnapshot]
    );

    useImperativeHandle(
      ref,
      () => ({
        resetMatch,
        setStrikerX,
        nudgeStriker,
        setPaused,
      }),
      [resetMatch, setStrikerX, nudgeStriker, setPaused]
    );

    // Sync props into ref
    useEffect(() => {
      const s = simRef.current;
      s.mode = mode;
      s.difficulty = difficulty;
      s.gameState = gameState;
      emitSnapshot(true);
    }, [gameState, mode, difficulty, emitSnapshot]);

    // Main animation & physics loop
    useEffect(() => {
      let rafId = 0;
      let prevTime = performance.now();

      const tick = (now: number) => {
        const dt = Math.min(0.04, (now - prevTime) / 1000);
        prevTime = now;

        const s = simRef.current;
        const canvas = canvasRef.current;

        // Resize canvas backing buffer smoothly for crisp Retina rendering
        if (canvas) {
          const rect = canvas.getBoundingClientRect();
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          const targetW = Math.max(200, Math.round(rect.width * dpr));
          const targetH = Math.max(200, Math.round(rect.height * dpr));
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }

          if (s.gameState === 'PLAYING') {
            // Physics stepping
            if (s.turnPhase === 'MOVING') {
              const stillMoving = stepPhysics(s.pieces, dt, {
                onCoinHit: (intensity, isHeavy) => {
                  carromAudio.playClack(intensity, isHeavy);
                  if (intensity > 0.35) {
                    const st = s.pieces.find((p) => p.color === 'striker');
                    if (st && isHeavy) spawnBurst(st.x, st.y, 4, '#fff7e6');
                  }
                },
                onRailHit: (intensity) => {
                  carromAudio.playRail(intensity);
                },
                onPocketed: (piece) => {
                  s.ripples.push({
                    x: piece.pocketX,
                    y: piece.pocketY,
                    progress: 0,
                    color:
                      piece.color === 'queen'
                        ? '#f87171'
                        : piece.color === 'striker'
                          ? '#ef4444'
                          : '#fde68a',
                  });

                  if (piece.color === 'striker') {
                    s.shotSummary.strikerFouled = true;
                  } else if (piece.color === 'queen') {
                    s.shotSummary.queenPocketed = true;
                    carromAudio.playPocket(true);
                  } else if (piece.color === 'white') {
                    s.shotSummary.whitePocketed += 1;
                    carromAudio.playPocket(false);
                  } else if (piece.color === 'black') {
                    s.shotSummary.blackPocketed += 1;
                    carromAudio.playPocket(false);
                  }
                },
              });

              if (!stillMoving) {
                s.turnPhase = 'SETTLING';
                s.settleTimer = 0.24;
              }
            } else if (s.turnPhase === 'SETTLING') {
              s.settleTimer -= dt;
              if (s.settleTimer <= 0) {
                resolveShot();
              }
            } else if (s.turnPhase === 'BOT_THINKING' && s.botPlannedShot) {
              s.botTimer += dt;
              const striker = s.pieces.find((p) => p.color === 'striker');
              if (striker) {
                // Phase 1 (0..0.42s): smoothly slide striker to chosen baseline x
                striker.x += (s.botTargetX - striker.x) * Math.min(1, dt * 11);
                // Phase 2 (0.35..0.88s): reveal subtle aim preview line
                if (s.botTimer > 0.34) {
                  s.botAimVisual = {
                    dirX: s.botPlannedShot.dirX,
                    dirY: s.botPlannedShot.dirY,
                    progress: Math.min(1, (s.botTimer - 0.34) / 0.56),
                  };
                }
                // Phase 3 (0.92s): flick!
                if (s.botTimer >= 0.92) {
                  striker.x = s.botTargetX;
                  striker.vx = s.botPlannedShot.vx;
                  striker.vy = s.botPlannedShot.vy;
                  const spd = Math.hypot(striker.vx, striker.vy);
                  carromAudio.playFlick(Math.min(1, spd / MAX_SHOT_SPEED));
                  s.botAimVisual = null;
                  s.botPlannedShot = null;
                  s.shotCount += 1;
                  s.turnPhase = 'MOVING';
                }
              }
            }
          }

          // Update dust particles & ripples
          for (let i = s.particles.length - 1; i >= 0; i--) {
            const pt = s.particles[i];
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.vx *= Math.pow(0.18, dt);
            pt.vy *= Math.pow(0.18, dt);
            pt.life -= dt;
            if (pt.life <= 0) s.particles.splice(i, 1);
          }

          for (let i = s.ripples.length - 1; i >= 0; i--) {
            const rp = s.ripples[i];
            rp.progress += dt * 1.9;
            if (rp.progress >= 1) s.ripples.splice(i, 1);
          }

          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.scale(canvas.width / BOARD_SIZE, canvas.height / BOARD_SIZE);
            const isHumanTurn =
              s.gameState === 'PLAYING' &&
              s.turnPhase === 'AIM' &&
              !(s.mode === 'BOT' && s.turn === 'black');
            const striker = s.pieces.find((p) => p.color === 'striker');
            const strikerValid =
              !!striker && !striker.pocketed && isStrikerSpotClear(s.pieces, striker.x, striker.y);

            rendererRef.current.render(
              ctx,
              dpr,
              s.pieces,
              s.turn,
              isHumanTurn,
              strikerValid,
              s.dragAim,
              s.botAimVisual,
              s.particles,
              s.ripples,
              s.hoveringStriker,
              now / 1000
            );
            ctx.restore();
          }
        }

        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafId);
    }, [resolveShot]);

    // Convert pointer client coords -> logical 0..1000 board coords
    const toBoardCoords = (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / rect.width) * BOARD_SIZE,
        y: ((clientY - rect.top) / rect.height) * BOARD_SIZE,
      };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      carromAudio.unlock();
      const s = simRef.current;
      if (s.gameState !== 'PLAYING' || s.turnPhase !== 'AIM') return;
      if (s.mode === 'BOT' && s.turn === 'black') return;

      const pt = toBoardCoords(e.clientX, e.clientY);
      const striker = s.pieces.find((p) => p.color === 'striker');
      if (!striker || striker.pocketed) return;

      const distToStriker = Math.hypot(pt.x - striker.x, pt.y - striker.y);
      const by = getBaselineY(s.turn);

      // Directly grab striker to aim & pull back
      if (distToStriker <= STRIKER_R + 28) {
        if (!isStrikerSpotClear(s.pieces, striker.x, striker.y)) {
          setEvent('Move striker off the blocking coin first.', 'foul');
          emitSnapshot(true);
          return;
        }
        e.currentTarget.setPointerCapture(e.pointerId);
        s.dragMode = 'aim';
        s.dragAim = { active: true, dirX: 0, dirY: s.turn === 'white' ? -1 : 1, power: 0, pullDist: 0, preview: null };
        return;
      }

      // Clicking elsewhere on the active baseline slides the striker immediately
      if (Math.abs(pt.y - by) <= 44 && pt.x >= BASELINE_MIN_X - 24 && pt.x <= BASELINE_MAX_X + 24) {
        e.currentTarget.setPointerCapture(e.pointerId);
        s.dragMode = 'slide';
        striker.x = Math.max(BASELINE_MIN_X, Math.min(BASELINE_MAX_X, pt.x));
        emitSnapshot(true);
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const s = simRef.current;
      const pt = toBoardCoords(e.clientX, e.clientY);
      const striker = s.pieces.find((p) => p.color === 'striker');

      if (!striker || striker.pocketed) {
        s.hoveringStriker = false;
        return;
      }

      s.hoveringStriker =
        s.gameState === 'PLAYING' &&
        s.turnPhase === 'AIM' &&
        !(s.mode === 'BOT' && s.turn === 'black') &&
        Math.hypot(pt.x - striker.x, pt.y - striker.y) <= STRIKER_R + 24;

      if (s.dragMode === 'slide') {
        striker.x = Math.max(BASELINE_MIN_X, Math.min(BASELINE_MAX_X, pt.x));
        emitSnapshot();
        return;
      }

      if (s.dragMode === 'aim') {
        const dx = striker.x - pt.x;
        const dy = striker.y - pt.y;
        const pullDist = Math.min(MAX_DRAG_DIST, Math.hypot(dx, dy));
        if (pullDist < 4) {
          s.dragAim = { active: true, dirX: 0, dirY: s.turn === 'white' ? -1 : 1, power: 0, pullDist: 0, preview: null };
          return;
        }
        const dirX = dx / Math.hypot(dx, dy);
        const dirY = dy / Math.hypot(dx, dy);
        const power = Math.min(1, Math.max(0, (pullDist - MIN_DRAG_DIST) / (MAX_DRAG_DIST - MIN_DRAG_DIST)));
        const preview = computeAimPreview(s.pieces, striker.x, striker.y, dirX, dirY);
        s.dragAim = { active: true, dirX, dirY, power, pullDist, preview };
      }
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const s = simRef.current;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      if (s.dragMode === 'aim') {
        const striker = s.pieces.find((p) => p.color === 'striker');
        const { pullDist, power, dirX, dirY } = s.dragAim;
        s.dragMode = 'none';
        s.dragAim = { active: false, dirX: 0, dirY: -1, power: 0, pullDist: 0, preview: null };

        if (striker && pullDist >= MIN_DRAG_DIST && isStrikerSpotClear(s.pieces, striker.x, striker.y)) {
          const speed = 280 + Math.pow(power, 1.15) * (MAX_SHOT_SPEED - 280);
          striker.vx = dirX * speed;
          striker.vy = dirY * speed;
          carromAudio.playFlick(power);
          s.shotCount += 1;
          s.turnPhase = 'MOVING';
          emitSnapshot(true);
        }
      } else if (s.dragMode === 'slide') {
        s.dragMode = 'none';
        emitSnapshot(true);
      }
    };

    const handlePointerCancel = () => {
      const s = simRef.current;
      s.dragMode = 'none';
      s.dragAim = { active: false, dirX: 0, dirY: -1, power: 0, pullDist: 0, preview: null };
    };

    return (
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        aria-label="Interactive Carrom board"
        className="w-full h-full touch-none select-none rounded-[20px] shadow-[0_28px_70px_rgba(0,0,0,0.68),0_4px_14px_rgba(0,0,0,0.45)] cursor-crosshair"
      />
    );
  }
);

CarromBoard.displayName = 'CarromBoard';
