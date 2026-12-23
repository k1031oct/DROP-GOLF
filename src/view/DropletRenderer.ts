import { WORLD_HEIGHT, WORLD_WIDTH } from '../core/PhysicsWorld';
import { Droplet } from '../model/GameTypes';

interface TrailPoint {
  x: number;
  y: number;
  r: number;
}

interface SatelliteDrop {
  x: number;
  y: number;
  r: number;
  life: number;
  maxLife: number;
}

const MAX_TRAIL_POINTS = 10;
const MAX_SATELLITES = 64;

/**
 * 写実的水滴レンダラー（Canvas2D のみ）
 * - 背景キャッシュのクリップ＋上下反転・拡大・下方オフセットによるレンズ屈折
 * - 光源方向（左上）基準の非均一フレネル反射
 * - メニスカス（暗い接触リング＋内側集光帯）とアンビエントオクルージョン影の分離
 * - 滑落時のテーパードな水の尾（トレイル）と微小残留水滴（サテライト）
 */
export class DropletRenderer {
  private readonly trails = new Map<number, TrailPoint[]>();
  private readonly satellites: SatelliteDrop[] = [];
  private spawnCounter = 0;

  /**
   * 滑落トレイルと微小サテライト水滴の履歴をフレーム更新する
   */
  updateTrails(droplets: Droplet[], dt: number): void {
    // サテライト水滴の自然蒸発フェード
    for (let i = this.satellites.length - 1; i >= 0; i--) {
      this.satellites[i].life -= dt;
      if (this.satellites[i].life <= 0) {
        this.satellites.splice(i, 1);
      }
    }

    const activeIds = new Set<number>();
    for (const d of droplets) {
      activeIds.add(d.id);
      const speed = Math.hypot(d.vx, d.vy);
      const isFast = d.isSliding || speed > 55;

      let pts = this.trails.get(d.id);
      if (!isFast) {
        // 停止したら尾を少しずつ短くして消す
        if (pts && pts.length > 0) {
          pts.shift();
          if (pts.length === 0) this.trails.delete(d.id);
        }
        continue;
      }

      if (!pts) {
        pts = [];
        this.trails.set(d.id, pts);
      }

      const last = pts[pts.length - 1];
      const dist = last ? Math.hypot(d.x - last.x, d.y - last.y) : 999;

      // ステージ切替等の大ジャンプ時は履歴リセット
      if (dist > 95 && last) {
        pts.length = 0;
      }

      if (dist >= 5.5) {
        pts.push({ x: d.x, y: d.y, r: d.radius });
        if (pts.length > MAX_TRAIL_POINTS) {
          pts.shift();
        }

        // 滑落軌跡上に微小な残留水滴（サテライト）を配置
        this.spawnCounter++;
        if (this.spawnCounter % 2 === 0 && this.satellites.length < MAX_SATELLITES) {
          const inv = speed > 1 ? 1 / speed : 0;
          const jitter = ((this.spawnCounter * 37) % 11 - 5) * 0.55;
          const sx = d.x - d.vx * inv * (d.radius * 0.9) - d.vy * inv * jitter;
          const sy = d.y - d.vy * inv * (d.radius * 0.9) + d.vx * inv * jitter;
          const sr = 1.1 + ((this.spawnCounter * 17) % 10) * 0.14;
          const maxLife = 1.3 + ((this.spawnCounter * 13) % 10) * 0.12;
          this.satellites.push({ x: sx, y: sy, r: sr, life: maxLife, maxLife });
        }
      }
    }

    // 消滅・合体した水滴のトレイルを掃除
    for (const id of this.trails.keys()) {
      if (!activeIds.has(id)) {
        this.trails.delete(id);
      }
    }
  }

