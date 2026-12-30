import {
  BASELINE_BLACK_Y,
  BASELINE_MAX_X,
  BASELINE_MIN_X,
  BASELINE_WHITE_Y,
  CENTER,
  COIN_MASS,
  COIN_R,
  Difficulty,
  MAX_SHOT_SPEED,
  PLAY_MAX,
  PLAY_MIN,
  POCKETS,
  Piece,
  Player,
  STRIKER_MASS,
  STRIKER_R,
} from './types';

export interface StepCallbacks {
  onCoinHit?: (intensity: number, isHeavy: boolean) => void;
  onRailHit?: (intensity: number) => void;
  onPocketed?: (piece: Piece) => void;
}

export interface AimLineResult {
  hitX: number;
  hitY: number;
  hitPiece: Piece | null;
  targetDirX?: number;
  targetDirY?: number;
}

export function getBaselineY(player: Player): number {
  return player === 'white' ? BASELINE_WHITE_Y : BASELINE_BLACK_Y;
}

export function createInitialPieces(): Piece[] {
  const pieces: Piece[] = [];
  const d = COIN_R * 2 + 0.85;

  // Center Red Queen
  pieces.push({
    id: 'queen',
    color: 'queen',
    x: CENTER,
    y: CENTER,
    vx: 0,
    vy: 0,
    radius: COIN_R,
    mass: COIN_MASS,
    pocketed: false,
    fallProgress: 0,
    pocketX: 0,
    pocketY: 0,
    angle: 0,
    omega: 0,
  });

  // Inner hexagon ring (6 coins): alternating White & Black
  let wIdx = 0;
  let bIdx = 0;
  for (let i = 0; i < 6; i++) {
    const theta = (i * Math.PI) / 3 - Math.PI / 2;
    const isWhite = i % 2 === 0;
    pieces.push({
      id: isWhite ? `w-${wIdx++}` : `b-${bIdx++}`,
      color: isWhite ? 'white' : 'black',
      x: CENTER + Math.cos(theta) * d,
      y: CENTER + Math.sin(theta) * d,
      vx: 0,
      vy: 0,
      radius: COIN_R,
      mass: COIN_MASS,
      pocketed: false,
      fallProgress: 0,
      pocketX: 0,
      pocketY: 0,
      angle: 0,
      omega: 0,
    });
  }

  // Outer hexagon corners (6 coins at distance 2d)
  for (let i = 0; i < 6; i++) {
    const theta = (i * Math.PI) / 3 - Math.PI / 2;
    const isWhite = i % 2 === 0;
    pieces.push({
      id: isWhite ? `w-${wIdx++}` : `b-${bIdx++}`,
      color: isWhite ? 'white' : 'black',
      x: CENTER + Math.cos(theta) * d * 2,
      y: CENTER + Math.sin(theta) * d * 2,
      vx: 0,
      vy: 0,
      radius: COIN_R,
      mass: COIN_MASS,
      pocketed: false,
      fallProgress: 0,
      pocketX: 0,
      pocketY: 0,
      angle: 0,
      omega: 0,
    });
  }

  // Outer hexagon edge midpoints (6 coins at distance sqrt(3)*d)
  const midDist = Math.sqrt(3) * d;
  for (let i = 0; i < 6; i++) {
    const theta = (i * Math.PI) / 3 + Math.PI / 6 - Math.PI / 2;
    const isWhite = i % 2 === 0;
    pieces.push({
      id: isWhite ? `w-${wIdx++}` : `b-${bIdx++}`,
      color: isWhite ? 'white' : 'black',
      x: CENTER + Math.cos(theta) * midDist,
      y: CENTER + Math.sin(theta) * midDist,
      vx: 0,
      vy: 0,
      radius: COIN_R,
      mass: COIN_MASS,
      pocketed: false,
      fallProgress: 0,
      pocketX: 0,
      pocketY: 0,
      angle: 0,
      omega: 0,
    });
  }

  // Striker (starts on white baseline)
  pieces.push(createStriker(CENTER, BASELINE_WHITE_Y));

  return pieces;
}

