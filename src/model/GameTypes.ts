/**
 * 2次元ベクトル
 */
export interface Vec2 {
  x: number;
  y: number;
}

/**
 * 盤面上の水滴エンティティ
 */
export interface Droplet {
  /** 一意ID */
  id: number;
  /** 中心座標 (ワールド座標: 0..450, 0..800) */
  x: number;
  y: number;
  /** 速度 (px/s) */
  vx: number;
  vy: number;
  /** 質量 (内部単位: 1.0 = 約0.10mL 相当) */
  mass: number;
  /** 描画・当たり判定半径 (px) */
  radius: number;
  /** 自機（プレイヤー操作対象）かどうか */
  isPlayer: boolean;
  /** ショット直後の表面張力突破タイマー (秒) */
  breakawayTimer: number;
  /** 合体直後のぷるぷる膨張アニメーション強度 (0..1) */
  wobble: number;
  /** 現在の臨界質量比 (F_g / T_surface) */
  criticalRatio: number;
  /** 滑落状態フラグ */
  isSliding: boolean;
}

/**
 * 環境ギミック領域の定義（ホコリ・撥水ワックス・初期親水レール）
 */
export interface ZoneSpec {
  type: 'dust' | 'wax' | 'wet';
  shape: 'circle' | 'rect' | 'capsule';
  x: number;
  y: number;
  /** circle の場合は半径、rect の場合は幅、capsule の場合は終点X */
  w: number;
  /** rect の場合は高さ、capsule の場合は終点Y */
  h: number;
  /** capsule の太さ半径（省略時は 24） */
  radius?: number;
  /** 強度 (0..1) */
  strength: number;
}

/**
 * 排水溝（カップ）の定義
 */
export interface CupSpec {
  /** 中心X */
  x: number;
  /** 中心Y（最下部付近） */
  y: number;
  /** 受け口の幅 */
  width: number;
  /** 受け口の高さ */
  height: number;
}

/**
 * ステージ（ホール）定義
 */
export interface StageDefinition {
  id: number;
  name: string;
  subtitle: string;
  seed: number;
  par: number;
  maxStrokes: number;
  /** 窓の傾斜角 sin(theta)（通常 0.85〜1.0） */
  tiltSin: number;
  playerStart: Vec2;
  playerInitialMass: number;
  cup: CupSpec;
  wildDroplets: Array<{ x: number; y: number; mass: number }>;
  zones: ZoneSpec[];
}

/**
 * 1打のショット入力
 */
export interface ShotInput {
  vx: number;
  vy: number;
}

/**
 * リプレイ記録データ
 */
export interface ReplayRecord {
  mode: 'stage' | 'endless';
  stageIndex: number;
  seed: number;
  shots: ShotInput[];
}

/**
 * 物理ステップ中に発生するイベント（音響・パーティクル連携用）
 */
export type PhysicsEvent =
  | { type: 'merge'; x: number; y: number; combo: number; isPlayer: boolean; newMass: number }
  | { type: 'slideStart'; x: number; y: number }
  | { type: 'dustHit'; x: number; y: number }
  | { type: 'waxBounce'; x: number; y: number; speed: number }
  | { type: 'wallBounce'; x: number; y: number; speed: number }
  | { type: 'cupIn'; x: number; y: number }
  | { type: 'evaporated'; x: number; y: number }
  | { type: 'condensationSpawn'; x: number; y: number };

/**
 * UI へ公開するイミュータブル状態（DATA_FLOW.md 準拠）
 */
export interface GameUiState {
  screen: 'title' | 'playing' | 'cleared' | 'failed';
  mode: 'stage' | 'endless';
  stageIndex: number;
  totalStages: number;
  stageName: string;
  stageSubtitle: string;
  seed: number;
  par: number;
  maxStrokes: number;
  strokes: number;
  dropletVolumeMl: number;
  criticalRatio: number;
  comboCount: number;
  maxCombo: number;
  finalScore: number;
  bestScore: number;
  parLabel: string;
  failReason: 'none' | 'dust' | 'strokes';
  isMoving: boolean;
  isReplaying: boolean;
  muted: boolean;
  canExportClip: boolean;
}
