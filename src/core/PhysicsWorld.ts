import { CupSpec, Droplet, PhysicsEvent, StageDefinition } from '../model/GameTypes';
import { PRNG } from './PRNG';
import { SpatialPacketGrid } from './SpatialPacketGrid';

/** 仮想ワールド幅・高さ（9:16 窓ガラス比率） */
export const WORLD_WIDTH = 450;
export const WORLD_HEIGHT = 800;

/** 窓サッシの内側マージン */
export const SASH_MARGIN_X = 24;
export const SASH_MARGIN_TOP = 24;
export const SASH_MARGIN_BOTTOM = 24;

/** 物理定数 */
const GRAVITY_ACCEL = 620; // g (px/s^2)
const BASE_SURFACE_TENSION = 1350; // T_surface 基準値（m ≈ 2.25 付近で通常ガラス上でも臨界突破）
const MIN_ALIVE_MASS = 0.22; // これ以下になるとホコリに吸われて消滅
const STOP_SPEED_THRESHOLD = 9.0; // 静止判定速度 (px/s)
const SLIDE_MASS_LOSS_PER_WET = 0.48; // 滑落時の湿潤堆積に対する質量消費係数

/**
 * 質量から水滴の描画・当たり判定半径を算出する
 */
export function massToRadius(mass: number): number {
  return 6.5 + Math.pow(Math.max(0.1, mass), 0.44) * 10.2;
}

/**
 * 質量を体積 (mL) 表示値へ変換する
 */
export function massToVolumeMl(mass: number): number {
  return Math.max(0, mass * 0.12);
}

/**
 * DROP GOLF 物理演算ワールド（純粋 TypeScript・DOM 非依存）
 * 静止/滑落条件・水滴合体・親水レール・環境ギミック・排水溝カップインを統合シミュレーションする。
 */
export class PhysicsWorld {
  public readonly grid: SpatialPacketGrid;
  public droplets: Droplet[] = [];
  public cup: CupSpec = { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT - 44, width: 108, height: 34 };
  public tiltSin = 0.92;

  public cupInTriggered = false;
  public playerEvaporated = false;
  public currentCombo = 0;
  public maxCombo = 0;
  public totalMergedCount = 0;

  private nextDropletId = 1;
  private prng: PRNG = new PRNG(1);

  constructor() {
    this.grid = new SpatialPacketGrid(WORLD_WIDTH, WORLD_HEIGHT, 10);
  }

  /**
   * ステージ定義からワールドを初期化する
   */
  loadStage(stage: StageDefinition): void {
    this.prng = new PRNG(stage.seed);
    this.grid.clear();
    this.grid.applyZones(stage.zones);

    this.droplets = [];
    this.nextDropletId = 1;
    this.cup = { ...stage.cup };
    this.tiltSin = stage.tiltSin;
    this.cupInTriggered = false;
    this.playerEvaporated = false;
    this.currentCombo = 0;
    this.maxCombo = 0;
    this.totalMergedCount = 0;

    // 自機水滴の生成
    this.spawnDroplet(
      stage.playerStart.x,
      stage.playerStart.y,
      stage.playerInitialMass,
      true,
    );

    // 野良水滴の生成
    for (const w of stage.wildDroplets) {
      this.spawnDroplet(w.x, w.y, w.mass, false);
    }

    // 初期の臨界質量比を計算しておく
    this.updateCriticalRatios();
  }

  /**
   * 水滴を1つ追加する
   */
  spawnDroplet(x: number, y: number, mass: number, isPlayer: boolean): Droplet {
    const d: Droplet = {
      id: this.nextDropletId++,
      x,
      y,
      vx: 0,
      vy: 0,
      mass,
      radius: massToRadius(mass),
      isPlayer,
      breakawayTimer: 0,
      wobble: 0.4,
      criticalRatio: 0,
      isSliding: false,
    };
    this.droplets.push(d);
    return d;
  }

  /**
   * 自機水滴を取得する
   */
  getPlayer(): Droplet | undefined {
    return this.droplets.find((d) => d.isPlayer);
  }

  /**
   * スリングショットで自機水滴を発射する
   */
  shootPlayer(vx: number, vy: number): boolean {
    const player = this.getPlayer();
    if (!player) return false;

    player.vx = vx;
    player.vy = vy;
    // ショット直後は一時的に表面張力吸着を突破する
    player.breakawayTimer = 0.36;
    player.wobble = 1.0;
    this.currentCombo = 0;
    return true;
  }