export function createStriker(x: number, y: number): Piece {
  return {
    id: 'striker',
    color: 'striker',
    x,
    y,
    vx: 0,
    vy: 0,
    radius: STRIKER_R,
    mass: STRIKER_MASS,
    pocketed: false,
    fallProgress: 0,
    pocketX: 0,
    pocketY: 0,
    angle: 0,
    omega: 0,
  };
}

export function isStrikerSpotClear(pieces: Piece[], x: number, y: number): boolean {
  for (const p of pieces) {
    if (p.color === 'striker' || p.pocketed) continue;
    const dx = p.x - x;
    const dy = p.y - y;
    const minDist = p.radius + STRIKER_R + 1.5;
    if (dx * dx + dy * dy < minDist * minDist) {
      return false;
    }
  }
  return true;
}

/** Finds the nearest unobstructed striker x position on the baseline */
export function findClearStrikerX(pieces: Piece[], preferredX: number, baselineY: number): number {
  const clamped = Math.max(BASELINE_MIN_X, Math.min(BASELINE_MAX_X, preferredX));
  if (isStrikerSpotClear(pieces, clamped, baselineY)) return clamped;

  for (let offset = 6; offset <= BASELINE_MAX_X - BASELINE_MIN_X; offset += 6) {
    const right = clamped + offset;
    if (right <= BASELINE_MAX_X && isStrikerSpotClear(pieces, right, baselineY)) return right;
    const left = clamped - offset;
    if (left >= BASELINE_MIN_X && isStrikerSpotClear(pieces, left, baselineY)) return left;
  }
  return clamped;
}

/** Places a coin near the center without overlapping active pieces (used for Queen return / penalty) */
export function findOpenCenterSpot(pieces: Piece[], radius = COIN_R): { x: number; y: number } {
  const overlaps = (x: number, y: number) => {
    for (const p of pieces) {
      if (p.pocketed || p.color === 'striker') continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const minDist = p.radius + radius + 2;
      if (dx * dx + dy * dy < minDist * minDist) return true;
    }
    return false;
  };

  if (!overlaps(CENTER, CENTER)) return { x: CENTER, y: CENTER };

  for (let ring = 1; ring <= 10; ring++) {
    const dist = ring * (radius * 2 + 3);
    const steps = ring * 10;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const tx = CENTER + Math.cos(a) * dist;
      const ty = CENTER + Math.sin(a) * dist;
      if (tx < PLAY_MIN + 80 || tx > PLAY_MAX - 80 || ty < PLAY_MIN + 80 || ty > PLAY_MAX - 80) continue;
      if (!overlaps(tx, ty)) return { x: tx, y: ty };
    }
  }
  return { x: CENTER, y: CENTER };
}

