import { ReplayRecord, ShotInput } from '../model/GameTypes';

/**
 * 決定論的リプレイ記録・再生エンジン
 * 同一シードとショット入力履歴から、過去のプレイを完全に再現する。
 */
export class ReplayEngine {
  private currentRecord: ReplayRecord | null = null;
  private playbackIndex = 0;
  private isPlaying = false;
  private waitTimer = 0;

  /**
   * 新しいホールの記録を開始する
   */
  startRecording(mode: 'stage' | 'endless', stageIndex: number, seed: number): void {
    this.currentRecord = {
      mode,
      stageIndex,
      seed,
      shots: [],
    };
    this.isPlaying = false;
    this.playbackIndex = 0;
  }

  /**
   * ショットを記録する
   */
  recordShot(shot: ShotInput): void {
    if (!this.currentRecord || this.isPlaying) return;
    this.currentRecord.shots.push({ vx: shot.vx, vy: shot.vy });
  }

  /**
   * 記録済みリプレイの再生を開始する
   */
  startPlayback(): ReplayRecord | null {
    if (!this.currentRecord || this.currentRecord.shots.length === 0) {
      return null;
    }
    this.isPlaying = true;
    this.playbackIndex = 0;
    this.waitTimer = 0.45;
    return this.currentRecord;
  }

  /**
   * リプレイ再生を停止する
   */
  stopPlayback(): void {
    this.isPlaying = false;
    this.playbackIndex = 0;
  }

  /**
   * 再生中かどうか
   */
  get active(): boolean {
    return this.isPlaying;
  }

  /**
   * 記録が存在し再生可能か
   */
  get hasReplay(): boolean {
    return this.currentRecord !== null && this.currentRecord.shots.length > 0;
  }

  /**
   * 物理が静止したタイミングで次のショットを払い出す
   */
  pollNextShot(dt: number, worldMoving: boolean): ShotInput | null {
    if (!this.isPlaying || !this.currentRecord) return null;
    if (worldMoving) {
      this.waitTimer = 0.35;
      return null;
    }
    this.waitTimer -= dt;
    if (this.waitTimer > 0) return null;

    if (this.playbackIndex >= this.currentRecord.shots.length) {
      this.isPlaying = false;
      return null;
    }

    const next = this.currentRecord.shots[this.playbackIndex++];
    this.waitTimer = 0.45;
    return next;
  }
}