  /**
   * ワールド内の水滴がまだ動いているかどうか
   */
  isAnyDropletMoving(): boolean {
    for (const d of this.droplets) {
      if (d.breakawayTimer > 0) return true;
      if (d.isSliding) return true;
      const speed = Math.hypot(d.vx, d.vy);
      if (speed > STOP_SPEED_THRESHOLD) return true;
    }
    return false;
  }

  /**
   * ターン終了時の結露成長（新しい野良水滴の自然発生）
   */
  advanceTurnCondensation(): PhysicsEvent[] {
    const events: PhysicsEvent[] = [];
    // 盤面が過密になりすぎないよう上限を設ける
    if (this.droplets.length >= 42) return events;

    const candidates = this.grid.growCondensation(this.prng, 2);
    for (const c of candidates) {
      // 既存水滴と重ならない位置のみ発生
      const tooClose = this.droplets.some(
        (d) => Math.hypot(d.x - c.x, d.y - c.y) < d.radius + 18,
      );
      if (!tooClose) {
        this.spawnDroplet(c.x, c.y, c.mass, false);
        events.push({ type: 'condensationSpawn', x: c.x, y: c.y });
      }
    }
    this.updateCriticalRatios();
    return events;
  }

  /**
   * 固定タイムステップで物理演算を1ステップ進める
   */
  step(dt: number): PhysicsEvent[] {
    const events: PhysicsEvent[] = [];
    this.grid.evaporateWetness(dt);

    const toRemove = new Set<number>();

    for (const d of this.droplets) {
      const env = this.grid.sample(d.x, d.y);

      // 表面張力の算出（親水レールと撥水ワックスで大幅低下）
      const effectiveTension =
        BASE_SURFACE_TENSION *
        (1 - env.wetness * 0.72) *
        (1 - env.wax * 0.85);

      // 重力下向き駆動力 F_g = m * g * sin(theta)
      const gravityForce = d.mass * GRAVITY_ACCEL * this.tiltSin;
      d.criticalRatio = gravityForce / Math.max(120, effectiveTension);

      const wasSliding = d.isSliding;
      const exceedsCritical = gravityForce > effectiveTension;
      d.isSliding = exceedsCritical;

      if (d.isPlayer && !wasSliding && d.isSliding) {
        events.push({ type: 'slideStart', x: d.x, y: d.y });
      }

      if (d.breakawayTimer > 0) {
        d.breakawayTimer = Math.max(0, d.breakawayTimer - dt);
      }
      if (d.wobble > 0) {
        d.wobble = Math.max(0, d.wobble - dt * 2.8);
      }

      // 1) 重力・滑落加速度の適用
      if (exceedsCritical) {
        // 臨界質量突破: 超過分に応じて一気に滑落加速！
        const netAccelY = (gravityForce - effectiveTension * 0.45) / d.mass;
        d.vy += netAccelY * dt;
      } else if (d.breakawayTimer > 0) {
        // ショット移動中もわずかに重力の影響を受ける
        d.vy += GRAVITY_ACCEL * this.tiltSin * 0.22 * dt;
      }

      // 2) 親水レール（湿潤度勾配）によるガイドレール効果
      const speed = Math.hypot(d.vx, d.vy);
      if (speed > 15 && (env.wetness > 0.08 || d.isSliding)) {
        const grad = this.grid.sampleWetnessGradient(d.x, d.y);
        const guidePower = 260 * (0.4 + env.wetness);
        d.vx += grad.gx * guidePower * dt;
        d.vy += grad.gy * guidePower * 0.6 * dt;
      }

      // 3) 撥水ワックスによる超加速＆ピンボール的反発
      if (env.wax > 0.25 && speed > 18) {
        const boost = 1 + env.wax * 0.9 * dt;
        d.vx *= boost;
        d.vy *= boost;
        // 最高速度キャップ
        const curSpd = Math.hypot(d.vx, d.vy);
        if (curSpd > 780) {
          d.vx = (d.vx / curSpd) * 780;
          d.vy = (d.vy / curSpd) * 780;
        }
      }

      // 4) 表面張力・粘性摩擦による減衰
      let drag = 1.95; // 通常乾いたガラス面
      if (env.wetness > 0.05) {
        drag *= 1 - env.wetness * 0.68; // 親水レール上は滑りやすい
      }
      if (env.wax > 0.1) {
        drag *= 1 - env.wax * 0.78; // 撥水ワックス上は超低摩擦
      }
      if (env.dust > 0.1) {
        drag += env.dust * 3.8; // ホコリ上は強い減速（バンカー）
      }
      if (exceedsCritical) {
        drag *= 0.28; // 滑落中は空気・粘性抵抗のみ
      } else if (d.breakawayTimer <= 0) {
        drag += 2.2; // 静止条件を満たす場合は吸着ブレーキ
      }

      const damping = Math.exp(-drag * dt);
      d.vx *= damping;
      d.vy *= damping;

      // 極低速かつ静止条件なら完全停止
      if (!exceedsCritical && d.breakawayTimer <= 0) {
        if (Math.hypot(d.vx, d.vy) < STOP_SPEED_THRESHOLD) {
          d.vx = 0;
          d.vy = 0;
        }
      }

      // 5) 位置更新
      d.x += d.vx * dt;
      d.y += d.vy * dt;

      // 6) 親水レールの形成（移動した軌跡に湿潤度を残す）
      const moveSpeed = Math.hypot(d.vx, d.vy);
      if (moveSpeed > 22) {
        const wetDeposit = Math.min(0.45, dt * (1.8 + d.mass * 0.45));
        this.grid.depositWetness(d.x, d.y, d.radius * 0.92, wetDeposit);
        // 滑落中は軌跡に置いた湿潤分だけ質量を消費する（質量保存）
        if (d.isSliding) {
          d.mass = Math.max(
            MIN_ALIVE_MASS + 0.001,
            d.mass - wetDeposit * SLIDE_MASS_LOSS_PER_WET,
          );
          d.radius = massToRadius(d.mass);
        }
      }

      // 7) ホコリ・チョーク粉による水分吸収（質量減少）
      if (env.dust > 0.12 && moveSpeed > 8) {
        const absorbed = this.grid.consumeDust(d.x, d.y, d.radius * 0.7, dt * 0.9);
        const massLoss = (env.dust * 1.15 + absorbed * 0.18) * dt;
        d.mass -= massLoss;
        d.radius = massToRadius(Math.max(0.1, d.mass));
        if (d.isPlayer && Math.random() < dt * 8) {
          events.push({ type: 'dustHit', x: d.x, y: d.y });
        }
        if (d.mass <= MIN_ALIVE_MASS) {
          toRemove.add(d.id);
          if (d.isPlayer) {
            this.playerEvaporated = true;
            events.push({ type: 'evaporated', x: d.x, y: d.y });
          }
          continue;
        }
      }

      // 8) 窓サッシ（壁面）との衝突・反射
      const minX = SASH_MARGIN_X + d.radius;
      const maxX = WORLD_WIDTH - SASH_MARGIN_X - d.radius;
      const minY = SASH_MARGIN_TOP + d.radius;
      const maxY = WORLD_HEIGHT - SASH_MARGIN_BOTTOM - d.radius;

      // 排水溝（カップ）判定を最下部衝突より先にチェック
      if (d.isPlayer && this.isInsideCup(d)) {
        this.cupInTriggered = true;
        d.vx *= 0.25;
        d.vy = Math.max(40, d.vy * 0.3);
        events.push({ type: 'cupIn', x: d.x, y: d.y });
        continue;
      }

      const restitution = env.wax > 0.25 ? 0.88 : 0.58;
      if (d.x < minX) {
        d.x = minX;
        const spd = Math.abs(d.vx);
        d.vx = Math.abs(d.vx) * restitution;
        if (spd > 45) events.push({ type: 'wallBounce', x: d.x, y: d.y, speed: spd });
      } else if (d.x > maxX) {
        d.x = maxX;
        const spd = Math.abs(d.vx);
        d.vx = -Math.abs(d.vx) * restitution;
        if (spd > 45) events.push({ type: 'wallBounce', x: d.x, y: d.y, speed: spd });
      }

      if (d.y < minY) {
        d.y = minY;
        const spd = Math.abs(d.vy);
        d.vy = Math.abs(d.vy) * restitution;
        if (spd > 45) events.push({ type: 'wallBounce', x: d.x, y: d.y, speed: spd });
      } else if (d.y > maxY) {
        // 最下部サッシに到達した場合（カップ外ならバウンドして溜まる）
        d.y = maxY;
        const spd = Math.abs(d.vy);
        d.vy = -Math.abs(d.vy) * 0.35;
        d.vx *= 0.85;
        // カップの縁に近い場合は排水溝へ少し吸い込む
        const cupLeft = this.cup.x - this.cup.width * 0.5;
        const cupRight = this.cup.x + this.cup.width * 0.5;
        if (d.isPlayer && d.x >= cupLeft - d.radius * 0.4 && d.x <= cupRight + d.radius * 0.4) {
          this.cupInTriggered = true;
          events.push({ type: 'cupIn', x: d.x, y: d.y });
        } else if (spd > 45) {
          events.push({ type: 'wallBounce', x: d.x, y: d.y, speed: spd });
        }
      }
    }

    // 消失した水滴を除外
    if (toRemove.size > 0) {
      this.droplets = this.droplets.filter((d) => !toRemove.has(d.id));
    }

    // 9) 水滴同士の接触・合体（マージ）判定
    this.resolveMerges(events);

    return events;
  }

