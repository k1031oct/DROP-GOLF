import { GameViewModel } from '../viewmodel/GameViewModel';
import { BackgroundCache } from './BackgroundCache';
import { DropletRenderer } from './DropletRenderer';
import { SashCache } from './SashCache';
import { ZoneRenderer } from './ZoneRenderer';

/**
 * 2.5D 窓ガラス＆流体水滴レンダラー（描画オーケストレーター）
 * - BackgroundCache: 3層ボケ背景・ガラス面質感・微弱な外光ゆらぎ
 * - ZoneRenderer: 薄膜干渉ワックス・粒状スペックルホコリ・連続ストリーク親水レール
 * - DropletRenderer: レンズ屈折・非均一フレネル・メニスカス・滑落トレイル＆サテライト
 * - SashCache: ブラッシュドアルミサッシ・継ぎ目・ビス・ゴムパッキン・下枠水溜まり反射
 */
export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly bgCache: BackgroundCache;
  private readonly sashCache: SashCache;
  private readonly zoneRenderer: ZoneRenderer;
  private readonly dropletRenderer: DropletRenderer;
  private elapsed = 0;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D Canvas コンテキストの初期化に失敗しました。');
    }
    this.ctx = ctx;
    this.bgCache = new BackgroundCache();
    this.sashCache = new SashCache();
    this.zoneRenderer = new ZoneRenderer();
    this.dropletRenderer = new DropletRenderer();
  }

  /**
   * 1フレーム分の描画を実行する
   */
  render(vm: GameViewModel, dt: number): void {
    this.elapsed += dt;
    const ctx = this.ctx;
    const droplets = vm.world.droplets;

    // 滑落トレイル＆微小サテライトの更新
    this.dropletRenderer.updateTrails(droplets, dt);

    ctx.save();

    // 1. 雨天ボケ背景＆ガラス質感＋微弱な外光ゆらぎ（雲の通過）
    ctx.drawImage(this.bgCache.canvas, 0, 0);
    this.bgCache.drawAmbientLightShift(ctx, this.elapsed);

    // 2. 空間パケット（撥水ワックス・ホコリ・親水レール）
    this.zoneRenderer.render(ctx, vm.world.grid);

    // 3. 最下部排水溝（カップ）
    this.drawDrainCup(vm);

    // 4. 引っ張りスリングショットの視覚的ガイド
    this.drawAimGuide(vm);

    // 5. 滑落時の水の尾＆微小サテライト → 水滴本体（野良 → 自機の順）
    this.dropletRenderer.drawTrailsAndSatellites(ctx);
    for (const d of droplets) {
      if (!d.isPlayer) {
        this.dropletRenderer.drawDroplet(ctx, d, this.bgCache.canvas, this.elapsed);
      }
    }
    const player = vm.world.getPlayer();
    if (player) {
      this.dropletRenderer.drawDroplet(ctx, player, this.bgCache.canvas, this.elapsed);
    }

    // 6. パーティクル・連鎖ポップアップ
    this.drawParticles(vm);
    this.drawFloatingTexts(vm);

    // 7. 窓サッシ枠（最前面フレーム・静的キャッシュ）
    ctx.drawImage(this.sashCache.canvas, 0, 0);

    ctx.restore();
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
