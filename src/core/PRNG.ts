/**
 * Mulberry32 決定論的疑似乱数生成器（PRNG）
 * 同一シードから完全に同一のステージ配置・結露成長・物理再現を行う。
 */
export class PRNG {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /**
   * [0, 1) の一様乱数を返す
   */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * [min, max) の実数乱数を返す
   */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /**
   * [min, max] の整数乱数を返す
   */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }
}