  /**
   * 排水溝（カップ）領域に入ったかを判定する
   */
  private isInsideCup(d: Droplet): boolean {
    const halfW = this.cup.width * 0.5;
    const halfH = this.cup.height * 0.5;
    return (
      d.x >= this.cup.x - halfW + 4 &&
      d.x <= this.cup.x + halfW - 4 &&
      d.y + d.radius * 0.35 >= this.cup.y - halfH
    );
  }

  /**
   * 円形水滴同士の統合（マージ）処理
   */
  private resolveMerges(events: PhysicsEvent[]): void {
    const mergedIds = new Set<number>();

    for (let i = 0; i < this.droplets.length; i++) {
      const a = this.droplets[i];
      if (mergedIds.has(a.id)) continue;

      for (let j = i + 1; j < this.droplets.length; j++) {
        const b = this.droplets[j];
        if (mergedIds.has(b.id)) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const mergeDist = (a.radius + b.radius) * 0.92;

        if (dist < mergeDist) {
          // 吸収側（自機優先、それ以外は質量の大きい方）を決定
          const aWins = a.isPlayer || (!b.isPlayer && a.mass >= b.mass);
          const keeper = aWins ? a : b;
          const victim = aWins ? b : a;

          const totalMass = keeper.mass + victim.mass;
          // 運動量保存 + 合体時の表面張力プルによるわずかな勢い維持
          keeper.vx = (keeper.vx * keeper.mass + victim.vx * victim.mass) / totalMass;
          keeper.vy = (keeper.vy * keeper.mass + victim.vy * victim.mass) / totalMass;

          // 自機は進行方向へ少し引き寄せられる心地よい挙動
          if (keeper.isPlayer) {
            keeper.x = (keeper.x * keeper.mass + victim.x * victim.mass * 0.45) / (keeper.mass + victim.mass * 0.45);
            keeper.y = (keeper.y * keeper.mass + victim.y * victim.mass * 0.45) / (keeper.mass + victim.mass * 0.45);
          } else {
            keeper.x = (keeper.x * keeper.mass + victim.x * victim.mass) / totalMass;
            keeper.y = (keeper.y * keeper.mass + victim.y * victim.mass) / totalMass;
          }

          keeper.mass = totalMass;
          keeper.radius = massToRadius(totalMass);
          keeper.wobble = 1.0;
          keeper.breakawayTimer = Math.max(keeper.breakawayTimer, 0.16);

          mergedIds.add(victim.id);

          if (keeper.isPlayer) {
            this.currentCombo += 1;
            this.totalMergedCount += 1;
            if (this.currentCombo > this.maxCombo) {
              this.maxCombo = this.currentCombo;
            }
          }

          events.push({
            type: 'merge',
            x: keeper.x,
            y: keeper.y,
            combo: keeper.isPlayer ? this.currentCombo : 1,
            isPlayer: keeper.isPlayer,
            newMass: totalMass,
          });
        }
      }
    }

    if (mergedIds.size > 0) {
      this.droplets = this.droplets.filter((d) => !mergedIds.has(d.id));
    }
  }

  private updateCriticalRatios(): void {
    for (const d of this.droplets) {
      const env = this.grid.sample(d.x, d.y);
      const effectiveTension =
        BASE_SURFACE_TENSION *
        (1 - env.wetness * 0.72) *
        (1 - env.wax * 0.85);
      const gravityForce = d.mass * GRAVITY_ACCEL * this.tiltSin;
      d.criticalRatio = gravityForce / Math.max(120, effectiveTension);
      d.isSliding = gravityForce > effectiveTension;
    }
  }
}
