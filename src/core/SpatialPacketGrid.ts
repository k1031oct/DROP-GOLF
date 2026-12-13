import { ZoneSpec } from '../model/GameTypes';
import { PRNG } from './PRNG';

/**
 * 空間パケットグリッド（TypedArray ベース）
 * 窓ガラス表面の物理状態（湿潤度・ホコリ・撥水ワックス・結露）を
 * メモリ効率よく保持・更新する純粋 TypeScript モジュール。
 */
export class SpatialPacketGrid {
  public readonly worldWidth: number;
  public readonly worldHeight: number;
  public readonly cellSize: number;
  public readonly cols: number;
  public readonly rows: number;

  /** 親水レール（湿潤度: 0.0〜1.0） */
  public readonly wetness: Float32Array;
  /** ホコリ・チョーク粉（水分吸収バンカー: 0.0〜1.0） */
  public readonly dust: Float32Array;
  /** 撥水ワックス（超低摩擦・反発グリーン: 0.0〜1.0） */
  public readonly wax: Float32Array;
  /** 結露蓄積（ターン経過で成長し野良水滴を発生: 0.0〜1.0） */
  public readonly condensation: Float32Array;

  constructor(worldWidth: number, worldHeight: number, cellSize = 10) {
    this.worldWidth = worldWidth;
    this.worldHeight = worldHeight;
    this.cellSize = cellSize;
    this.cols = Math.ceil(worldWidth / cellSize);
    this.rows = Math.ceil(worldHeight / cellSize);

    const total = this.cols * this.rows;
    this.wetness = new Float32Array(total);
    this.dust = new Float32Array(total);
    this.wax = new Float32Array(total);
    this.condensation = new Float32Array(total);
  }

  /**
   * 全パケットをリセットする
   */
  clear(): void {
    this.wetness.fill(0);
    this.dust.fill(0);
    this.wax.fill(0);
    this.condensation.fill(0);
  }

  /**
   * ステージ定義の環境ギミック領域をグリッドへ焼き込む
   */
  applyZones(zones: ZoneSpec[]): void {
    for (const z of zones) {
      const target =
        z.type === 'dust' ? this.dust : z.type === 'wax' ? this.wax : this.wetness;

      for (let r = 0; r < this.rows; r++) {
        const cy = (r + 0.5) * this.cellSize;
        for (let c = 0; c < this.cols; c++) {
          const cx = (c + 0.5) * this.cellSize;
          const weight = this.computeZoneWeight(z, cx, cy);
          if (weight > 0) {
            const idx = r * this.cols + c;
            const val = Math.min(1, target[idx] + weight * z.strength);
            target[idx] = val;
          }
        }
      }
    }
  }

  private computeZoneWeight(z: ZoneSpec, px: number, py: number): number {
    if (z.shape === 'circle') {
      const dx = px - z.x;
      const dy = py - z.y;
      const dist = Math.hypot(dx, dy);
      if (dist >= z.w) return 0;
      const edge = 1 - dist / z.w;
      return Math.min(1, edge * 2.2);
    }
    if (z.shape === 'rect') {
      const halfW = z.w * 0.5;
      const halfH = z.h * 0.5;
      const dx = Math.abs(px - z.x) - halfW;
      const dy = Math.abs(py - z.y) - halfH;
      if (dx > 0 || dy > 0) return 0;
      const inner = Math.min(-dx, -dy);
      return Math.min(1, inner / 14 + 0.35);
    }
    // capsule: (x, y) -> (w, h) への線分からの距離
    const rad = z.radius ?? 24;
    const vx = z.w - z.x;
    const vy = z.h - z.y;
    const lenSq = vx * vx + vy * vy;
    let t = 0;
    if (lenSq > 0.0001) {
      t = Math.max(0, Math.min(1, ((px - z.x) * vx + (py - z.y) * vy) / lenSq));
    }
    const projX = z.x + vx * t;
    const projY = z.y + vy * t;
    const dist = Math.hypot(px - projX, py - projY);
    if (dist >= rad) return 0;
    return Math.min(1, (1 - dist / rad) * 2.0);
  }

  /**
   * ワールド座標からセルインデックスを取得
   */
  indexAt(x: number, y: number): number {
    const c = Math.max(0, Math.min(this.cols - 1, Math.floor(x / this.cellSize)));
    const r = Math.max(0, Math.min(this.rows - 1, Math.floor(y / this.cellSize)));
    return r * this.cols + c;
  }

  /**
   * 座標の環境パケット値をサンプリングする
   */
  sample(x: number, y: number): { wetness: number; dust: number; wax: number } {
    const idx = this.indexAt(x, y);
    return {
      wetness: this.wetness[idx],
      dust: this.dust[idx],
      wax: this.wax[idx],
    };
  }

