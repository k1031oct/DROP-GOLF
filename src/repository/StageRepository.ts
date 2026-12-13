import { WORLD_HEIGHT, WORLD_WIDTH } from '../core/PhysicsWorld';
import { PRNG } from '../core/PRNG';
import { StageDefinition, ZoneSpec } from '../model/GameTypes';

const BEST_SCORE_STORAGE_KEY = 'drop_golf_best_scores_v1';

/**
 * ステージ定義・エンドレスシード生成・ハイスコア永続化を担当する Repository
 */
export class StageRepository {
  private readonly stages: StageDefinition[];

  constructor() {
    this.stages = this.buildTestStages();
  }

  /**
   * テストステージ総数
   */
  getTotalStages(): number {
    return this.stages.length;
  }

  /**
   * 指定インデックスのステージを取得する
   */
  getStage(index: number): StageDefinition {
    const safeIdx = ((index % this.stages.length) + this.stages.length) % this.stages.length;
    const base = this.stages[safeIdx];
    return {
      ...base,
      playerStart: { ...base.playerStart },
      cup: { ...base.cup },
      wildDroplets: base.wildDroplets.map((d) => ({ ...d })),
      zones: base.zones.map((z) => ({ ...z })),
    };
  }

  /**
   * タイトル画面の背景で自由に試し弾きできる「試打エリア」ステージ
   */
  getTitleSandboxStage(): StageDefinition {
    return {
      id: 0,
      name: 'TRYOUT GLASS',
      subtitle: '画面の水滴をドラッグして試し弾き',
      seed: 20260401,
      par: 99,
      maxStrokes: 99,
      tiltSin: 0.9,
      playerStart: { x: WORLD_WIDTH * 0.5, y: 270 },
      playerInitialMass: 1.05,
      cup: { x: WORLD_WIDTH * 0.5, y: WORLD_HEIGHT - 44, width: 120, height: 34 },
      wildDroplets: [
        { x: 165, y: 360, mass: 0.65 },
        { x: 285, y: 350, mass: 0.72 },
        { x: 225, y: 440, mass: 0.85 },
        { x: 140, y: 520, mass: 0.6 },
        { x: 315, y: 510, mass: 0.65 },
        { x: 215, y: 600, mass: 0.75 },
      ],
      zones: [
        { type: 'wax', shape: 'circle', x: 345, y: 420, w: 48, h: 48, strength: 0.85 },
      ],
    };
  }

  /**
   * Mulberry32 PRNG による決定論的エンドレスホール生成
   */
  generateEndlessStage(seed: number): StageDefinition {
    const prng = new PRNG(seed);
    const cupX = prng.range(110, WORLD_WIDTH - 110);
    const playerX = prng.range(100, WORLD_WIDTH - 100);
    const playerY = prng.range(105, 165);

    const zones: ZoneSpec[] = [];

    // ホコリバンカーを 1〜2 箇所配置
    const dustCount = prng.int(1, 2);
    for (let i = 0; i < dustCount; i++) {
      zones.push({
        type: 'dust',
        shape: 'circle',
        x: prng.range(95, WORLD_WIDTH - 95),
        y: prng.range(290, 590),
        w: prng.range(42, 62),
        h: 0,
        strength: prng.range(0.7, 0.95),
      });
    }

    // 撥水ワックスを 1〜2 箇所配置
    const waxCount = prng.int(1, 2);
    for (let i = 0; i < waxCount; i++) {
      zones.push({
        type: 'wax',
        shape: 'circle',
        x: prng.range(85, WORLD_WIDTH - 85),
        y: prng.range(240, 560),
        w: prng.range(44, 68),
        h: 0,
        strength: prng.range(0.75, 1.0),
      });
    }

    // 野良水滴を 8〜13 個配置（ホコリ直上は避ける）
    const wildDroplets: Array<{ x: number; y: number; mass: number }> = [];
    const targetDrops = prng.int(8, 13);
    for (let attempt = 0; attempt < 90 && wildDroplets.length < targetDrops; attempt++) {
      const x = prng.range(60, WORLD_WIDTH - 60);
      const y = prng.range(200, 665);
      const inDust = zones.some(
        (z) => z.type === 'dust' && Math.hypot(x - z.x, y - z.y) < z.w + 18,
      );
      if (inDust) continue;
      const tooClose = wildDroplets.some((d) => Math.hypot(x - d.x, y - d.y) < 42);
      if (tooClose) continue;
      wildDroplets.push({
        x,
        y,
        mass: prng.range(0.42, 0.92),
      });
    }

    return {
      id: 1000 + (seed % 10000),
      name: `SEED #${seed}`,
      subtitle: 'エンドレス・ランダム窓ガラス',
      seed,
      par: 3,
      maxStrokes: 6,
      tiltSin: prng.range(0.88, 0.96),
      playerStart: { x: playerX, y: playerY },
      playerInitialMass: 1.0,
      cup: { x: cupX, y: WORLD_HEIGHT - 44, width: 104, height: 34 },
      wildDroplets,
      zones,
    };
  }