  /**
   * 滑落時の水の尾（トレイル）と微小サテライトを描画する（水滴本体の下層）
   */
  drawTrailsAndSatellites(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. 後方に細る水の尾（テーパード・トレイル）
    for (const pts of this.trails.values()) {
      if (pts.length < 2) continue;
      for (let i = 1; i < pts.length; i++) {
        const t = i / pts.length; // 0(尾端) .. 1(水滴直後)
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const width = Math.max(1.2, p1.r * 0.62 * t * t);

        // 水の尾本体
        ctx.strokeStyle = `rgba(175, 232, 255, ${(0.24 * t).toFixed(3)})`;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        // 尾の細ハイライト
        if (t > 0.35) {
          ctx.strokeStyle = `rgba(240, 252, 255, ${(0.22 * t).toFixed(3)})`;
          ctx.lineWidth = Math.max(0.7, width * 0.32);
          ctx.beginPath();
          ctx.moveTo(p0.x - 0.6, p0.y - 0.6);
          ctx.lineTo(p1.x - 0.6, p1.y - 0.6);
          ctx.stroke();
        }
      }
    }

    // 2. 軌跡上の微小な残留水滴（サテライト）
    for (const s of this.satellites) {
      const a = Math.max(0, Math.min(1, s.life / s.maxLife));
      // 微小な接地影
      ctx.fillStyle = `rgba(4, 12, 22, ${(0.32 * a).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x + 0.6, s.y + 1.0, s.r * 1.05, 0, Math.PI * 2);
      ctx.fill();

      // 水粒本体
      ctx.fillStyle = `rgba(185, 235, 255, ${(0.42 * a).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();

      // 極小スペキュラ
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.72 * a).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x - s.r * 0.32, s.y - s.r * 0.32, Math.max(0.45, s.r * 0.35), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /**
   * 単一の水滴を描画する
   */
  drawDroplet(
    ctx: CanvasRenderingContext2D,
    d: Droplet,
    bgCache: HTMLCanvasElement,
    elapsed: number,
  ): void {
    const speed = Math.hypot(d.vx, d.vy);
    const angle = speed > 18 ? Math.atan2(d.vy, d.vx) : Math.PI * 0.5;
    const r = d.radius;

    // 高速滑走時の縦伸び + 合体時のぷるぷる振動
    const stretch = Math.min(0.28, (speed / 650) * 0.25);
    const wobbleOsc = d.wobble > 0 ? Math.sin(elapsed * 32) * d.wobble * 0.14 : 0;
    const scaleX = 1 + stretch + wobbleOsc;
    const scaleY = 1 - stretch * 0.55 - wobbleOsc * 0.6;

    ctx.save();
    ctx.translate(d.x, d.y);

    // 1. ガラス面へのアンビエントオクルージョン影と透過コースティクスを分離描画
    this.drawContactShadowAndCaustics(ctx, d, r);

    // 2. 水滴本体（進行方向へ変形したクリップ空間内）
    ctx.save();
    ctx.rotate(angle);
    ctx.scale(scaleX, scaleY);

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();

    // 2a. レンズ屈折: 背景キャッシュを上下反転＋わずかに拡大＋下方オフセットで描画
    this.drawRefractedBackground(ctx, d, r, angle, scaleX, scaleY, bgCache);

    // 2b. 水滴の内部ボリューム（上部はわずかに深く、下部へ光が抜ける球面トーン）
    const bodyGrad = ctx.createRadialGradient(-r * 0.22, -r * 0.3, r * 0.08, 0, r * 0.1, r * 1.05);
    if (d.isPlayer) {
      bodyGrad.addColorStop(0, 'rgba(18, 56, 92, 0.26)');
      bodyGrad.addColorStop(0.55, 'rgba(65, 195, 245, 0.22)');
      bodyGrad.addColorStop(0.84, 'rgba(120, 232, 255, 0.36)');
      bodyGrad.addColorStop(1, 'rgba(215, 252, 255, 0.48)');
    } else {
      bodyGrad.addColorStop(0, 'rgba(14, 34, 58, 0.24)');
      bodyGrad.addColorStop(0.55, 'rgba(135, 195, 230, 0.12)');
      bodyGrad.addColorStop(0.85, 'rgba(180, 232, 252, 0.26)');
      bodyGrad.addColorStop(1, 'rgba(230, 248, 255, 0.38)');
    }
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(-r - 2, -r - 2, (r + 2) * 2, (r + 2) * 2);

    // 2c. メニスカス: 水滴底の暗い接触リング＋内側の明るい集光帯
    this.drawMeniscusInsideClip(ctx, d, r, angle, scaleX, scaleY);

    ctx.restore();

    // 3. 光源方向（左上）基準の非均一フレネル反射リング
    this.drawDirectionalFresnel(ctx, d, r, angle, scaleX, scaleY);

    // 4. 光源方向のスペキュラハイライト（主ハイライト＋極小輝点）
    this.drawSpecularHighlights(ctx, r);

    // 5. 自機水滴の臨界質量インジケーター（リングゲージ）
    if (d.isPlayer) {
      this.drawCriticalRing(ctx, d, r);
    }

    ctx.restore();
  }

  /**
   * ガラス面へのアンビエントオクルージョン（AO）影と透過コースティクスを分離描画
   */
  private drawContactShadowAndCaustics(
    ctx: CanvasRenderingContext2D,
    d: Droplet,
    r: number,
  ): void {
    // (a) ガラス面への柔らかい広がりドロップシャドウ（右下へオフセット）
    ctx.fillStyle = 'rgba(3, 10, 18, 0.34)';
    ctx.beginPath();
    ctx.ellipse(r * 0.2, r * 0.34, r * 1.02, r * 0.94, 0.15, 0, Math.PI * 2);
    ctx.fill();

    // (b) 密着アンビエントオクルージョン影（水滴底の直下に締まった暗部）
    ctx.fillStyle = 'rgba(2, 7, 14, 0.5)';
    ctx.beginPath();
    ctx.ellipse(r * 0.06, r * 0.14, r * 0.98, r * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();

    // (c) 透過コースティクス（影の右下側に集光する明るいレンズ光帯）
    const cx = r * 0.24;
    const cy = r * 0.44;
    const caustGrad = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r * 0.68);
    if (d.isPlayer) {
      caustGrad.addColorStop(0, 'rgba(165, 250, 255, 0.46)');
      caustGrad.addColorStop(0.55, 'rgba(110, 232, 255, 0.22)');
      caustGrad.addColorStop(1, 'rgba(110, 232, 255, 0)');
    } else {
      caustGrad.addColorStop(0, 'rgba(218, 245, 255, 0.34)');
      caustGrad.addColorStop(0.55, 'rgba(165, 224, 250, 0.15)');
      caustGrad.addColorStop(1, 'rgba(165, 224, 250, 0)');
    }
    ctx.fillStyle = caustGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 0.68, r * 0.48, 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * 水滴内部のレンズ屈折（背景キャッシュを上下反転＋拡大＋下方オフセットで描画）
   */
  private drawRefractedBackground(
    ctx: CanvasRenderingContext2D,
    d: Droplet,
    r: number,
    angle: number,
    scaleX: number,
    scaleY: number,
    bgCache: HTMLCanvasElement,
  ): void {
    const magnify = 1.24;
    const sampleR = Math.max(8, r * 1.15);
    const sx = Math.max(0, Math.min(WORLD_WIDTH - sampleR * 2, d.x - sampleR));
    const sy = Math.max(0, Math.min(WORLD_HEIGHT - sampleR * 2, d.y - sampleR));
    const sw = Math.min(sampleR * 2, WORLD_WIDTH - sx);
    const sh = Math.min(sampleR * 2, WORLD_HEIGHT - sy);

    ctx.save();
    // 進行方向の変形を戻し、ワールド上下軸基準で上下反転屈折をかける
    ctx.scale(1 / scaleX, 1 / scaleY);
    ctx.rotate(-angle);
    ctx.translate(0, r * 0.14);
    ctx.scale(magnify, -magnify);
    ctx.drawImage(bgCache, sx, sy, sw, sh, -sampleR, -sampleR, sampleR * 2, sampleR * 2);
    ctx.restore();
  }

  /**
   * クリップ内部のメニスカス（暗い接触リング＋下部内側の明るい集光帯）
   */
  private drawMeniscusInsideClip(
    ctx: CanvasRenderingContext2D,
    d: Droplet,
    r: number,
    angle: number,
    scaleX: number,
    scaleY: number,
  ): void {
    ctx.save();
    // ワールド軸基準で下側（重力・集光側）へ配置
    ctx.scale(1 / scaleX, 1 / scaleY);
    ctx.rotate(-angle);

    // 内側の明るい集光帯（下部エッジに沿って光が溜まる現象）
    ctx.strokeStyle = d.isPlayer
      ? 'rgba(190, 252, 255, 0.68)'
      : 'rgba(215, 245, 255, 0.56)';
    ctx.lineWidth = Math.max(1.6, r * 0.17);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.84, 0.28, Math.PI - 0.28);
    ctx.stroke();

    // 暗い接触リング（水滴とガラス面のメニスカス暗帯）
    ctx.strokeStyle = 'rgba(5, 16, 30, 0.62)';
    ctx.lineWidth = Math.max(1.5, r * 0.13);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.97, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * 光源方向（左上）基準の非均一フレネル反射リング
   */
  private drawDirectionalFresnel(
    ctx: CanvasRenderingContext2D,
    d: Droplet,
    r: number,
    angle: number,
    scaleX: number,
    scaleY: number,
  ): void {
    ctx.save();
    ctx.rotate(angle);
    ctx.scale(scaleX, scaleY);

    // 薄いベース輪郭（水滴全体の境目を破綻させない最小限の縁）
    ctx.strokeStyle = d.isPlayer
      ? d.isSliding
        ? 'rgba(255, 232, 120, 0.78)'
        : 'rgba(135, 240, 255, 0.64)'
      : 'rgba(190, 232, 252, 0.32)';
    ctx.lineWidth = d.isPlayer ? 1.8 : 1.0;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    // 光源（左上 = -2.35 rad）を回転補正して水滴ローカル角度へ変換
    const lightLocal = -Math.PI * 0.75 - angle;
    ctx.lineCap = 'round';

    // 光源側の強いフレネル反射弧
    ctx.strokeStyle = d.isPlayer
      ? 'rgba(235, 253, 255, 0.94)'
      : 'rgba(242, 250, 255, 0.82)';
    ctx.lineWidth = d.isPlayer ? 2.1 : 1.45;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.96, lightLocal - 0.88, lightLocal + 0.88);
    ctx.stroke();

    // 対角（右下）側の柔らかな透過フレネル弧
    ctx.strokeStyle = d.isPlayer
      ? 'rgba(155, 248, 255, 0.62)'
      : 'rgba(195, 238, 255, 0.44)';
    ctx.lineWidth = d.isPlayer ? 1.6 : 1.1;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.95, lightLocal + Math.PI - 0.72, lightLocal + Math.PI + 0.72);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * 窓斜光を映したスペキュラハイライト
   */
  private drawSpecularHighlights(ctx: CanvasRenderingContext2D, r: number): void {
    // 主ハイライト（左上）
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.34, -r * 0.36, r * 0.24, r * 0.13, -0.68, 0, Math.PI * 2);
    ctx.fill();

    // シャープな極小ピンポイント輝点
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.beginPath();
    ctx.arc(-r * 0.44, -r * 0.22, Math.max(1.0, r * 0.08), 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * 自機水滴の臨界質量インジケーター（リングゲージ）
   */
  private drawCriticalRing(ctx: CanvasRenderingContext2D, d: Droplet, r: number): void {
    const ratio = Math.min(1, d.criticalRatio);
    const ringR = r + 5.5;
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
}
