import { massToVolumeMl, PhysicsWorld } from '../core/PhysicsWorld';
import { ReplayEngine } from '../core/ReplayEngine';
import { GameUiState, PhysicsEvent, StageDefinition, Vec2 } from '../model/GameTypes';
import { StageRepository } from '../repository/StageRepository';
import { GifExporter } from '../view/GifExporter';
import { SoundEngine } from '../view/SoundEngine';

/** スリングショットの最大引っ張り距離 (px) */
export const MAX_PULL_DISTANCE = 135;
/** 最大発射初速 (px/s) */
const MAX_SHOT_SPEED = 590;

/**
 * 照準（スリングショット引っ張り）状態
 */
export interface AimState {
  active: boolean;
  origin: Vec2;
  current: Vec2;
  /** 発射ベクトル（引っ張り方向の逆） */
  velocity: Vec2;
  /** パワー比 (0..1) */
  power: number;
}

/**
 * 画面演出用パーティクル
 */
export interface VisualParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
}

/**
 * 連鎖コンボ・スコアポップアップ表示
 */
export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

type StateListener = (state: GameUiState) => void;

/**
 * DROP GOLF ViewModel（MVVM パターンの中核）
 * 物理ワールド・ステージリポジトリ・リプレイ・音響・UI状態を統合管理する。
 */
export class GameViewModel {
  public readonly world = new PhysicsWorld();
  public readonly repository = new StageRepository();
  public readonly replay = new ReplayEngine();
  public readonly sound = new SoundEngine();
  public readonly gifExporter = new GifExporter();

  public aim: AimState = {
    active: false,
    origin: { x: 0, y: 0 },
    current: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
    power: 0,
  };

  public particles: VisualParticle[] = [];
  public floatingTexts: FloatingText[] = [];

  private state: GameUiState;
  private listeners = new Set<StateListener>();
  private currentStage: StageDefinition;
  private wasMoving = false;
  private canvasRef: HTMLCanvasElement | null = null;
  private titleResetTimer = 0;

  constructor() {
    this.currentStage = this.repository.getTitleSandboxStage();
    this.world.loadStage(this.currentStage);

    this.state = {
      screen: 'title',
      mode: 'stage',
      stageIndex: 0,
      totalStages: this.repository.getTotalStages(),
      stageName: this.currentStage.name,
      stageSubtitle: this.currentStage.subtitle,
      seed: this.currentStage.seed,
      par: this.currentStage.par,
      maxStrokes: this.currentStage.maxStrokes,
      strokes: 0,
      dropletVolumeMl: massToVolumeMl(this.currentStage.playerInitialMass),
      criticalRatio: 0,
      comboCount: 0,
      maxCombo: 0,
      finalScore: 0,
      bestScore: 0,
      parLabel: '',
      failReason: 'none',
      isMoving: false,
      isReplaying: false,
      muted: false,
      canExportClip: false,
    };
  }

  /**
   * 録画用の Canvas 参照を登録する
   */
  attachCanvas(canvas: HTMLCanvasElement): void {
    this.canvasRef = canvas;
  }

  /**
   * 現在の UI 状態を取得する
   */
  getState(): GameUiState {
    return this.state;
  }

