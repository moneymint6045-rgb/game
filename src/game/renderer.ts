import {
  BASELINE_BLACK_Y,
  BASELINE_MAX_X,
  BASELINE_MIN_X,
  BASELINE_WHITE_Y,
  BOARD_SIZE,
  CENTER,
  COIN_R,
  FRAME_WIDTH,
  MAX_DRAG_DIST,
  MIN_DRAG_DIST,
  PLAY_MAX,
  PLAY_MIN,
  POCKETS,
  Piece,
  Player,
  STRIKER_R,
} from './types';
import { AimLineResult } from './physics';

export interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface PocketRipple {
  x: number;
  y: number;
  progress: number;
  color: string;
}

export interface DragAimState {
  active: boolean;
  dirX: number;
  dirY: number;
  power: number; // 0..1
  pullDist: number;
  preview: AimLineResult | null;
}

export interface BotAimVisual {
  dirX: number;
  dirY: number;
  progress: number; // 0..1
}

export class CarromRenderer {
  private staticCanvas: HTMLCanvasElement | null = null;
  private staticDpr = 0;

  private ensureStaticBoard(dpr: number): HTMLCanvasElement {
    const safeDpr = Math.min(2, Math.max(1, dpr));
    if (this.staticCanvas && Math.abs(this.staticDpr - safeDpr) < 0.05) {
      return this.staticCanvas;
    }
    const canvas = document.createElement('canvas');
    const px = Math.round(BOARD_SIZE * safeDpr);
    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(safeDpr, safeDpr);
      this.drawStaticBoard(ctx);
    }
    this.staticCanvas = canvas;
    this.staticDpr = safeDpr;
    return canvas;
  }

  private drawStaticBoard(ctx: CanvasRenderingContext2D): void {
    // 1. Outer Indian Rosewood frame
    const cornerR = 46;
    ctx.save();
    this.roundRect(ctx, 0, 0, BOARD_SIZE, BOARD_SIZE, cornerR);
    ctx.clip();

    const frameGrad = ctx.createLinearGradient(0, 0, BOARD_SIZE, BOARD_SIZE);
    frameGrad.addColorStop(0, '#5a2e1a');
    frameGrad.addColorStop(0.28, '#3b1c0f');
    frameGrad.addColorStop(0.65, '#472314');
    frameGrad.addColorStop(1, '#261108');
    ctx.fillStyle = frameGrad;
    ctx.fillRect(0, 0, BOARD_SIZE, BOARD_SIZE);

    // Subtle horizontal & vertical wood grain on frame rails
    ctx.globalAlpha = 0.14;
    ctx.strokeStyle = '#140804';
    for (let i = 0; i < BOARD_SIZE; i += 5) {
      const jitter = Math.sin(i * 0.21) * 2.2;
      ctx.lineWidth = (i % 15 === 0) ? 1.8 : 0.9;
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.bezierCurveTo(320, i + jitter, 680, i - jitter, BOARD_SIZE, i);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Warm bevel highlight along outer edge
    this.roundRect(ctx, 2, 2, BOARD_SIZE - 4, BOARD_SIZE - 4, cornerR - 2);
    ctx.strokeStyle = 'rgba(235, 190, 140, 0.26)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Subtle corner brass studs (decorative craftsmanship)
    const studOffsets = [
      [34, 34],
      [BOARD_SIZE - 34, 34],
      [34, BOARD_SIZE - 34],
      [BOARD_SIZE - 34, BOARD_SIZE - 34],
    ];
    for (const [sx, sy] of studOffsets) {
      const sg = ctx.createRadialGradient(sx - 1.5, sy - 1.5, 0.5, sx, sy, 5.5);
      sg.addColorStop(0, '#f3d99b');
      sg.addColorStop(0.65, '#b68942');
      sg.addColorStop(1, '#593d18');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sx, sy, 5.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mitered rail corner lines
    ctx.strokeStyle = 'rgba(20, 8, 3, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(PLAY_MIN, PLAY_MIN);
    ctx.moveTo(BOARD_SIZE, 0); ctx.lineTo(PLAY_MAX, PLAY_MIN);
    ctx.moveTo(0, BOARD_SIZE); ctx.lineTo(PLAY_MIN, PLAY_MAX);
    ctx.moveTo(BOARD_SIZE, BOARD_SIZE); ctx.lineTo(PLAY_MAX, PLAY_MAX);
    ctx.stroke();

    ctx.restore();

    // 2. Inner recessed birch plywood playing surface
    const innerR = 14;
    ctx.save();
    this.roundRect(ctx, PLAY_MIN, PLAY_MIN, PLAY_MAX - PLAY_MIN, PLAY_MAX - PLAY_MIN, innerR);
    ctx.clip();

    const surfaceGrad = ctx.createRadialGradient(CENTER, CENTER - 40, 40, CENTER, CENTER, 620);
    surfaceGrad.addColorStop(0, '#f3e1c2');
    surfaceGrad.addColorStop(0.55, '#ead0a8');
    surfaceGrad.addColorStop(1, '#d7b585');
    ctx.fillStyle = surfaceGrad;
    ctx.fillRect(PLAY_MIN, PLAY_MIN, PLAY_MAX - PLAY_MIN, PLAY_MAX - PLAY_MIN);

    // Fine organic plywood birch wood grain
    for (let y = PLAY_MIN; y < PLAY_MAX; y += 3.5) {
      const wave = Math.sin(y * 0.045) * 4 + Math.cos(y * 0.017) * 6;
      const alpha = 0.025 + ((Math.sin(y * 0.37) + 1) * 0.018);
      ctx.strokeStyle = `rgba(128, 86, 40, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(PLAY_MIN, y);
      ctx.bezierCurveTo(
        CENTER - 140, y + wave,
        CENTER + 140, y - wave * 0.8,
        PLAY_MAX, y + wave * 0.3
      );
      ctx.stroke();
    }

    // Subtle boric-acid carrom powder dusting specks
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    ctx.fillStyle = 'rgba(255, 252, 244, 0.34)';
    for (let i = 0; i < 420; i++) {
      const px = PLAY_MIN + 20 + rand() * (PLAY_MAX - PLAY_MIN - 40);
      const py = PLAY_MIN + 20 + rand() * (PLAY_MAX - PLAY_MIN - 40);
      const r = 0.6 + rand() * 1.4;
      ctx.fillRect(px, py, r, r);
    }

    // 3. Traditional Carrom Center Compass Star & Rings
    this.drawCenterArt(ctx);

    // 4. Four Baselines (top/bottom bold, left/right classic)
    this.drawBaseline(ctx, BASELINE_MIN_X, BASELINE_MAX_X, BASELINE_WHITE_Y, 'horizontal', true);
    this.drawBaseline(ctx, BASELINE_MIN_X, BASELINE_MAX_X, BASELINE_BLACK_Y, 'horizontal', true);
    this.drawBaseline(ctx, BASELINE_MIN_X, BASELINE_MAX_X, PLAY_MIN + 160, 'vertical', false);
    this.drawBaseline(ctx, BASELINE_MIN_X, BASELINE_MAX_X, PLAY_MAX - 160, 'vertical', false);

    // 5. Diagonal corner guide arrows with crescent arcs
    this.drawCornerArrow(ctx, Math.PI * 1.25); // top-left
    this.drawCornerArrow(ctx, Math.PI * 1.75); // top-right
    this.drawCornerArrow(ctx, Math.PI * 0.75); // bottom-left
    this.drawCornerArrow(ctx, Math.PI * 0.25); // bottom-right

    // 6. Deep recessed corner pockets
    for (const pocket of POCKETS) {
      // Soft outer lip ring
      const lipGrad = ctx.createRadialGradient(pocket.x, pocket.y, pocket.radius - 4, pocket.x, pocket.y, pocket.radius + 7);
      lipGrad.addColorStop(0, 'rgba(30, 14, 7, 0.85)');
      lipGrad.addColorStop(1, 'rgba(80, 42, 18, 0)');
      ctx.fillStyle = lipGrad;
      ctx.beginPath();
      ctx.arc(pocket.x, pocket.y, pocket.radius + 7, 0, Math.PI * 2);
      ctx.fill();

      // Deep hole
      const holeGrad = ctx.createRadialGradient(pocket.x + 5, pocket.y + 5, 4, pocket.x, pocket.y, pocket.radius);
      holeGrad.addColorStop(0, '#070403');
      holeGrad.addColorStop(0.75, '#120a07');
      holeGrad.addColorStop(1, '#2d1a11');
      ctx.fillStyle = holeGrad;
      ctx.beginPath();
      ctx.arc(pocket.x, pocket.y, pocket.radius, 0, Math.PI * 2);
      ctx.fill();

      // Subtle inner pocket rim edge
      ctx.strokeStyle = 'rgba(205, 165, 110, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pocket.x, pocket.y, pocket.radius - 0.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Inner rail drop shadow onto playing surface
    const shadowW = 18;
    const topSh = ctx.createLinearGradient(0, PLAY_MIN, 0, PLAY_MIN + shadowW);
    topSh.addColorStop(0, 'rgba(38, 17, 7, 0.36)');
    topSh.addColorStop(1, 'rgba(38, 17, 7, 0)');
    ctx.fillStyle = topSh;
    ctx.fillRect(PLAY_MIN, PLAY_MIN, PLAY_MAX - PLAY_MIN, shadowW);

    const leftSh = ctx.createLinearGradient(PLAY_MIN, 0, PLAY_MIN + shadowW, 0);
    leftSh.addColorStop(0, 'rgba(38, 17, 7, 0.28)');
    leftSh.addColorStop(1, 'rgba(38, 17, 7, 0)');
    ctx.fillStyle = leftSh;
    ctx.fillRect(PLAY_MIN, PLAY_MIN, shadowW, PLAY_MAX - PLAY_MIN);

    const bottomSh = ctx.createLinearGradient(0, PLAY_MAX, 0, PLAY_MAX - 12);
    bottomSh.addColorStop(0, 'rgba(38, 17, 7, 0.22)');
    bottomSh.addColorStop(1, 'rgba(38, 17, 7, 0)');
    ctx.fillStyle = bottomSh;
    ctx.fillRect(PLAY_MIN, PLAY_MAX - 12, PLAY_MAX - PLAY_MIN, 12);

    const rightSh = ctx.createLinearGradient(PLAY_MAX, 0, PLAY_MAX - 12, 0);
    rightSh.addColorStop(0, 'rgba(38, 17, 7, 0.22)');
    rightSh.addColorStop(1, 'rgba(38, 17, 7, 0)');
    ctx.fillStyle = rightSh;
    ctx.fillRect(PLAY_MAX - 12, PLAY_MIN, 12, PLAY_MAX - PLAY_MIN);

    // Crisp inner wooden trim outline
    this.roundRect(ctx, PLAY_MIN + 0.5, PLAY_MIN + 0.5, PLAY_MAX - PLAY_MIN - 1, PLAY_MAX - PLAY_MIN - 1, innerR);
    ctx.strokeStyle = 'rgba(42, 20, 9, 0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
  }

  private drawCenterArt(ctx: CanvasRenderingContext2D): void {
    const ink = '#2d1c14';
    const crimson = '#a82220';

    ctx.save();
    ctx.translate(CENTER, CENTER);

    // Outer circle
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, 122, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = crimson;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 114, 0, Math.PI * 2);
    ctx.stroke();

    // Faint inner ring
    ctx.strokeStyle = 'rgba(45, 28, 20, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.stroke();

    // 8-point compass rose star
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 4);
      const len = i % 2 === 0 ? 110 : 88;
      const w = i % 2 === 0 ? 16 : 12;

      // Left half (ink)
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-w, -w * 1.15);
      ctx.lineTo(0, -len);
      ctx.closePath();
      ctx.fill();

      // Right half (crimson / warm ochre alternating)
      ctx.fillStyle = i % 2 === 0 ? crimson : '#8f5e24';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(w, -w * 1.15);
      ctx.lineTo(0, -len);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    // Center Queen ring
    ctx.fillStyle = '#ead0a8';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, COIN_R + 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = crimson;
    ctx.beginPath();
    ctx.arc(0, 0, COIN_R - 1, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(245, 224, 178, 0.6)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(0, 0, COIN_R - 6, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private drawBaseline(
    ctx: CanvasRenderingContext2D,
    start: number,
    end: number,
    fixed: number,
    axis: 'horizontal' | 'vertical',
    active: boolean
  ): void {
    const lineHalfGap = 20;
    const circleR = 20.5;
    const ink = active ? '#2b1b13' : 'rgba(43, 27, 19, 0.42)';
    const red = active ? '#b42522' : 'rgba(180, 37, 34, 0.4)';

    ctx.save();
    ctx.strokeStyle = ink;
    ctx.lineWidth = active ? 2.4 : 1.5;

    if (axis === 'horizontal') {
      ctx.beginPath();
      ctx.moveTo(start, fixed - lineHalfGap);
      ctx.lineTo(end, fixed - lineHalfGap);
      ctx.moveTo(start, fixed + lineHalfGap);
      ctx.lineTo(end, fixed + lineHalfGap);
      ctx.stroke();

      // Faint subtle center guide line on active baselines
      if (active) {
        ctx.strokeStyle = 'rgba(43, 27, 19, 0.14)';
        ctx.setLineDash([6, 8]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(start + circleR, fixed);
        ctx.lineTo(end - circleR, fixed);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      for (const cx of [start, end]) {
        ctx.fillStyle = red;
        ctx.beginPath();
        ctx.arc(cx, fixed, circleR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = active ? 2.4 : 1.4;
        ctx.stroke();

        ctx.strokeStyle = 'rgba(244, 224, 184, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(cx, fixed, circleR - 6, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.moveTo(fixed - lineHalfGap, start);
      ctx.lineTo(fixed - lineHalfGap, end);
      ctx.moveTo(fixed + lineHalfGap, start);
      ctx.lineTo(fixed + lineHalfGap, end);
      ctx.stroke();

      for (const cy of [start, end]) {
        ctx.fillStyle = red;
        ctx.beginPath();
        ctx.arc(fixed, cy, circleR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawCornerArrow(ctx: CanvasRenderingContext2D, angle: number): void {
    ctx.save();
    ctx.translate(CENTER, CENTER);
    ctx.rotate(angle);

    // Subtle diagonal line pointing toward corner pocket
    ctx.strokeStyle = 'rgba(43, 27, 19, 0.72)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(192, 0);
    ctx.lineTo(445, 0);
    ctx.stroke();

    // Small arrowhead near pocket
    ctx.fillStyle = '#2b1b13';
    ctx.beginPath();
    ctx.moveTo(458, 0);
    ctx.lineTo(436, -8);
    ctx.lineTo(441, 0);
    ctx.lineTo(436, 8);
    ctx.closePath();
    ctx.fill();

    // Classic decorative crescent arc near center end
    ctx.strokeStyle = '#a82220';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(232, 0, 36, Math.PI * 0.65, Math.PI * 1.35);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(43, 27, 19, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(232, 0, 29, Math.PI * 0.7, Math.PI * 1.3);
    ctx.stroke();

    // Small red diamond dot
    ctx.fillStyle = '#2b1b13';
    ctx.beginPath();
    ctx.arc(192, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  public render(
    ctx: CanvasRenderingContext2D,
    dpr: number,
    pieces: Piece[],
    turn: Player,
    canInteract: boolean,
    strikerValid: boolean,
    dragAim: DragAimState,
    botAim: BotAimVisual | null,
    particles: DustParticle[],
    ripples: PocketRipple[],
    hoveringStriker: boolean,
    timeSec: number
  ): void {
    ctx.save();
    ctx.clearRect(0, 0, BOARD_SIZE, BOARD_SIZE);

    // 1. Static cached board
    const boardImg = this.ensureStaticBoard(dpr);
    ctx.drawImage(boardImg, 0, 0, BOARD_SIZE, BOARD_SIZE);

    // 2. Active baseline subtle highlight ring
    if (canInteract) {
      const activeY = turn === 'white' ? BASELINE_WHITE_Y : BASELINE_BLACK_Y;
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.42)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(BASELINE_MIN_X, activeY - 21);
      ctx.lineTo(BASELINE_MAX_X, activeY - 21);
      ctx.moveTo(BASELINE_MIN_X, activeY + 21);
      ctx.lineTo(BASELINE_MAX_X, activeY + 21);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Pocket ripples
    for (const r of ripples) {
      ctx.save();
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = Math.max(0, (1 - r.progress) * 0.75);
      ctx.lineWidth = 3 * (1 - r.progress * 0.6);
      ctx.beginPath();
      ctx.arc(r.x, r.y, 26 + r.progress * 38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const striker = pieces.find((p) => p.color === 'striker');

    // 4. Bot shot preview aim line
    if (botAim && striker && !striker.pocketed) {
      const alpha = Math.sin(Math.min(1, botAim.progress) * Math.PI) * 0.62;
      ctx.save();
      ctx.strokeStyle = `rgba(217, 119, 6, ${alpha.toFixed(3)})`;
      ctx.setLineDash([8, 8]);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(striker.x, striker.y);
      ctx.lineTo(striker.x + botAim.dirX * 260, striker.y + botAim.dirY * 260);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 5. Player aiming trajectory guide & power ring
    if (dragAim.active && dragAim.pullDist >= MIN_DRAG_DIST && striker && !striker.pocketed) {
      this.drawAimGuide(ctx, striker, dragAim);
    }

    // 6. Draw all coins first (bottom layer), then striker on top
    for (const p of pieces) {
      if (p.color === 'striker') continue;
      if (p.pocketed && p.fallProgress >= 1) continue;
      this.drawPiece(ctx, p, true, false, timeSec);
    }

    if (striker && !(striker.pocketed && striker.fallProgress >= 1)) {
      const showReadyRing = canInteract && !dragAim.active && (hoveringStriker || strikerValid);
      this.drawPiece(ctx, striker, strikerValid, showReadyRing && hoveringStriker, timeSec);

      // Gentle breathing halo when it's player's turn and ready to pull
      if (canInteract && !dragAim.active) {
        const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.8);
        ctx.save();
        ctx.strokeStyle = strikerValid
          ? `rgba(245, 158, 11, ${(0.28 + pulse * 0.34).toFixed(3)})`
          : 'rgba(220, 38, 38, 0.85)';
        ctx.lineWidth = strikerValid ? 2.5 : 3.5;
        ctx.beginPath();
        ctx.arc(striker.x, striker.y, STRIKER_R + 6 + pulse * 3.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 7. Powdery collision dust particles
    for (const pt of particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (0.6 + alpha * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Keep unused import lint-free if MAX_DRAG_DIST not used directly elsewhere
    void FRAME_WIDTH;
    void MAX_DRAG_DIST;

    ctx.restore();
  }

  private drawAimGuide(ctx: CanvasRenderingContext2D, striker: Piece, dragAim: DragAimState): void {
    const power = dragAim.power;
    const hueColor =
      power < 0.45 ? '#0f766e' : power < 0.78 ? '#d97706' : '#b91c1c';

    // Pull-back sling handle behind striker
    const pullX = striker.x - dragAim.dirX * dragAim.pullDist;
    const pullY = striker.y - dragAim.dirY * dragAim.pullDist;

    ctx.save();

    // Power tension line behind striker
    ctx.strokeStyle = hueColor;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(striker.x, striker.y);
    ctx.lineTo(pullX, pullY);
    ctx.stroke();

    // Thumb anchor knob
    ctx.fillStyle = hueColor;
    ctx.beginPath();
    ctx.arc(pullX, pullY, 7 + power * 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff8eb';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Power ring gauge around striker
    ctx.globalAlpha = 0.88;
    ctx.strokeStyle = 'rgba(40, 20, 10, 0.25)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(striker.x, striker.y, STRIKER_R + 10, 0, Math.PI * 2);
    ctx.stroke();

    const startA = Math.atan2(-dragAim.dirY, -dragAim.dirX);
    const sweep = Math.PI * 2 * power;
    ctx.strokeStyle = hueColor;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(striker.x, striker.y, STRIKER_R + 10, startA - sweep / 2, startA + sweep / 2);
    ctx.stroke();

    // Forward trajectory ray
    if (dragAim.preview) {
      const { hitX, hitY, hitPiece, targetDirX, targetDirY } = dragAim.preview;

      ctx.strokeStyle = 'rgba(43, 27, 19, 0.65)';
      ctx.setLineDash([7, 7]);
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(striker.x + dragAim.dirX * (STRIKER_R + 6), striker.y + dragAim.dirY * (STRIKER_R + 6));
      ctx.lineTo(hitX, hitY);
      ctx.stroke();
      ctx.setLineDash([]);

      // White inner dash highlight for readability over black coins & art
      ctx.strokeStyle = 'rgba(255, 250, 238, 0.72)';
      ctx.setLineDash([7, 7]);
      ctx.lineDashOffset = 7;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(striker.x + dragAim.dirX * (STRIKER_R + 6), striker.y + dragAim.dirY * (STRIKER_R + 6));
      ctx.lineTo(hitX, hitY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Ghost striker ring at impact point
      ctx.strokeStyle = hitPiece ? 'rgba(217, 119, 6, 0.85)' : 'rgba(43, 27, 19, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hitX, hitY, STRIKER_R, 0, Math.PI * 2);
      ctx.stroke();

      // Short predicted coin cut direction arrow
      if (hitPiece && targetDirX !== undefined && targetDirY !== undefined) {
        const lineLen = 68 + power * 58;
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(hitPiece.x, hitPiece.y);
        ctx.lineTo(hitPiece.x + targetDirX * lineLen, hitPiece.y + targetDirY * lineLen);
        ctx.stroke();

        // Highlight target coin edge
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.88)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(hitPiece.x, hitPiece.y, hitPiece.radius + 3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawPiece(
    ctx: CanvasRenderingContext2D,
    p: Piece,
    isValid: boolean,
    hovered: boolean,
    timeSec: number
  ): void {
    const scale = p.pocketed ? Math.max(0.08, 1 - p.fallProgress * 0.85) : hovered ? 1.04 : 1;
    const alpha = p.pocketed ? Math.max(0, 1 - p.fallProgress) : isValid ? 1 : 0.65;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalAlpha = alpha;

    // Grounded contact shadow
    if (!p.pocketed) {
      ctx.fillStyle = 'rgba(30, 14, 6, 0.34)';
      ctx.beginPath();
      ctx.arc(2.5, 4.2, p.radius * (p.color === 'striker' ? 1.03 : 1.01), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.scale(scale, scale);
    ctx.rotate(p.angle);

    const r = p.radius;

    if (p.color === 'white') {
      const grad = ctx.createRadialGradient(-r * 0.28, -r * 0.32, r * 0.1, 0, 0, r);
      grad.addColorStop(0, '#fffaf0');
      grad.addColorStop(0.55, '#f0dfc0');
      grad.addColorStop(0.88, '#cfb183');
      grad.addColorStop(1, '#a98653');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#8b683b';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Turned concentric lathe grooves
      ctx.strokeStyle = 'rgba(139, 104, 59, 0.42)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.color === 'black') {
      const grad = ctx.createRadialGradient(-r * 0.28, -r * 0.32, r * 0.08, 0, 0, r);
      grad.addColorStop(0, '#5a534c');
      grad.addColorStop(0.42, '#2d2824');
      grad.addColorStop(0.88, '#171412');
      grad.addColorStop(1, '#090807');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#0e0b09';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Concentric lathe grooves (warm specular edge)
      ctx.strokeStyle = 'rgba(218, 198, 168, 0.22)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.color === 'queen') {
      const grad = ctx.createRadialGradient(-r * 0.28, -r * 0.32, r * 0.08, 0, 0, r);
      grad.addColorStop(0, '#f87171');
      grad.addColorStop(0.42, '#dc2626');
      grad.addColorStop(0.85, '#991b1b');
      grad.addColorStop(1, '#580d0d');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#450a0a';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Gold filigree rings & small star
      ctx.strokeStyle = '#fcd34d';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + timeSec * 0;
        const ox = Math.cos(a) * r * 0.38;
        const oy = Math.sin(a) * r * 0.38;
        const ia = a + Math.PI / 6;
        const ix = Math.cos(ia) * r * 0.18;
        const iy = Math.sin(ia) * r * 0.18;
        if (i === 0) ctx.moveTo(ox, oy);
        else ctx.lineTo(ox, oy);
        ctx.lineTo(ix, iy);
      }
      ctx.closePath();
      ctx.fill();
    } else if (p.color === 'striker') {
      const grad = ctx.createRadialGradient(-r * 0.28, -r * 0.32, r * 0.06, 0, 0, r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.48, '#f4e6ca');
      grad.addColorStop(0.84, '#d3b27e');
      grad.addColorStop(1, '#8c6638');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isValid ? '#432512' : '#dc2626';
      ctx.lineWidth = isValid ? 2.6 : 3.2;
      ctx.stroke();

      // Ornate compass inlay
      ctx.strokeStyle = '#1b5e4c';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#b42522';
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 2);
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.62);
        ctx.lineTo(r * 0.14, -r * 0.2);
        ctx.lineTo(0, -r * 0.12);
        ctx.lineTo(-r * 0.14, -r * 0.2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }

    // Top specular sheen
    ctx.rotate(-p.angle);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.22, -r * 0.34, r * 0.42, r * 0.2, -0.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