/** Sub-stepped rigid-body physics step for smooth, tunnel-free Carrom motion */
export function stepPhysics(pieces: Piece[], dt: number, callbacks: StepCallbacks): boolean {
  const clampedDt = Math.min(dt, 0.04);
  const substeps = 6;
  const subDt = clampedDt / substeps;

  const coinRestitution = 0.87;
  const wallRestitution = 0.78;
  // Powdered birch surface friction (exponential decay + light linear stop)
  const dampPerSub = Math.pow(0.24, subDt);
  const linearDecel = 185; // px/s^2

  let anyMoving = false;

  for (let s = 0; s < substeps; s++) {
    // 1. Move active pieces & apply surface friction
    for (const p of pieces) {
      if (p.pocketed) continue;

      p.x += p.vx * subDt;
      p.y += p.vy * subDt;
      p.angle += p.omega * subDt;

      const speed = Math.hypot(p.vx, p.vy);
      if (speed > 0) {
        const nextSpeed = Math.max(0, speed * dampPerSub - linearDecel * subDt);
        if (nextSpeed < 6) {
          p.vx = 0;
          p.vy = 0;
          p.omega *= 0.8;
        } else {
          const ratio = nextSpeed / speed;
          p.vx *= ratio;
          p.vy *= ratio;
          p.omega *= 0.992;
        }
      }
    }

    // 2. Check corner pockets (gentle lip suction + capture)
    for (const p of pieces) {
      if (p.pocketed) continue;
      for (const pocket of POCKETS) {
        const dx = pocket.x - p.x;
        const dy = pocket.y - p.y;
        const dist = Math.hypot(dx, dy);

        // Pocket rim gravitational pull when rolling over edge
        if (dist < pocket.radius + p.radius * 0.48 && dist > 1) {
          const pull = (1 - dist / (pocket.radius + p.radius * 0.48)) * 580;
          p.vx += (dx / dist) * pull * subDt;
          p.vy += (dy / dist) * pull * subDt;
        }

        const captureRadius = p.color === 'striker' ? pocket.radius - 4 : pocket.radius - 1;
        if (dist < captureRadius) {
          p.pocketed = true;
          p.fallProgress = 0;
          p.pocketX = pocket.x;
          p.pocketY = pocket.y;
          p.vx = 0;
          p.vy = 0;
          p.omega = 0;
          callbacks.onPocketed?.(p);
          break;
        }
      }
    }

    // 3. Hardwood frame rail rebounds
    for (const p of pieces) {
      if (p.pocketed) continue;
      const minX = PLAY_MIN + p.radius;
      const maxX = PLAY_MAX - p.radius;
      const minY = PLAY_MIN + p.radius;
      const maxY = PLAY_MAX - p.radius;

      if (p.x < minX) {
        p.x = minX;
        const impact = Math.abs(p.vx);
        p.vx = impact * wallRestitution;
        p.omega = p.vy * 0.015;
        if (impact > 45) callbacks.onRailHit?.(Math.min(1, impact / 850));
      } else if (p.x > maxX) {
        p.x = maxX;
        const impact = Math.abs(p.vx);
        p.vx = -impact * wallRestitution;
        p.omega = -p.vy * 0.015;
        if (impact > 45) callbacks.onRailHit?.(Math.min(1, impact / 850));
      }

      if (p.y < minY) {
        p.y = minY;
        const impact = Math.abs(p.vy);
        p.vy = impact * wallRestitution;
        p.omega = -p.vx * 0.015;
        if (impact > 45) callbacks.onRailHit?.(Math.min(1, impact / 850));
      } else if (p.y > maxY) {
        p.y = maxY;
        const impact = Math.abs(p.vy);
        p.vy = -impact * wallRestitution;
        p.omega = p.vx * 0.015;
        if (impact > 45) callbacks.onRailHit?.(Math.min(1, impact / 850));
      }
    }

    // 4. Pairwise elastic coin-coin & striker-coin collisions
    for (let i = 0; i < pieces.length; i++) {
      const a = pieces[i];
      if (a.pocketed) continue;
      for (let j = i + 1; j < pieces.length; j++) {
        const b = pieces[j];
        if (b.pocketed) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius;
        const distSq = dx * dx + dy * dy;

        if (distSq >= minDist * minDist || distSq === 0) continue;

        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;

        // Positional correction (prevent overlap sinking)
        const overlap = minDist - dist;
        const totalMass = a.mass + b.mass;
        const aShare = b.mass / totalMass;
        const bShare = a.mass / totalMass;

        a.x -= nx * overlap * aShare;
        a.y -= ny * overlap * aShare;
        b.x += nx * overlap * bShare;
        b.y += ny * overlap * bShare;

        // Relative velocity along contact normal
        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;

        if (velAlongNormal > 0) continue;

        const impulse = (-(1 + coinRestitution) * velAlongNormal) / (1 / a.mass + 1 / b.mass);
        const ix = impulse * nx;
        const iy = impulse * ny;

        a.vx -= ix / a.mass;
        a.vy -= iy / a.mass;
        b.vx += ix / b.mass;
        b.vy += iy / b.mass;

        // Subtle tangential spin
        const tx = -ny;
        const ty = nx;
        const vt = rvx * tx + rvy * ty;
        a.omega -= vt * 0.012;
        b.omega += vt * 0.012;

        const impactSpeed = Math.abs(velAlongNormal);
        if (impactSpeed > 28) {
          const isHeavy = a.color === 'striker' || b.color === 'striker';
          callbacks.onCoinHit?.(Math.min(1, impactSpeed / 920), isHeavy);
        }
      }
    }
  }

  // Update pocket fall animations and determine if anything is still in motion
  for (const p of pieces) {
    if (p.pocketed) {
      if (p.fallProgress < 1) {
        p.fallProgress = Math.min(1, p.fallProgress + clampedDt * 5.2);
        p.x += (p.pocketX - p.x) * Math.min(1, clampedDt * 18);
        p.y += (p.pocketY - p.y) * Math.min(1, clampedDt * 18);
        anyMoving = true;
      }
      continue;
    }
    if (Math.abs(p.vx) > 0 || Math.abs(p.vy) > 0) {
      anyMoving = true;
    }
  }

  return anyMoving;
}