  /**
   * UI 状態の変更を購読する
   */
  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  private emitState(patch: Partial<GameUiState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  /**
   * タイトル画面（試打エリア）へ戻る
   */
  goToTitle(): void {
    this.replay.stopPlayback();
    this.gifExporter.stop();
    this.aim.active = false;
    this.particles = [];
    this.floatingTexts = [];
    this.currentStage = this.repository.getTitleSandboxStage();
    this.world.loadStage(this.currentStage);
    this.wasMoving = false;
    this.titleResetTimer = 0;

    this.emitState({
      screen: 'title',
      stageName: this.currentStage.name,
      stageSubtitle: this.currentStage.subtitle,
      seed: this.currentStage.seed,
      strokes: 0,
      comboCount: 0,
      maxCombo: 0,
      finalScore: 0,
      parLabel: '',
      failReason: 'none',
      isMoving: false,
      isReplaying: false,
      canExportClip: false,
    });
  }

  /**
   * ステージクリアモードで指定ホールを開始する
   */
  startStage(stageIndex: number): void {
    this.replay.stopPlayback();
    this.aim.active = false;
    this.particles = [];
    this.floatingTexts = [];

    const stage = this.repository.getStage(stageIndex);
    this.currentStage = stage;
    this.world.loadStage(stage);
    this.replay.startRecording('stage', stageIndex, stage.seed);
    this.wasMoving = false;

    if (this.canvasRef) {
      this.gifExporter.start(this.canvasRef);
    }

    const bestScore = this.repository.getBestScore(`stage_${stage.id}`);
    const player = this.world.getPlayer();

    this.emitState({
      screen: 'playing',
      mode: 'stage',
      stageIndex,
      stageName: stage.name,
      stageSubtitle: stage.subtitle,
      seed: stage.seed,
      par: stage.par,
      maxStrokes: stage.maxStrokes,
      strokes: 0,
      dropletVolumeMl: player ? massToVolumeMl(player.mass) : 0,
      criticalRatio: player ? player.criticalRatio : 0,
      comboCount: 0,
      maxCombo: 0,
      finalScore: 0,
      bestScore,
      parLabel: '',
      failReason: 'none',
      isMoving: false,
      isReplaying: false,
      canExportClip: false,
    });
  }

  /**
   * エンドレス・シードモードを開始する
   */
  startEndless(customSeed?: number): void {
    this.replay.stopPlayback();
    this.aim.active = false;
    this.particles = [];
    this.floatingTexts = [];

    const seed = customSeed ?? Math.floor(100000 + Math.random() * 899999);
    const stage = this.repository.generateEndlessStage(seed);
    this.currentStage = stage;
    this.world.loadStage(stage);
    this.replay.startRecording('endless', 0, seed);
    this.wasMoving = false;

    if (this.canvasRef) {
      this.gifExporter.start(this.canvasRef);
    }

    const bestScore = this.repository.getBestScore('endless_best');
    const player = this.world.getPlayer();

    this.emitState({
      screen: 'playing',
      mode: 'endless',
      stageIndex: 0,
      stageName: stage.name,
      stageSubtitle: stage.subtitle,
      seed,
      par: stage.par,
      maxStrokes: stage.maxStrokes,
      strokes: 0,
      dropletVolumeMl: player ? massToVolumeMl(player.mass) : 0,
      criticalRatio: player ? player.criticalRatio : 0,
      comboCount: 0,
      maxCombo: 0,
      finalScore: 0,
      bestScore,
      parLabel: '',
      failReason: 'none',
      isMoving: false,
      isReplaying: false,
      canExportClip: false,
    });
  }

  /**
   * 現在のホールをリトライする
   */
  retryCurrent(): void {
    if (this.state.mode === 'endless') {
      this.startEndless(this.state.seed);
    } else {
      this.startStage(this.state.stageIndex);
    }
  }

  /**
   * 次のホールへ進む
   */
  nextHole(): void {
    if (this.state.mode === 'endless') {
      this.startEndless();
    } else {
      const nextIdx = (this.state.stageIndex + 1) % this.repository.getTotalStages();
      this.startStage(nextIdx);
    }
  }

  /**
   * 直前のホールをリプレイ再生する
   */
  playReplay(): void {
    const rec = this.replay.startPlayback();
    if (!rec) return;

    this.aim.active = false;
    this.particles = [];
    this.floatingTexts = [];

    const stage =
      rec.mode === 'endless'
        ? this.repository.generateEndlessStage(rec.seed)
        : this.repository.getStage(rec.stageIndex);

    this.currentStage = stage;
    this.world.loadStage(stage);
    this.wasMoving = false;

    const player = this.world.getPlayer();
    this.emitState({
      screen: 'playing',
      strokes: 0,
      dropletVolumeMl: player ? massToVolumeMl(player.mass) : 0,
      criticalRatio: player ? player.criticalRatio : 0,
      comboCount: 0,
      maxCombo: 0,
      failReason: 'none',
      isMoving: false,
      isReplaying: true,
    });
  }

  /**
   * 録画クリップを書き出す
   */
  exportClip(): boolean {
    const name = `drop-golf-seed-${this.state.seed}.webm`;
    return this.gifExporter.download(name);
  }

  /**
   * ミュート切り替え
   */
  toggleMute(): void {
    const next = !this.state.muted;
    this.sound.setMuted(next);
    this.emitState({ muted: next });
  }

  // ===== スリングショット ポインター入力 =====

  onPointerDown(worldPos: Vec2): void {
    if (this.state.isReplaying) return;
    if (this.state.screen !== 'playing' && this.state.screen !== 'title') return;
    if (this.state.screen === 'playing' && this.world.isAnyDropletMoving()) return;

    const player = this.world.getPlayer();
    if (!player) return;

    // プレイ中は自機付近（操作しやすい広めのヒット半径）、または画面どこからでも引っ張れる快適設計
    const dist = Math.hypot(worldPos.x - player.x, worldPos.y - player.y);
    const hitRadius = this.state.screen === 'title' ? 140 : 180;
    if (dist > hitRadius) return;

    this.aim = {
      active: true,
      origin: { x: worldPos.x, y: worldPos.y },
      current: { x: worldPos.x, y: worldPos.y },
      velocity: { x: 0, y: 0 },
      power: 0,
    };
  }

  onPointerMove(worldPos: Vec2): void {
    if (!this.aim.active) return;
    this.aim.current = { x: worldPos.x, y: worldPos.y };

    const dx = this.aim.origin.x - worldPos.x;
    const dy = this.aim.origin.y - worldPos.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(MAX_PULL_DISTANCE, dist);
    const power = clamped / MAX_PULL_DISTANCE;

    if (dist > 4) {
      const speed = power * MAX_SHOT_SPEED;
      this.aim.velocity = {
        x: (dx / dist) * speed,
        y: (dy / dist) * speed,
      };
      this.aim.power = power;
    } else {
      this.aim.velocity = { x: 0, y: 0 };
      this.aim.power = 0;
    }
  }

  onPointerUp(): void {
    if (!this.aim.active) return;
    const { velocity, power } = this.aim;
    this.aim.active = false;

    if (power < 0.08) return;

    const fired = this.world.shootPlayer(velocity.x, velocity.y);
    if (!fired) return;

    this.sound.playShoot(power);
    this.wasMoving = true;

    if (this.state.screen === 'playing') {
      this.replay.recordShot({ vx: velocity.x, vy: velocity.y });
      this.emitState({
        strokes: this.state.strokes + 1,
        comboCount: 0,
        isMoving: true,
      });
    }
  }

  onPointerCancel(): void {
    this.aim.active = false;
  }

  /**
   * メインフレーム更新（固定ステップ物理演算＋パーティクル更新）
   */
  tick(dt: number): void {
    const safeDt = Math.min(0.05, dt);

    // リプレイ再生中のショット自動払い出し
    if (this.replay.active && this.state.screen === 'playing') {
      const nextShot = this.replay.pollNextShot(safeDt, this.world.isAnyDropletMoving());
      if (nextShot) {
        this.world.shootPlayer(nextShot.vx, nextShot.vy);
        this.sound.playShoot(Math.min(1, Math.hypot(nextShot.vx, nextShot.vy) / MAX_SHOT_SPEED));
        this.wasMoving = true;
        this.emitState({
          strokes: this.state.strokes + 1,
          comboCount: 0,
          isMoving: true,
        });
      }
    }

    // 物理演算ステップ実行
    const events = this.world.step(safeDt);
    this.handlePhysicsEvents(events);
    this.updateVisualEffects(safeDt);

    // タイトル試打エリアのリセット管理
    if (this.state.screen === 'title') {
      if (this.world.cupInTriggered || this.world.playerEvaporated) {
        this.titleResetTimer += safeDt;
        if (this.titleResetTimer > 1.1) {
          this.titleResetTimer = 0;
          this.world.loadStage(this.currentStage);
        }
      }
      return;
    }

    if (this.state.screen !== 'playing') return;

    const player = this.world.getPlayer();
    const moving = this.world.isAnyDropletMoving();

    // カップイン成功判定
    if (this.world.cupInTriggered) {
      this.finishClear();
      return;
    }

    // ホコリ消失失敗判定
    if (this.world.playerEvaporated) {
      this.finishFail('dust');
      return;
    }

    // ターン終了（動いていた水滴が静止した瞬間）
    if (this.wasMoving && !moving) {
      this.wasMoving = false;
      // 規定打数超過チェック
      if (this.state.strokes >= this.state.maxStrokes) {
        this.finishFail('strokes');
        return;
      }
      // ターン経過による結露成長（新しい野良水滴の自然発生）
      const condEvents = this.world.advanceTurnCondensation();
      this.handlePhysicsEvents(condEvents);
    }

    // 数値系UI状態の同期（変化時のみ通知）
    const volMl = player ? Number(massToVolumeMl(player.mass).toFixed(2)) : 0;
    const critRatio = player ? Number(player.criticalRatio.toFixed(2)) : 0;
    if (
      volMl !== this.state.dropletVolumeMl ||
      critRatio !== this.state.criticalRatio ||
      this.world.currentCombo !== this.state.comboCount ||
      moving !== this.state.isMoving
    ) {
      this.emitState({
        dropletVolumeMl: volMl,
        criticalRatio: critRatio,
        comboCount: this.world.currentCombo,
        maxCombo: this.world.maxCombo,
        isMoving: moving,
      });
    }
  }

  /**
   * 物理イベントから音響・パーティクル・テキストポップアップを発生させる
   */
  private handlePhysicsEvents(events: PhysicsEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'merge') {
        if (ev.isPlayer) {
          this.sound.playMerge(ev.combo);
          this.spawnSplash(ev.x, ev.y, 10, 'rgba(180, 238, 255, 0.9)');
          if (ev.combo >= 2) {
            this.floatingTexts.push({
              x: ev.x,
              y: ev.y - 18,
              vy: -42,
              text: `${ev.combo} CHAIN!`,
              color: '#7ef9ff',
              life: 0.95,
              maxLife: 0.95,
            });
          }
        } else {
          this.spawnSplash(ev.x, ev.y, 5, 'rgba(210, 240, 255, 0.7)');
        }
      } else if (ev.type === 'slideStart') {
        this.sound.playSlideStart();
        this.floatingTexts.push({
          x: ev.x,
          y: ev.y - 24,
          vy: -36,
          text: 'SLIDE!',
          color: '#ffe066',
          life: 0.9,
          maxLife: 0.9,
        });
      } else if (ev.type === 'wallBounce') {
        this.sound.playWallBounce(ev.speed);
        this.spawnSplash(ev.x, ev.y, 5, 'rgba(220, 245, 255, 0.8)');
      } else if (ev.type === 'dustHit') {
        this.sound.playDustHit();
        this.spawnSplash(ev.x, ev.y, 4, 'rgba(220, 208, 188, 0.85)');
      } else if (ev.type === 'cupIn') {
        this.sound.playCupIn();
        this.spawnSplash(ev.x, ev.y, 24, 'rgba(130, 245, 255, 0.95)');
      } else if (ev.type === 'evaporated') {
        this.sound.playFail();
        this.spawnSplash(ev.x, ev.y, 16, 'rgba(230, 220, 200, 0.9)');
      } else if (ev.type === 'condensationSpawn') {
        this.spawnSplash(ev.x, ev.y, 4, 'rgba(210, 245, 255, 0.55)');
      }
    }
  }

  private spawnSplash(x: number, y: number, count: number, color: string): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const spd = 40 + Math.random() * 140;
      const maxLife = 0.35 + Math.random() * 0.35;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        radius: 1.8 + Math.random() * 2.8,
        alpha: 1,
        life: maxLife,
        maxLife,
        color,
      });
    }
  }

  private updateVisualEffects(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 220 * dt;
      p.alpha = p.life / p.maxLife;
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const t = this.floatingTexts[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
    }
  }

  /**
   * カップイン成功時のスコア計算（企画仕様書公式準拠）
   * Final Score = V_total * 100 * C_combo * B_par
   */
  private finishClear(): void {
    const wasReplaying = this.replay.active;
    this.replay.stopPlayback();
    this.gifExporter.stop();

    const player = this.world.getPlayer();
    const vTotal = player ? massToVolumeMl(player.mass) : 0.2;
    const cCombo = 1 + this.world.maxCombo * 0.35;
    const { bonus: bPar, label: parLabel } = this.evaluatePar(
      this.state.strokes,
      this.state.par,
    );

    const finalScore = Math.round(vTotal * 100 * cCombo * bPar);
    const bestKey =
      this.state.mode === 'endless' ? 'endless_best' : `stage_${this.currentStage.id}`;
    const bestScore = wasReplaying
      ? this.state.bestScore
      : this.repository.saveBestScore(bestKey, finalScore);

    this.emitState({
      screen: 'cleared',
      dropletVolumeMl: Number(vTotal.toFixed(2)),
      maxCombo: this.world.maxCombo,
      finalScore,
      bestScore,
      parLabel,
      isMoving: false,
      isReplaying: false,
      canExportClip: this.gifExporter.hasClip,
    });
  }

  private finishFail(reason: 'dust' | 'strokes'): void {
    this.replay.stopPlayback();
    this.gifExporter.stop();
    if (reason === 'strokes') {
      this.sound.playFail();
    }
    this.emitState({
      screen: 'failed',
      failReason: reason,
      isMoving: false,
      isReplaying: false,
      canExportClip: this.gifExporter.hasClip,
    });
  }

  private evaluatePar(strokes: number, par: number): { bonus: number; label: string } {
    if (strokes <= 1) return { bonus: 3.0, label: 'HOLE IN ONE!' };
    const diff = strokes - par;
    if (diff <= -2) return { bonus: 2.5, label: 'EAGLE!' };
    if (diff === -1) return { bonus: 1.8, label: 'BIRDIE!' };
    if (diff === 0) return { bonus: 1.2, label: 'PAR' };
    if (diff === 1) return { bonus: 0.9, label: 'BOGEY' };
    return { bonus: 0.7, label: `+${diff}` };
  }
}
