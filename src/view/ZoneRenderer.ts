import { WORLD_HEIGHT, WORLD_WIDTH } from '../core/PhysicsWorld';
import { SpatialPacketGrid } from '../core/SpatialPacketGrid';

/**
 * 座標ベースの決定論的ハッシュ (0..1)
 */
function hash2d(x: number, y: number, salt: number): number {
  let n = (x * 374761393 + y * 668265263 + salt * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/**
 * 空間パケットグリッド（撥水ワックス・ホコリ・親水レール）の質感レンダラー
 * - ワックス: 薄膜干渉風の虹色グラデーション（静的キャッシュ）
 * - ホコリ: 粒状スペックル＋乾いた縁（変化検知時のみキャッシュ再構築）
 * - 親水レール: 隣接セル連結による連続ストリーク描画（毎フレーム・新規グラデーションなし）
 */
export class ZoneRenderer {
  private readonly waxCache: HTMLCanvasElement;
  private readonly dustCache: HTMLCanvasElement;
  private readonly maskCanvas: HTMLCanvasElement;

  private lastWaxHash = -1;
  private lastDustHash = -1;

  constructor() {
    this.waxCache = document.createElement('canvas');
    this.waxCache.width = WORLD_WIDTH;
    this.waxCache.height = WORLD_HEIGHT;

    this.dustCache = document.createElement('canvas');
    this.dustCache.width = WORLD_WIDTH;
    this.dustCache.height = WORLD_HEIGHT;

    this.maskCanvas = document.createElement('canvas');
  }

  /**
   * 全ゾーン（ワックス → ホコリ → 親水レール）を描画する
   */
  render(ctx: CanvasRenderingContext2D, grid: SpatialPacketGrid): void {
    // 1. 撥水ワックス（変化時のみキャッシュ更新）
    const waxHash = this.computeArrayHash(grid.wax);
    if (waxHash !== this.lastWaxHash) {
      this.lastWaxHash = waxHash;
      this.rebuildWaxCache(grid, waxHash > 0);
    }
    if (waxHash > 0) {
      ctx.drawImage(this.waxCache, 0, 0);
    }

    // 2. ホコリ・チョーク粉（消費による変化時のみキャッシュ更新）
    const dustHash = this.computeArrayHash(grid.dust);
    if (dustHash !== this.lastDustHash) {
      this.lastDustHash = dustHash;
      this.rebuildDustCache(grid, dustHash > 0);
    }
    if (dustHash > 0) {
      ctx.drawImage(this.dustCache, 0, 0);
    }

    // 3. 親水レール（動的・連続ストリーク描画）
    this.drawWetnessStreaks(ctx, grid);
  }

  /**
   * Float32Array の高速チェックサム（変化検知用）
   */
  private computeArrayHash(arr: Float32Array): number {
    let sum = 0;
    let weighted = 0;
    for (let i = 0; i < arr.length; i++) {
      const v = arr[i];
      if (v > 0.04) {
        sum += v;
        weighted += v * ((i % 31) + 1);
      }
    }
    return sum === 0 ? 0 : Math.round(sum * 1000) * 1000003 + Math.round(weighted * 100);
  }

  /**
   * 空間グリッドをバイリニア拡大用の連続マスクキャンバスへ描画する
   */
  private renderSmoothMask(
    grid: SpatialPacketGrid,
    values: Float32Array,
    alphaScale: number,
  ): void {
    if (this.maskCanvas.width !== grid.cols || this.maskCanvas.height !== grid.rows) {
      this.maskCanvas.width = grid.cols;
      this.maskCanvas.height = grid.rows;
    }
    const mg = this.maskCanvas.getContext('2d')!;
    const img = mg.createImageData(grid.cols, grid.rows);
    const data = img.data;

    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (v <= 0.05) continue;
      // ソフトな立ち上がりで格子エッジを滑らかにする
      const shaped = Math.min(1, Math.pow((v - 0.05) / 0.95, 0.85));
      const p = i * 4;
      data[p] = 255;
      data[p + 1] = 255;
      data[p + 2] = 255;
      data[p + 3] = Math.round(shaped * alphaScale * 255);
    }
    mg.putImageData(img, 0, 0);
  }

  /**
   * 撥水ワックスの薄膜干渉風虹色キャッシュを再構築する
   */
  private rebuildWaxCache(grid: SpatialPacketGrid, hasData: boolean): void {
    const g = this.waxCache.getContext('2d')!;
    g.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    if (!hasData) return;

    // 1. 滑らかな連続領域マスクを描画（バイリニア補間で点描格子を解消）
    this.renderSmoothMask(grid, grid.wax, 1.0);
    g.save();
    g.imageSmoothingEnabled = true;
    g.drawImage(this.maskCanvas, 0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // 2. 位置によって色相がずれる薄膜干渉風の虹色グラデーションをクリップ合成
    // （1つのワックス領域内でもシアン→アクア→ラベンダー→ローズ→ミントの干渉帯が見える周期）
    g.globalCompositeOperation = 'source-in';
    const iridGrad = g.createLinearGradient(0, 0, WORLD_WIDTH, WORLD_HEIGHT * 0.9);
    iridGrad.addColorStop(0.0, 'rgba(72, 248, 224, 0.42)');
    iridGrad.addColorStop(0.12, 'rgba(98, 215, 255, 0.38)');
    iridGrad.addColorStop(0.24, 'rgba(182, 152, 255, 0.36)');
    iridGrad.addColorStop(0.35, 'rgba(248, 162, 224, 0.34)');
    iridGrad.addColorStop(0.47, 'rgba(85, 250, 220, 0.44)');
    iridGrad.addColorStop(0.6, 'rgba(105, 222, 255, 0.38)');
    iridGrad.addColorStop(0.73, 'rgba(190, 160, 255, 0.36)');
    iridGrad.addColorStop(0.86, 'rgba(246, 170, 228, 0.34)');
    iridGrad.addColorStop(1.0, 'rgba(82, 248, 224, 0.42)');
    g.fillStyle = iridGrad;
    g.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // 3. 交差する第2の干渉縞（斜めの光沢バンドでガラス上の撥水被膜らしさを強調）
    g.globalCompositeOperation = 'source-atop';
    const crossGrad = g.createLinearGradient(WORLD_WIDTH, 0, 0, WORLD_HEIGHT * 0.75);
    crossGrad.addColorStop(0.0, 'rgba(150, 255, 242, 0.22)');
    crossGrad.addColorStop(0.22, 'rgba(255, 255, 255, 0.04)');
    crossGrad.addColorStop(0.45, 'rgba(220, 175, 255, 0.22)');
    crossGrad.addColorStop(0.68, 'rgba(110, 252, 234, 0.2)');
    crossGrad.addColorStop(0.88, 'rgba(255, 210, 244, 0.16)');
    crossGrad.addColorStop(1.0, 'rgba(140, 248, 238, 0.2)');
    g.fillStyle = crossGrad;
    g.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    g.restore();

    // 4. 撥水被膜の繊細な光沢エッジ（太い白枠にならないよう控えめに色付けして重ねる）
    const edgeMask = new Float32Array(grid.wax.length);
    for (let i = 0; i < grid.wax.length; i++) {
      const v = grid.wax[i];
      if (v > 0.14 && v < 0.72) {
        const distFromMid = Math.abs(v - 0.42) / 0.3;
        const t = Math.max(0, 1 - distFromMid);
        edgeMask[i] = t * t;
      }
    }
    this.renderSmoothMask(grid, edgeMask, 0.22);
    g.save();
    g.globalCompositeOperation = 'source-atop';
    g.imageSmoothingEnabled = true;
    g.drawImage(this.maskCanvas, 0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    g.restore();
  }

  /**
   * ホコリ・チョーク粉の粒状スペックル＋乾いた縁キャッシュを再構築する
   */
  private rebuildDustCache(grid: SpatialPacketGrid, hasData: boolean): void {
    const g = this.dustCache.getContext('2d')!;
    g.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    if (!hasData) return;

    // 1. 下地: ごく薄いマットな乾きベース（境界の視認性と乾いた質感を担保）
    this.renderSmoothMask(grid, grid.dust, 0.22);
    g.save();
    g.imageSmoothingEnabled = true;
    g.drawImage(this.maskCanvas, 0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#cfc0a4';
    g.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    g.restore();

    // 2. 粒状スペックル（粒の大小・密度で strength を表現）＋乾いた縁
    const cs = grid.cellSize;
    const palette = [
      '232, 218, 192', // 明るいチョーク粉
      '212, 194, 162', // 標準ホコリ
      '188, 168, 136', // 乾いた陰影粉
    ];

    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        const idx = r * grid.cols + c;
        const dust = grid.dust[idx];
        if (dust <= 0.06) continue;

        const baseX = c * cs;
        const baseY = r * cs;

        // 縁判定（隣接に非ホコリセルがある場合は乾いた細粉を多めに散らす）
        const isEdge =
          c > 0 &&
          c < grid.cols - 1 &&
          r > 0 &&
          r < grid.rows - 1 &&
          (grid.dust[idx - 1] < 0.08 ||
            grid.dust[idx + 1] < 0.08 ||
            grid.dust[idx - grid.cols] < 0.08 ||
            grid.dust[idx + grid.cols] < 0.08);

        // strength に応じて粒の密度と大きさを決定
        const speckCount = Math.max(2, Math.round(2 + dust * 8));
        for (let k = 0; k < speckCount; k++) {
          const jx = (hash2d(c, r, k * 3 + 1) - 0.15) * cs * 1.25;
          const jy = (hash2d(c, r, k * 3 + 2) - 0.15) * cs * 1.25;
          const sizeRand = hash2d(c, r, k * 3 + 3);
          const colorIdx = Math.floor(hash2d(c, r, k * 5 + 7) * palette.length);

          const radius = isEdge
            ? 0.65 + sizeRand * 1.35
            : 0.75 + sizeRand * (1.2 + dust * 1.35);
          const alpha = isEdge
            ? (0.28 + sizeRand * 0.28) * Math.min(1, dust * 1.4)
            : (0.22 + sizeRand * 0.34) * dust;

          g.fillStyle = `rgba(${palette[colorIdx]}, ${alpha.toFixed(3)})`;
          g.beginPath();
          g.arc(baseX + jx, baseY + jy, radius, 0, Math.PI * 2);
          g.fill();
        }

        // 乾いた縁の微細な輪郭粉じん
        if (isEdge) {
          const ex = baseX + hash2d(c, r, 91) * cs;
          const ey = baseY + hash2d(c, r, 92) * cs;
          g.fillStyle = `rgba(238, 226, 204, ${(0.24 * dust).toFixed(3)})`;
          g.beginPath();
          g.arc(ex, ey, 1.8 + dust * 1.1, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  }

  /**
   * 親水レール: 隣接湿潤セルを連結した連続ストリーク描画（新規グラデーション不使用）
   */
  private drawWetnessStreaks(ctx: CanvasRenderingContext2D, grid: SpatialPacketGrid): void {
    const wet = grid.wetness;
    const cols = grid.cols;
    const rows = grid.rows;
    const cs = grid.cellSize;
    const half = cs * 0.5;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 3層の連続ストリーク（外側の水膜 → 本体の光る道 → 中心ハイライト筋）
    this.strokeWetLayer(ctx, wet, cols, rows, cs, half, 0.08, cs * 1.15, 'rgba(130, 218, 252, 0.16)');
    this.strokeWetLayer(ctx, wet, cols, rows, cs, half, 0.24, cs * 0.72, 'rgba(175, 238, 255, 0.26)');
    this.strokeWetLayer(ctx, wet, cols, rows, cs, half, 0.44, cs * 0.28, 'rgba(240, 252, 255, 0.34)');

    ctx.restore();
  }

  /**
   * 指定閾値以上の湿潤セル同士を連結して1パスで一括描画する
   */
  private strokeWetLayer(
    ctx: CanvasRenderingContext2D,
    wet: Float32Array,
    cols: number,
    rows: number,
    cs: number,
    half: number,
    threshold: number,
    lineWidth: number,
    strokeStyle: string,
  ): void {
    let hasSegment = false;
    ctx.beginPath();

    for (let r = 0; r < rows; r++) {
      const cy = r * cs + half;
      const rowOffset = r * cols;
      for (let c = 0; c < cols; c++) {
        const idx = rowOffset + c;
        if (wet[idx] < threshold) continue;

        const cx = c * cs + half;
        let connected = false;

        // 右・下・右下・左下の隣接セルと連結
        if (c + 1 < cols && wet[idx + 1] >= threshold) {
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + cs, cy);
          connected = true;
        }
        if (r + 1 < rows) {
          const nextRow = idx + cols;
          if (wet[nextRow] >= threshold) {
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx, cy + cs);
            connected = true;
          }
          if (c + 1 < cols && wet[nextRow + 1] >= threshold) {
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + cs, cy + cs);
            connected = true;
          }
          if (c > 0 && wet[nextRow - 1] >= threshold) {
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx - cs, cy + cs);
            connected = true;
          }
        }

        // 孤立セルもわずかな短い線（round cap で丸点）として描く
        if (!connected) {
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + 0.1, cy + 0.1);
        }
        hasSegment = true;
      }
    }

    if (hasSegment) {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }
}