/** Ray-casts the striker path to render a subtle, crisp aiming guide and object-coin cut line */
export function computeAimPreview(
  pieces: Piece[],
  startX: number,
  startY: number,
  dirX: number,
  dirY: number,
  maxLen = 620
): AimLineResult {
  let closestT = maxLen;
  let hitPiece: Piece | null = null;

  // Wall intersections
  const minX = PLAY_MIN + STRIKER_R;
  const maxX = PLAY_MAX - STRIKER_R;
  const minY = PLAY_MIN + STRIKER_R;
  const maxY = PLAY_MAX - STRIKER_R;

  if (dirX < -0.0001) {
    const t = (minX - startX) / dirX;
    if (t > 0 && t < closestT) closestT = t;
  } else if (dirX > 0.0001) {
    const t = (maxX - startX) / dirX;
    if (t > 0 && t < closestT) closestT = t;
  }
  if (dirY < -0.0001) {
    const t = (minY - startY) / dirY;
    if (t > 0 && t < closestT) closestT = t;
  } else if (dirY > 0.0001) {
    const t = (maxY - startY) / dirY;
    if (t > 0 && t < closestT) closestT = t;
  }

  // Piece circle intersections (swept striker radius)
  for (const p of pieces) {
    if (p.pocketed || p.color === 'striker') continue;
    const sumR = p.radius + STRIKER_R;
    const ocX = startX - p.x;
    const ocY = startY - p.y;
    const b = ocX * dirX + ocY * dirY;
    const c = ocX * ocX + ocY * ocY - sumR * sumR;
    const disc = b * b - c;
    if (disc < 0) continue;
    const t = -b - Math.sqrt(disc);
    if (t > 0.5 && t < closestT) {
      closestT = t;
      hitPiece = p;
    }
  }

  const hitX = startX + dirX * closestT;
  const hitY = startY + dirY * closestT;

  if (hitPiece) {
    const tx = hitPiece.x - hitX;
    const ty = hitPiece.y - hitY;
    const tl = Math.hypot(tx, ty) || 1;
    return {
      hitX,
      hitY,
      hitPiece,
      targetDirX: tx / tl,
      targetDirY: ty / tl,
    };
  }

  return { hitX, hitY, hitPiece: null };
}

export interface BotShot {
  strikerX: number;
  vx: number;
  vy: number;
}

