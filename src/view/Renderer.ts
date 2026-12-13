import {
  SASH_MARGIN_BOTTOM,
  SASH_MARGIN_TOP,
  SASH_MARGIN_X,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../core/PhysicsWorld';
import { Droplet } from '../model/GameTypes';
import { GameViewModel } from '../viewmodel/GameViewModel';

/**
 * 2.5D 窓ガラス＆流体水滴レンダラー
 * - 雨天ボケ背景 + 窓サッシ枠 + ゴボ斜光
 * - 空間パケット（親水レール・ホコリ・撥水ワックス）のリアルタイム描画
 * - 屈折・コースティクス・ティアドロップ変形を備えた水滴レンダリング
 */
export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly bgCache: HTMLCanvasElement;
  private elapsed = 0;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D Canvas コンテキストの初期化に失敗しました。');
    }
    this.ctx = ctx;
    this.bgCache = this.createBackgroundCache();
  }

  /**
   * 静的な雨天ボケ背景＋窓ガラスベースをオフスクリーンキャンバスへ事前描画
   */
  private createBackgroundCache(): HTMLCanvasElement {
    const off = document.createElement('canvas');
    off.width = WORLD_WIDTH;
    off.height = WORLD_HEIGHT;
    const g = off.getContext('2d')!;

    // 深い雨の日のブルー〜スレートグラデーション
    const bgGrad = g.createLinearGradient(0, 0, WORLD_WIDTH * 0.4, WORLD_HEIGHT);
    bgGrad.addColorStop(0, '#0f1f33');
    bgGrad.addColorStop(0.45, '#19324d');
    bgGrad.addColorStop(0.82, '#1f3f58');
    bgGrad.addColorStop(1, '#122638');
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // 窓の外のボケ光（街灯・雨の反射ボケ）
    const bokehSpots = [
      { x: 95, y: 150, r: 78, color: 'rgba(130, 195, 255, 0.14)' },
      { x: 350, y: 210, r: 95, color: 'rgba(255, 210, 145, 0.10)' },
      { x: 240, y: 380, r: 120, color: 'rgba(115, 215, 240, 0.11)' },
      { x: 110, y: 540, r: 85, color: 'rgba(255, 190, 130, 0.08)' },
      { x: 365, y: 615, r: 90, color: 'rgba(120, 200, 255, 0.12)' },
      { x: 215, y: 685, r: 70, color: 'rgba(170, 230, 255, 0.09)' },
    ];
    for (const b of bokehSpots) {
      const rg = g.createRadialGradient(b.x, b.y, 4, b.x, b.y, b.r);
      rg.addColorStop(0, b.color);
      rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      g.fillStyle = rg;
      g.beginPath();
      g.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      g.fill();
    }

    // ガラス表面の極小結露粒（静的ベース）
    g.fillStyle = 'rgba(215, 240, 255, 0.06)';
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 420; i++) {
      const rx = SASH_MARGIN_X + rand() * (WORLD_WIDTH - SASH_MARGIN_X * 2);
      const ry = SASH_MARGIN_TOP + rand() * (WORLD_HEIGHT - SASH_MARGIN_TOP - SASH_MARGIN_BOTTOM);
      const rr = 0.7 + rand() * 1.6;
      g.beginPath();
      g.arc(rx, ry, rr, 0, Math.PI * 2);
      g.fill();
    }

    // 窓サッシ枠からのゴボ斜光（斜めに差し込む柔らかな光条）
    g.save();
    g.globalCompositeOperation = 'screen';
    const drawRay = (x0: number, y0: number, width: number, alpha: number) => {
      const grad = g.createLinearGradient(x0, y0, x0 + 280, y0 + 480);
      grad.addColorStop(0, `rgba(185, 232, 255, ${alpha})`);
      grad.addColorStop(0.55, `rgba(145, 210, 250, ${alpha * 0.45})`);
      grad.addColorStop(1, 'rgba(145, 210, 250, 0)');
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x0 + width, y0);
      g.lineTo(x0 + width + 320, y0 + 560);
      g.lineTo(x0 + 320, y0 + 560);
      g.closePath();
      g.fill();
    };
    drawRay(-40, 40, 115, 0.11);
    drawRay(155, -20, 140, 0.085);
    drawRay(300, 120, 95, 0.06);
    g.restore();

    return off;
  }

  /**
   * 1フレーム分の描画を実行する
   */
  render(vm: GameViewModel, dt: number): void {
    this.elapsed += dt;
    const ctx = this.ctx;

    ctx.save();
    // 1. 雨天ボケ背景＆ゴボ斜光
    ctx.drawImage(this.bgCache, 0, 0);

    // 2. 空間パケット（撥水ワックス・ホコリ・親水レール）
    this.drawSpatialPackets(vm);

    // 3. 最下部排水溝（カップ）
    this.drawDrainCup(vm);

    // 4. 引っ張りスリングショットの視覚的ガイド
    this.drawAimGuide(vm);

    // 5. 水滴（野良 → 自機の順で描画）
    const droplets = vm.world.droplets;
    for (const d of droplets) {
      if (!d.isPlayer) this.drawDroplet(d);
    }
    const player = vm.world.getPlayer();
    if (player) {
      this.drawDroplet(player);
    }

    // 6. パーティクル・連鎖ポップアップ
    this.drawParticles(vm);
    this.drawFloatingTexts(vm);

    // 7. 窓サッシ枠（最前面フレーム）
    this.drawWindowSash();

    ctx.restore();
  }

  /**
   * 空間パケットグリッド（親水レール・ホコリ・撥水ワックス）の描画
   */
  private drawSpatialPackets(vm: GameViewModel): void {
    const ctx = this.ctx;
    const grid = vm.world.grid;
    const cs = grid.cellSize;
    const half = cs * 0.5;

    for (let r = 0; r < grid.rows; r++) {
      const cy = r * cs + half;
      for (let c = 0; c < grid.cols; c++) {
        const idx = r * grid.cols + c;
        const cx = c * cs + half;

        // 撥水ワックス（シアン〜虹色の光沢コーティング）
        const wax = grid.wax[idx];
        if (wax > 0.08) {
          ctx.fillStyle = `rgba(110, 245, 225, ${wax * 0.22})`;
          ctx.beginPath();
          ctx.arc(cx, cy, cs * 0.72, 0, Math.PI * 2);
          ctx.fill();
        }

        // ホコリ・チョーク粉（乾いたマットな粉状バンカー）
        const dust = grid.dust[idx];
        if (dust > 0.08) {
          ctx.fillStyle = `rgba(218, 202, 174, ${dust * 0.34})`;
          ctx.beginPath();
          ctx.arc(cx, cy, cs * 0.78, 0, Math.PI * 2);
          ctx.fill();
        }

        // 親水レール（通過後の輝く水の道）
        const wet = grid.wetness[idx];
        if (wet > 0.06) {
          ctx.fillStyle = `rgba(165, 235, 255, ${wet * 0.32})`;
          ctx.beginPath();
          ctx.arc(cx, cy, cs * (0.62 + wet * 0.25), 0, Math.PI * 2);
          ctx.fill();
          if (wet > 0.38) {
            ctx.fillStyle = `rgba(240, 252, 255, ${(wet - 0.35) * 0.26})`;
            ctx.beginPath();
            ctx.arc(cx - 1.5, cy - 1.5, cs * 0.28, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  }

  /**
   * 最下部の排水溝（カップ）を描画する
   */
  private drawDrainCup(vm: GameViewModel): void {
    const ctx = this.ctx;
    const cup = vm.world.cup;
    const left = cup.x - cup.width * 0.5;
    const top = cup.y - cup.height * 0.5;

    // 排水溝の受け皿シャドウ
    const glow = ctx.createRadialGradient(
      cup.x,
      cup.y,
      8,
      cup.x,
      cup.y,
      cup.width * 0.72,
    );
    const pulse = 0.22 + Math.sin(this.elapsed * 3.5) * 0.06;
    glow.addColorStop(0, `rgba(95, 235, 255, ${pulse})`);
    glow.addColorStop(1, 'rgba(95, 235, 255, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(cup.x, cup.y - 4, cup.width * 0.75, 28, 0, 0, Math.PI * 2);
    ctx.fill();

    // 金属排水スリット本体
    ctx.fillStyle = '#0a1520';
    this.roundRect(ctx, left, top, cup.width, cup.height, 8);
    ctx.fill();

    ctx.strokeStyle = 'rgba(130, 225, 255, 0.75)';
    ctx.lineWidth = 2;
    this.roundRect(ctx, left, top, cup.width, cup.height, 8);
    ctx.stroke();

    // 排水グリル（縦スリット）
    ctx.strokeStyle = 'rgba(155, 200, 225, 0.35)';
    ctx.lineWidth = 2;
    const slits = 7;
    for (let i = 1; i < slits; i++) {
      const sx = left + (cup.width * i) / slits;
      ctx.beginPath();
      ctx.moveTo(sx, top + 6);
      ctx.lineTo(sx, top + cup.height - 6);
      ctx.stroke();
    }

    // 視覚的誘導シェブロン（テキストなしでゴールを直感伝達）
    const chevronY = top - 12 + Math.sin(this.elapsed * 4) * 3;
    ctx.strokeStyle = 'rgba(145, 240, 255, 0.65)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cup.x - 10, chevronY - 5);
    ctx.lineTo(cup.x, chevronY + 3);
    ctx.lineTo(cup.x + 10, chevronY - 5);
    ctx.stroke();
  }

  /**
   * リアルタイム屈折・コースティクス・ティアドロップ変形付き水滴描画
   */
  private drawDroplet(d: Droplet): void {
    const ctx = this.ctx;
    const speed = Math.hypot(d.vx, d.vy);
    const angle = speed > 18 ? Math.atan2(d.vy, d.vx) : Math.PI * 0.5;

    // 高速滑走時の縦伸び + 合体時のぷるぷる振動
    const stretch = Math.min(0.28, (speed / 650) * 0.25);
    const wobbleOsc = d.wobble > 0 ? Math.sin(this.elapsed * 32) * d.wobble * 0.14 : 0;
    const scaleX = 1 + stretch + wobbleOsc;
    const scaleY = 1 - stretch * 0.55 - wobbleOsc * 0.6;

    ctx.save();
    ctx.translate(d.x, d.y);

    // 1. ガラス面への柔らかなドロップシャドウ＆透過コースティクス光
    ctx.fillStyle = 'rgba(5, 14, 24, 0.42)';
    ctx.beginPath();
    ctx.ellipse(2.5, 4.5, d.radius * 0.96, d.radius * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();

    // レンズ集光（コースティクス）
    ctx.fillStyle = d.isPlayer
      ? 'rgba(130, 245, 255, 0.32)'
      : 'rgba(195, 238, 255, 0.24)';
    ctx.beginPath();
    ctx.ellipse(2, 5.5, d.radius * 0.55, d.radius * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. 水滴本体（進行方向へ変形）
    ctx.save();
    ctx.rotate(angle);
    ctx.scale(scaleX, scaleY);

    const bodyGrad = ctx.createRadialGradient(
      -d.radius * 0.28,
      -d.radius * 0.28,
      d.radius * 0.1,
      0,
      0,
      d.radius,
    );
    if (d.isPlayer) {
      bodyGrad.addColorStop(0, 'rgba(230, 252, 255, 0.88)');
      bodyGrad.addColorStop(0.42, 'rgba(105, 220, 255, 0.48)');
      bodyGrad.addColorStop(0.84, 'rgba(42, 138, 195, 0.55)');
      bodyGrad.addColorStop(1, 'rgba(195, 248, 255, 0.85)');
    } else {
      bodyGrad.addColorStop(0, 'rgba(235, 248, 255, 0.72)');
      bodyGrad.addColorStop(0.5, 'rgba(150, 210, 242, 0.34)');
      bodyGrad.addColorStop(0.86, 'rgba(52, 115, 165, 0.42)');
      bodyGrad.addColorStop(1, 'rgba(215, 244, 255, 0.72)');
    }

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(0, 0, d.radius, 0, Math.PI * 2);
    ctx.fill();

    // 輪郭リムライト
    ctx.strokeStyle = d.isPlayer
      ? d.isSliding
        ? 'rgba(255, 232, 120, 0.95)'
        : 'rgba(145, 245, 255, 0.92)'
      : 'rgba(210, 242, 255, 0.52)';
    ctx.lineWidth = d.isPlayer ? 2.1 : 1.1;
    ctx.stroke();

    ctx.restore();

    // 3. 光源方向の固定スペキュラハイライト（左上からの窓斜光を反射）
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.beginPath();
    ctx.ellipse(
      -d.radius * 0.34,
      -d.radius * 0.36,
      d.radius * 0.28,
      d.radius * 0.16,
      -0.65,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // 下端の屈折光（二次ハイライト）
    ctx.fillStyle = 'rgba(175, 245, 255, 0.55)';
    ctx.beginPath();
    ctx.ellipse(
      d.radius * 0.24,
      d.radius * 0.38,
      d.radius * 0.22,
      d.radius * 0.1,
      -0.4,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // 4. 自機水滴の臨界質量インジケーター（リングゲージ）
    if (d.isPlayer) {
      const ratio = Math.min(1, d.criticalRatio);
      const ringR = d.radius + 5.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = d.isSliding
        ? '#ffe066'
        : ratio > 0.75
          ? '#7ef9ff'
          : 'rgba(120, 225, 255, 0.78)';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * ratio);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * スリングショット引っ張り時の直感的なベクトル矢印ガイド
   */
  private drawAimGuide(vm: GameViewModel): void {
    const aim = vm.aim;
    const player = vm.world.getPlayer();
    if (!aim.active || !player || aim.power < 0.04) return;

    const ctx = this.ctx;
    const vx = aim.velocity.x;
    const vy = aim.velocity.y;
    const speed = Math.hypot(vx, vy);
    if (speed < 1) return;

    const dirX = vx / speed;
    const dirY = vy / speed;
    const arrowLen = 36 + aim.power * 135;

    ctx.save();

    // パワーに応じた色（水色 → 黄金色）
    const color =
      aim.power > 0.78
        ? 'rgba(255, 224, 102, 0.92)'
        : 'rgba(126, 249, 255, 0.9)';

    // 引っ張り側のテンションライン
    ctx.strokeStyle = 'rgba(200, 240, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(player.x, player.y);
    ctx.lineTo(
      player.x - dirX * (20 + aim.power * 75),
      player.y - dirY * (20 + aim.power * 75),
    );
    ctx.stroke();

    // 発射方向の予測ドット（重力によるわずかなカーブを反映）
    ctx.setLineDash([]);
    const steps = 8;
    for (let i = 1; i <= steps; i++) {
      const t = (i / steps) * (0.28 + aim.power * 0.24);
      const px = player.x + vx * t * 0.72;
      const py = player.y + vy * t * 0.72 + 0.5 * 140 * t * t;
      const r = (1 - i / (steps + 2)) * 4.8;
      ctx.fillStyle = color;
      ctx.globalAlpha = 1 - i / (steps + 1.5);
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 矢印ヘッド
    ctx.globalAlpha = 0.95;
    const tipX = player.x + dirX * arrowLen;
    const tipY = player.y + dirY * arrowLen;
    const headSize = 11;
    const ang = Math.atan2(dirY, dirX);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(
      tipX - Math.cos(ang - 0.55) * headSize,
      tipY - Math.sin(ang - 0.55) * headSize,
    );
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(
      tipX - Math.cos(ang + 0.55) * headSize,
      tipY - Math.sin(ang + 0.55) * headSize,
    );
    ctx.stroke();

    ctx.restore();
  }

  private drawParticles(vm: GameViewModel): void {
    const ctx = this.ctx;
    for (const p of vm.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawFloatingTexts(vm: GameViewModel): void {
    const ctx = this.ctx;
    for (const t of vm.floatingTexts) {
      const alpha = Math.max(0, t.life / t.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 16px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(8, 20, 32, 0.7)';
      ctx.fillText(t.text, t.x + 1, t.y + 1);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
  }

  /**
   * 窓サッシ枠（アルミサッシの質感と内側ベベル影）
   */
  private drawWindowSash(): void {
    const ctx = this.ctx;

    // 外枠サッシ本体
    ctx.fillStyle = '#1b2836';
    ctx.fillRect(0, 0, WORLD_WIDTH, SASH_MARGIN_TOP);
    ctx.fillRect(0, WORLD_HEIGHT - SASH_MARGIN_BOTTOM, WORLD_WIDTH, SASH_MARGIN_BOTTOM);
    ctx.fillRect(0, 0, SASH_MARGIN_X, WORLD_HEIGHT);
    ctx.fillRect(WORLD_WIDTH - SASH_MARGIN_X, 0, SASH_MARGIN_X, WORLD_HEIGHT);

    // 内側ハイライトエッジ
    ctx.strokeStyle = 'rgba(170, 210, 240, 0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(
      SASH_MARGIN_X,
      SASH_MARGIN_TOP,
      WORLD_WIDTH - SASH_MARGIN_X * 2,
      WORLD_HEIGHT - SASH_MARGIN_TOP - SASH_MARGIN_BOTTOM,
    );

    // サッシ内側の落ち影
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(
      SASH_MARGIN_X + 2,
      SASH_MARGIN_TOP + 2,
      WORLD_WIDTH - SASH_MARGIN_X * 2 - 4,
      WORLD_HEIGHT - SASH_MARGIN_TOP - SASH_MARGIN_BOTTOM - 4,
    );
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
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
}