  /**
   * 検証用テストステージ 5 ホール定義
   */
  private buildTestStages(): StageDefinition[] {
    return [
      // Hole 1: 基礎合体＆臨界質量突破
      {
        id: 1,
        name: 'HOLE 1 · 雨粒の目覚め',
        subtitle: '水滴を集めて臨界質量を突破せよ',
        seed: 101,
        par: 2,
        maxStrokes: 5,
        tiltSin: 0.92,
        playerStart: { x: 225, y: 140 },
        playerInitialMass: 1.05,
        cup: { x: 225, y: WORLD_HEIGHT - 44, width: 122, height: 34 },
        wildDroplets: [
          { x: 225, y: 245, mass: 0.72 },
          { x: 205, y: 340, mass: 0.78 },
          { x: 248, y: 420, mass: 0.75 },
          { x: 225, y: 515, mass: 0.68 },
          { x: 225, y: 615, mass: 0.75 },
          { x: 145, y: 310, mass: 0.55 },
          { x: 310, y: 310, mass: 0.55 },
        ],
        zones: [],
      },

      // Hole 2: 親水レール（軌跡記憶）の戦術活用
      {
        id: 2,
        name: 'HOLE 2 · 親水レール',
        subtitle: '濡れた軌跡に乗ってカップへカーブ滑走',
        seed: 202,
        par: 2,
        maxStrokes: 5,
        tiltSin: 0.9,
        playerStart: { x: 115, y: 135 },
        playerInitialMass: 1.0,
        cup: { x: 325, y: WORLD_HEIGHT - 44, width: 112, height: 34 },
        wildDroplets: [
          { x: 155, y: 240, mass: 0.68 },
          { x: 215, y: 330, mass: 0.72 },
          { x: 280, y: 430, mass: 0.8 },
          { x: 320, y: 535, mass: 0.7 },
          { x: 325, y: 635, mass: 0.65 },
          { x: 120, y: 455, mass: 0.62 },
        ],
        zones: [
          // 既存のうっすらとした親水レール（カーブガイド）
          { type: 'wet', shape: 'capsule', x: 165, y: 260, w: 325, h: 660, radius: 26, strength: 0.55 },
        ],
      },

      // Hole 3: ホコリ・チョーク粉バンカーの回避
      {
        id: 3,
        name: 'HOLE 3 · ホコリの谷',
        subtitle: 'ホコリに水分を奪われないルートを選べ',
        seed: 303,
        par: 3,
        maxStrokes: 6,
        tiltSin: 0.92,
        playerStart: { x: 225, y: 125 },
        playerInitialMass: 1.0,
        cup: { x: 225, y: WORLD_HEIGHT - 44, width: 108, height: 34 },
        wildDroplets: [
          { x: 115, y: 225, mass: 0.72 },
          { x: 95, y: 345, mass: 0.76 },
          { x: 115, y: 470, mass: 0.78 },
          { x: 165, y: 585, mass: 0.72 },
          { x: 335, y: 235, mass: 0.72 },
          { x: 355, y: 365, mass: 0.8 },
          { x: 330, y: 495, mass: 0.74 },
          { x: 285, y: 595, mass: 0.68 },
        ],
        zones: [
          { type: 'dust', shape: 'circle', x: 225, y: 340, w: 72, h: 72, strength: 0.95 },
          { type: 'dust', shape: 'circle', x: 225, y: 485, w: 58, h: 58, strength: 0.9 },
        ],
      },

      // Hole 4: 撥水ワックスによる超加速ピンボール
      {
        id: 4,
        name: 'HOLE 4 · 撥水ピンボール',
        subtitle: 'ワックスの反発と加速でロングパットを決めろ',
        seed: 404,
        par: 2,
        maxStrokes: 5,
        tiltSin: 0.94,
        playerStart: { x: 345, y: 130 },
        playerInitialMass: 1.05,
        cup: { x: 125, y: WORLD_HEIGHT - 44, width: 106, height: 34 },
        wildDroplets: [
          { x: 270, y: 225, mass: 0.75 },
          { x: 175, y: 300, mass: 0.72 },
          { x: 105, y: 385, mass: 0.8 },
          { x: 185, y: 470, mass: 0.76 },
          { x: 130, y: 575, mass: 0.74 },
          { x: 295, y: 415, mass: 0.65 },
          { x: 245, y: 605, mass: 0.62 },
        ],
        zones: [
          { type: 'wax', shape: 'circle', x: 115, y: 355, w: 66, h: 66, strength: 0.95 },
          { type: 'wax', shape: 'circle', x: 320, y: 470, w: 58, h: 58, strength: 0.9 },
          { type: 'dust', shape: 'circle', x: 275, y: 635, w: 50, h: 50, strength: 0.85 },
        ],
      },

      // Hole 5: 複合チャレンジ（夕立のグランドフィナーレ）
      {
        id: 5,
        name: 'HOLE 5 · 夕立の連鎖',
        subtitle: '全ギミックを越えて大連鎖カップイン',
        seed: 505,
        par: 3,
        maxStrokes: 6,
        tiltSin: 0.95,
        playerStart: { x: 100, y: 120 },
        playerInitialMass: 0.98,
        cup: { x: 335, y: WORLD_HEIGHT - 44, width: 100, height: 34 },
        wildDroplets: [
          { x: 170, y: 205, mass: 0.68 },
          { x: 265, y: 250, mass: 0.72 },
          { x: 345, y: 315, mass: 0.78 },
          { x: 275, y: 395, mass: 0.74 },
          { x: 165, y: 455, mass: 0.82 },
          { x: 225, y: 545, mass: 0.76 },
          { x: 325, y: 575, mass: 0.78 },
          { x: 335, y: 660, mass: 0.72 },
          { x: 95, y: 340, mass: 0.65 },
        ],
        zones: [
          { type: 'wax', shape: 'circle', x: 345, y: 305, w: 60, h: 60, strength: 0.92 },
          { type: 'dust', shape: 'circle', x: 120, y: 280, w: 54, h: 54, strength: 0.9 },
          { type: 'dust', shape: 'circle', x: 230, y: 455, w: 52, h: 52, strength: 0.92 },
          { type: 'wet', shape: 'capsule', x: 165, y: 475, w: 335, h: 680, radius: 24, strength: 0.5 },
        ],
      },
    ];
  }

  /**
   * ベストスコアを取得する
   */
  getBestScore(key: string): number {
    try {
      const raw = localStorage.getItem(BEST_SCORE_STORAGE_KEY);
      if (!raw) return 0;
      const map = JSON.parse(raw) as Record<string, number>;
      return map[key] ?? 0;
    } catch {
      return 0;
    }
  }

  /**
   * ベストスコアを更新保存する
   */
  saveBestScore(key: string, score: number): number {
    try {
      const raw = localStorage.getItem(BEST_SCORE_STORAGE_KEY);
      const map: Record<string, number> = raw ? (JSON.parse(raw) as Record<string, number>) : {};
      const prev = map[key] ?? 0;
      const next = Math.max(prev, score);
      map[key] = next;
      localStorage.setItem(BEST_SCORE_STORAGE_KEY, JSON.stringify(map));
      return next;
    } catch {
      return score;
    }
  }
}