  /**
   * 親水レールの勾配ベクトルを算出（水滴を湿った軌跡へ緩やかにガイドする）
   */
  sampleWetnessGradient(x: number, y: number): { gx: number; gy: number } {
    const c = Math.max(1, Math.min(this.cols - 2, Math.floor(x / this.cellSize)));
    const r = Math.max(1, Math.min(this.rows - 2, Math.floor(y / this.cellSize)));
    const left = this.wetness[r * this.cols + (c - 1)];
    const right = this.wetness[r * this.cols + (c + 1)];
    const up = this.wetness[(r - 1) * this.cols + c];
    const down = this.wetness[(r + 1) * this.cols + c];
    return {
      gx: (right - left) * 0.5,
      gy: (down - up) * 0.5,
    };
  }

  /**
   * 水滴通過による親水レール（湿潤度）の堆積
   */
  depositWetness(x: number, y: number, radius: number, amount: number): void {
    const minC = Math.max(0, Math.floor((x - radius) / this.cellSize));
    const maxC = Math.min(this.cols - 1, Math.floor((x + radius) / this.cellSize));
    const minR = Math.max(0, Math.floor((y - radius) / this.cellSize));
    const maxR = Math.min(this.rows - 1, Math.floor((y + radius) / this.cellSize));
    const rSq = radius * radius;

    for (let r = minR; r <= maxR; r++) {
      const cy = (r + 0.5) * this.cellSize;
      const dy = cy - y;
      for (let c = minC; c <= maxC; c++) {
        const cx = (c + 0.5) * this.cellSize;
        const dx = cx - x;
        const distSq = dx * dx + dy * dy;
        if (distSq <= rSq) {
          const idx = r * this.cols + c;
          // 撥水ワックス上には親水レールが残りにくい
          const waxBlock = 1 - this.wax[idx] * 0.85;
          const falloff = 1 - Math.sqrt(distSq) / (radius + 0.001);
          const add = amount * falloff * waxBlock;
          if (add > 0) {
            this.wetness[idx] = Math.min(1, this.wetness[idx] + add);
          }
        }
      }
    }
  }

  /**
   * ホコリによる水分吸収時に、接触セルのホコリを少し消費する
   */
  consumeDust(x: number, y: number, radius: number, amount: number): number {
    const minC = Math.max(0, Math.floor((x - radius) / this.cellSize));
    const maxC = Math.min(this.cols - 1, Math.floor((x + radius) / this.cellSize));
    const minR = Math.max(0, Math.floor((y - radius) / this.cellSize));
    const maxR = Math.min(this.rows - 1, Math.floor((y + radius) / this.cellSize));
    let totalAbsorbed = 0;

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const idx = r * this.cols + c;
        if (this.dust[idx] > 0.05) {
          const take = Math.min(this.dust[idx], amount);
          this.dust[idx] -= take * 0.35;
          totalAbsorbed += take;
        }
      }
    }
    return totalAbsorbed;
  }

  /**
   * ターン経過による結露成長処理
   * 結露パケットがランダムに微増し、閾値を超えた座標を新規野良水滴の候補として返す。
   */
  growCondensation(prng: PRNG, maxSpawns = 3): Array<{ x: number; y: number; mass: number }> {
    const spawns: Array<{ x: number; y: number; mass: number }> = [];
    // 上下の余白（サッシ・排水溝付近）を除いて結露を成長させる
    const minR = Math.floor(80 / this.cellSize);
    const maxR = Math.floor((this.worldHeight - 110) / this.cellSize);
    const minC = Math.floor(40 / this.cellSize);
    const maxC = Math.floor((this.worldWidth - 40) / this.cellSize);

    // ランダムなスポットを結露成長
    for (let i = 0; i < 45; i++) {
      const c = prng.int(minC, maxC);
      const r = prng.int(minR, maxR);
      const idx = r * this.cols + c;
      if (this.dust[idx] > 0.25 || this.wax[idx] > 0.3) continue;
      this.condensation[idx] = Math.min(1, this.condensation[idx] + prng.range(0.18, 0.45));
      if (this.condensation[idx] >= 0.85 && spawns.length < maxSpawns) {
        this.condensation[idx] = 0.2;
        spawns.push({
          x: (c + 0.5) * this.cellSize + prng.range(-3, 3),
          y: (r + 0.5) * this.cellSize + prng.range(-3, 3),
          mass: prng.range(0.28, 0.48),
        });
      }
    }
    return spawns;
  }

  /**
   * 湿潤度の自然蒸発（非常に緩やか）
   */
  evaporateWetness(dt: number): void {
    const decay = dt * 0.004;
    for (let i = 0; i < this.wetness.length; i++) {
      if (this.wetness[i] > 0) {
        this.wetness[i] = Math.max(0, this.wetness[i] - decay);
      }
    }
  }
}
