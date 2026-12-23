import {
  SASH_MARGIN_BOTTOM,
  SASH_MARGIN_TOP,
  SASH_MARGIN_X,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../core/PhysicsWorld';

/**
 * 決定論的な簡易擬似乱数生成器（描画キャッシュ用）
 */
function createSeededRandom(initialSeed: number): () => number {
  let seed = initialSeed >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/**
 * 雨天窓ガラスの静的背景キャッシュおよび微弱な外光ゆらぎ描画を担当
 * - 大中小3層のボケ（遠景建物シルエット・中景街灯ボケ・近景雨筋）
 * - ガラス面の縦雨筋痕跡・拭き残し状の曇りムラ・微細ノイズグレイン・静的結露粒
 * - 雲の通過によるごく弱い外光明滅（事前キャッシュ合成）
 */
export class BackgroundCache {
  public readonly canvas: HTMLCanvasElement;
  private readonly cloudLightCanvas: HTMLCanvasElement;

  constructor() {
    this.canvas = this.buildStaticBackground();
    this.cloudLightCanvas = this.buildCloudLightOverlay();
  }

  /**
   * 静的背景＋ガラス表面テクスチャをオフスクリーンへ事前描画する
   */
  private buildStaticBackground(): HTMLCanvasElement {
    const off = document.createElement('canvas');
    off.width = WORLD_WIDTH;
    off.height = WORLD_HEIGHT;
    const g = off.getContext('2d')!;
    const rand = createSeededRandom(20261220);

    // 1. ベース: 雨の夜の深いスレート〜紺グラデーション
    const bgGrad = g.createLinearGradient(0, 0, WORLD_WIDTH * 0.35, WORLD_HEIGHT);
    bgGrad.addColorStop(0, '#0c1828');
    bgGrad.addColorStop(0.38, '#152a42');
    bgGrad.addColorStop(0.75, '#1b3750');
    bgGrad.addColorStop(1, '#0f2032');
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // 2. 遠景層（大ボケ）: ぼかした建物シルエットと遠景の街明かり
    this.drawFarCityLayer(g, rand);

    // 3. 中景層（中ボケ）: 街灯・車のライト風の暖色/寒色ボケ円
    this.drawMidBokehLayer(g, rand);

    // 4. 近景層（小ボケ＆雨筋）: 細かな玉ボケと斜めに落ちる雨筋
    this.drawNearRainLayer(g, rand);

    // 5. ガラス面質感: 拭き残し状の曇りムラ・縦の雨筋痕跡・静的結露粒・微細グレイン
    this.drawGlassCondensationAndStreaks(g, rand);
    this.drawMicroNoiseGrain(g, rand);

    // 6. 窓サッシ枠からのゴボ斜光
    this.drawGoboRays(g);

    return off;
  }

  /**
   * 遠景層: 建物シルエットのぼかし矩形と大きな環境光ボケ
   */
  private drawFarCityLayer(g: CanvasRenderingContext2D, rand: () => number): void {
    g.save();
    // 遠景の空のわずかな明かり
    const skyGlow = g.createRadialGradient(
      WORLD_WIDTH * 0.28,
      WORLD_HEIGHT * 0.16,
      10,
      WORLD_WIDTH * 0.3,
      WORLD_HEIGHT * 0.22,
      290,
    );
    skyGlow.addColorStop(0, 'rgba(92, 148, 198, 0.17)');
    skyGlow.addColorStop(0.6, 'rgba(58, 104, 148, 0.07)');
    skyGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = skyGlow;
    g.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // 建物シルエット（複数層を少しずつずらしてぼかし感を表現）
    const buildings = [
      { x: 14, y: 290, w: 78, h: 510, shade: 'rgba(6, 14, 24, 0.34)' },
      { x: 78, y: 365, w: 92, h: 435, shade: 'rgba(8, 18, 30, 0.38)' },
      { x: 158, y: 245, w: 86, h: 555, shade: 'rgba(7, 16, 28, 0.32)' },
      { x: 232, y: 335, w: 108, h: 465, shade: 'rgba(9, 19, 32, 0.36)' },
      { x: 328, y: 265, w: 110, h: 535, shade: 'rgba(6, 15, 26, 0.35)' },
    ];

    for (const b of buildings) {
      // 外縁のソフトぼかし層
      g.fillStyle = 'rgba(6, 14, 24, 0.14)';
      g.fillRect(b.x - 8, b.y - 8, b.w + 16, b.h + 16);
      g.fillRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
      g.fillStyle = b.shade;
      g.fillRect(b.x, b.y, b.w, b.h);

      // 建物内のぼけた窓明かり（ごく弱い矩形ボケ）
      const rows = 8;
      const cols = 3;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rand() > 0.32) continue;
          const wx = b.x + 12 + c * ((b.w - 24) / cols);
          const wy = b.y + 22 + r * 44;
          if (wy > WORLD_HEIGHT - 80) continue;
          const warm = rand() > 0.38;
          const winColor = warm
            ? `rgba(255, 206, 138, ${0.045 + rand() * 0.045})`
            : `rgba(150, 212, 255, ${0.04 + rand() * 0.04})`;
          const wGrad = g.createRadialGradient(wx + 6, wy + 5, 1, wx + 6, wy + 5, 16);
          wGrad.addColorStop(0, winColor);
          wGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          g.fillStyle = wGrad;
          g.fillRect(wx - 10, wy - 10, 32, 30);
        }
      }
    }

    // 大きな遠景ボケ円（奥行きベース）
    const farBokeh = [
      { x: 105, y: 185, r: 105, color: 'rgba(120, 188, 250, 0.12)' },
      { x: 345, y: 245, r: 118, color: 'rgba(255, 198, 128, 0.095)' },
      { x: 220, y: 460, r: 135, color: 'rgba(105, 195, 235, 0.085)' },
      { x: 350, y: 635, r: 112, color: 'rgba(255, 182, 118, 0.075)' },
    ];
    for (const fb of farBokeh) {
      const rg = g.createRadialGradient(fb.x, fb.y, 6, fb.x, fb.y, fb.r);
      rg.addColorStop(0, fb.color);
      rg.addColorStop(0.65, fb.color.replace(/[\d.]+\)$/, '0.03)'));
      rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      g.fillStyle = rg;
      g.beginPath();
      g.arc(fb.x, fb.y, fb.r, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  /**
   * 中景層: 街灯の暖色/寒色玉ボケ（レンズ口径食風のリング感を含む）
   */
  private drawMidBokehLayer(g: CanvasRenderingContext2D, rand: () => number): void {
    g.save();
    g.globalCompositeOperation = 'screen';

    const midSpots = [
      { x: 84, y: 148, r: 36, rgb: '140, 210, 255', a: 0.13 },
      { x: 362, y: 196, r: 42, rgb: '255, 206, 138', a: 0.13 },
      { x: 292, y: 318, r: 30, rgb: '255, 178, 112', a: 0.1 },
      { x: 126, y: 410, r: 44, rgb: '115, 215, 245', a: 0.1 },
      { x: 374, y: 492, r: 34, rgb: '132, 205, 255', a: 0.11 },
      { x: 96, y: 575, r: 38, rgb: '255, 188, 126', a: 0.11 },
      { x: 268, y: 665, r: 32, rgb: '160, 228, 255', a: 0.1 },
      { x: 185, y: 268, r: 24, rgb: '255, 222, 165', a: 0.085 },
    ];

    for (const s of midSpots) {
      const rg = g.createRadialGradient(s.x, s.y, s.r * 0.15, s.x, s.y, s.r);
      rg.addColorStop(0, `rgba(${s.rgb}, ${s.a * 0.72})`);
      rg.addColorStop(0.72, `rgba(${s.rgb}, ${s.a})`);
      rg.addColorStop(0.9, `rgba(${s.rgb}, ${s.a * 0.55})`);
      rg.addColorStop(1, `rgba(${s.rgb}, 0)`);
      g.fillStyle = rg;
      g.beginPath();
      g.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      g.fill();
    }

    // 小さな玉ボケを散らす（水滴屈折時に映り込む光の点源）
    for (let i = 0; i < 22; i++) {
      const x = 34 + rand() * (WORLD_WIDTH - 68);
      const y = 40 + rand() * (WORLD_HEIGHT - 90);
      const r = 6 + rand() * 13;
      const warm = rand() > 0.52;
      const rgb = warm ? '255, 208, 148' : '150, 222, 255';
      const a = 0.055 + rand() * 0.065;
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, `rgba(${rgb}, ${a})`);
      rg.addColorStop(0.75, `rgba(${rgb}, ${a * 0.85})`);
      rg.addColorStop(1, `rgba(${rgb}, 0)`);
      g.fillStyle = rg;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  /**
   * 近景層: 窓外の斜め雨筋（背景の奥行き強調）
   */
  private drawNearRainLayer(g: CanvasRenderingContext2D, rand: () => number): void {
    g.save();
    g.lineCap = 'round';
    for (let i = 0; i < 34; i++) {
      const x = rand() * WORLD_WIDTH;
      const y = rand() * WORLD_HEIGHT;
      const len = 32 + rand() * 78;
      const dx = -len * 0.14;
      const dy = len;
      const alpha = 0.025 + rand() * 0.04;
      g.strokeStyle = `rgba(185, 226, 255, ${alpha})`;
      g.lineWidth = 0.7 + rand() * 1.1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + dx, y + dy);
      g.stroke();
    }
    g.restore();
  }

  /**
   * ガラス面の質感: 拭き残し状の曇りムラ・縦の雨筋痕跡・静的結露粒
   */
  private drawGlassCondensationAndStreaks(
    g: CanvasRenderingContext2D,
    rand: () => number,
  ): void {
    g.save();

    // 拭き残し状の曇りムラ（大きな楕円・斜め帯の薄い曇り）
    const smudges = [
      { x: 115, y: 230, rx: 110, ry: 55, rot: -0.35, a: 0.042 },
      { x: 325, y: 390, rx: 120, ry: 62, rot: 0.28, a: 0.038 },
      { x: 175, y: 615, rx: 135, ry: 52, rot: -0.22, a: 0.04 },
      { x: 295, y: 145, rx: 90, ry: 44, rot: 0.4, a: 0.032 },
    ];
    for (const sm of smudges) {
      g.save();
      g.translate(sm.x, sm.y);
      g.rotate(sm.rot);
      g.scale(1, sm.ry / sm.rx);
      const rg = g.createRadialGradient(0, 0, sm.rx * 0.1, 0, 0, sm.rx);
      rg.addColorStop(0, `rgba(210, 232, 248, ${sm.a})`);
      rg.addColorStop(0.65, `rgba(195, 224, 245, ${sm.a * 0.5})`);
      rg.addColorStop(1, 'rgba(195, 224, 245, 0)');
      g.fillStyle = rg;
      g.beginPath();
      g.arc(0, 0, sm.rx, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }

    // 縦に流れる雨筋の痕跡（薄い縦ストリーク）
    g.lineCap = 'round';
    for (let i = 0; i < 18; i++) {
      let x = SASH_MARGIN_X + 12 + rand() * (WORLD_WIDTH - SASH_MARGIN_X * 2 - 24);
      let y = SASH_MARGIN_TOP + rand() * 240;
      const segments = 5 + Math.floor(rand() * 7);
      const alpha = 0.032 + rand() * 0.038;
      g.strokeStyle = `rgba(195, 235, 255, ${alpha})`;
      g.lineWidth = 1.0 + rand() * 1.4;
      g.beginPath();
      g.moveTo(x, y);
      for (let s = 0; s < segments; s++) {
        x += (rand() - 0.5) * 7;
        y += 32 + rand() * 52;
        if (y > WORLD_HEIGHT - SASH_MARGIN_BOTTOM - 10) break;
        g.lineTo(x, y);
      }
      g.stroke();
    }

    // ガラス表面の静的結露粒（大小＋極小のハイライト付き）
    for (let i = 0; i < 420; i++) {
      const rx = SASH_MARGIN_X + rand() * (WORLD_WIDTH - SASH_MARGIN_X * 2);
      const ry =
        SASH_MARGIN_TOP +
        rand() * (WORLD_HEIGHT - SASH_MARGIN_TOP - SASH_MARGIN_BOTTOM);
      const rr = 0.65 + rand() * 1.65;
      const alpha = 0.045 + rand() * 0.055;
      g.fillStyle = `rgba(215, 240, 255, ${alpha})`;
      g.beginPath();
      g.arc(rx, ry, rr, 0, Math.PI * 2);
      g.fill();
      if (rr > 1.55) {
        g.fillStyle = 'rgba(255, 255, 255, 0.14)';
        g.beginPath();
        g.arc(rx - rr * 0.3, ry - rr * 0.3, rr * 0.32, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();
  }

  /**
   * ガラス面の微細ノイズグレイン（事前キャッシュに1回だけ焼き込み）
   */
  private drawMicroNoiseGrain(g: CanvasRenderingContext2D, rand: () => number): void {
    const img = g.getImageData(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    const data = img.data;
    const len = data.length;
    for (let i = 0; i < len; i += 4) {
      const grain = (rand() - 0.5) * 9;
      data[i] = Math.max(0, Math.min(255, data[i] + grain));
      data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + grain));
      data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + grain));
    }
    g.putImageData(img, 0, 0);
  }

  /**
   * 窓サッシ枠からのゴボ斜光（斜めに差し込む柔らかな光条）
   */
  private drawGoboRays(g: CanvasRenderingContext2D): void {
    g.save();
    g.globalCompositeOperation = 'screen';
    const drawRay = (x0: number, y0: number, width: number, alpha: number) => {
      const grad = g.createLinearGradient(x0, y0, x0 + 280, y0 + 480);
      grad.addColorStop(0, `rgba(185, 232, 255, ${alpha})`);
      grad.addColorStop(0.55, `rgba(145, 210, 250, ${alpha * 0.42})`);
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
    drawRay(-40, 40, 110, 0.095);
    drawRay(155, -20, 138, 0.075);
    drawRay(300, 120, 92, 0.055);
    g.restore();
  }

  /**
   * 雲の通過による微弱な外光ゆらぎ用の事前キャッシュ
   */
  private buildCloudLightOverlay(): HTMLCanvasElement {
    const off = document.createElement('canvas');
    off.width = WORLD_WIDTH;
    off.height = WORLD_HEIGHT;
    const g = off.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, WORLD_WIDTH * 0.85, WORLD_HEIGHT * 0.9);
    grad.addColorStop(0, 'rgba(185, 232, 255, 0.14)');
    grad.addColorStop(0.45, 'rgba(165, 220, 255, 0.07)');
    grad.addColorStop(1, 'rgba(140, 200, 245, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    return off;
  }

  /**
   * 時間でごく弱く明滅する外光を合成する（視認性を損なわない範囲）
   */
  drawAmbientLightShift(ctx: CanvasRenderingContext2D, elapsed: number): void {
    // 2つの緩やかな周期を重ねて自然な雲の通過感を出す（alpha: 0.0〜0.28 * 0.14 ≈ 最大 4% 程度）
    const wave =
      0.5 + 0.35 * Math.sin(elapsed * 0.42) + 0.15 * Math.sin(elapsed * 0.91 + 1.3);
    const alpha = Math.max(0, Math.min(0.32, wave * 0.3));
    if (alpha < 0.01) return;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = alpha;
    ctx.drawImage(this.cloudLightCanvas, 0, 0);
    ctx.restore();
  }
}