/** Smart Carrom AI that computes direct pot lines, avoids blocking coins, and scales with difficulty */
export function computeBotShot(
  pieces: Piece[],
  botColor: Player,
  queenPending: boolean,
  difficulty: Difficulty
): BotShot {
  const baselineY = getBaselineY(botColor);
  const targets = pieces.filter(
    (p) =>
      !p.pocketed &&
      (queenPending
        ? p.color === botColor
        : p.color === botColor || p.color === 'queen')
  );

  // Fallback if somehow no targets
  if (targets.length === 0) {
    const x = findClearStrikerX(pieces, CENTER, baselineY);
    return { strikerX: x, vx: 0, vy: botColor === 'black' ? 880 : -880 };
  }

  const hasClearSegment = (x1: number, y1: number, x2: number, y2: number, ignoreId: string, clearance: number): boolean => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1) return true;
    for (const p of pieces) {
      if (p.pocketed || p.color === 'striker' || p.id === ignoreId) continue;
      const t = Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.y - y1) * dy) / lenSq));
      const cx = x1 + dx * t;
      const cy = y1 + dy * t;
      const d = Math.hypot(p.x - cx, p.y - cy);
      if (d < p.radius + clearance) return false;
    }
    return true;
  };

  interface Candidate {
    score: number;
    strikerX: number;
    dirX: number;
    dirY: number;
    speed: number;
  }

  let best: Candidate | null = null;
  const candidateXs: number[] = [];
  for (let x = BASELINE_MIN_X; x <= BASELINE_MAX_X; x += 28) {
    if (isStrikerSpotClear(pieces, x, baselineY)) candidateXs.push(x);
  }
  if (candidateXs.length === 0) {
    candidateXs.push(findClearStrikerX(pieces, CENTER, baselineY));
  }

  for (const target of targets) {
    for (const pocket of POCKETS) {
      const toPocketX = pocket.x - target.x;
      const toPocketY = pocket.y - target.y;
      const coinToPocketDist = Math.hypot(toPocketX, toPocketY);
      if (coinToPocketDist < 1) continue;
      const pnx = toPocketX / coinToPocketDist;
      const pny = toPocketY / coinToPocketDist;

      // Ghost striker center behind target coin
      const ghostX = target.x - pnx * (target.radius + STRIKER_R);
      const ghostY = target.y - pny * (target.radius + STRIKER_R);

      // Skip if ghost position is out of bounds
      if (ghostX < PLAY_MIN + STRIKER_R || ghostX > PLAY_MAX - STRIKER_R || ghostY < PLAY_MIN + STRIKER_R || ghostY > PLAY_MAX - STRIKER_R) {
        continue;
      }

      const coinPathClear = hasClearSegment(target.x, target.y, pocket.x, pocket.y, target.id, COIN_R * 0.92);

      for (const sx of candidateXs) {
        const vx = ghostX - sx;
        const vy = ghostY - baselineY;
        const strikerDist = Math.hypot(vx, vy);
        if (strikerDist < 36) continue;

        const snx = vx / strikerDist;
        const sny = vy / strikerDist;

        // Cut angle dot product: 1.0 = dead straight, 0 = impossible 90 deg graze
        const alignment = snx * pnx + sny * pny;
        if (alignment < 0.28) continue;

        const strikerPathClear = hasClearSegment(sx, baselineY, ghostX, ghostY, target.id, STRIKER_R * 0.85);

        // Favor clear straight shots, lower distance, and slightly favor Queen if safe
        let score = alignment * 120 - (strikerDist + coinToPocketDist) * 0.09;
        if (strikerPathClear) score += 95;
        if (coinPathClear) score += 110;
        if (target.color === 'queen' && !queenPending) score += 26;
        // Prefer forward-going shots (moving away from own baseline)
        const forward = botColor === 'black' ? sny > 0.12 : sny < -0.12;
        if (forward) score += 35;

        const speed = Math.min(
          MAX_SHOT_SPEED * 0.96,
          Math.max(580, 480 + strikerDist * 0.58 + coinToPocketDist * 0.82) / Math.max(0.55, alignment)
        );

        if (!best || score > best.score) {
          best = { score, strikerX: sx, dirX: snx, dirY: sny, speed };
        }
      }
    }
  }

  // Fallback: direct break / nudge toward closest target coin
  if (!best) {
    const target = targets[Math.floor(Math.random() * targets.length)];
    const sx = findClearStrikerX(pieces, Math.max(BASELINE_MIN_X, Math.min(BASELINE_MAX_X, target.x + (Math.random() - 0.5) * 90)), baselineY);
    const dx = target.x - sx;
    const dy = target.y - baselineY;
    const len = Math.hypot(dx, dy) || 1;
    best = {
      score: 0,
      strikerX: sx,
      dirX: dx / len,
      dirY: dy / len,
      speed: MAX_SHOT_SPEED * 0.78,
    };
  }

  // Add realistic human-like aiming variance by difficulty
  const angleSpread = difficulty === 'EASY' ? 0.14 : difficulty === 'MEDIUM' ? 0.052 : 0.014;
  const speedSpread = difficulty === 'EASY' ? 0.22 : difficulty === 'MEDIUM' ? 0.09 : 0.03;

  const baseAngle = Math.atan2(best.dirY, best.dirX);
  const noisyAngle = baseAngle + (Math.random() * 2 - 1) * angleSpread;
  const noisySpeed = Math.min(
    MAX_SHOT_SPEED,
    Math.max(500, best.speed * (1 + (Math.random() * 2 - 1) * speedSpread))
  );

  return {
    strikerX: best.strikerX,
    vx: Math.cos(noisyAngle) * noisySpeed,
    vy: Math.sin(noisyAngle) * noisySpeed,
  };
}
