# DATA_FLOW.md — DROP GOLF アーキテクチャ & データフロー定義

本書は **DROP GOLF（窓ガラスの水滴落とし物理パターゴルフ）** の実装における唯一の正解（Source of Truth）である。  
すべての実装は **MVVM + Repository パターン** および **演算コア（純粋 TypeScript / DOM 非依存）** の分離原則に従う。

---

## 1. ディレクトリ構成と責務

| Layer / Module | Path | Role |
| :--- | :--- | :--- |
| **Core (Pure TS)** | `src/core/PRNG.ts` | Mulberry32 決定論的乱数生成器 |
| └─ **Grid** | `src/core/SpatialPacketGrid.ts` | `TypedArray` ベース空間パケット（湿潤度・ホコリ・撥水ワックス・結露） |
| └─ **Physics** | `src/core/PhysicsWorld.ts` | 質量・重力・表面張力・水滴合体・親水レール・カップイン判定 |
| └─ **Replay** | `src/core/ReplayEngine.ts` | シード＋ショット履歴による決定論的リプレイ記録・再生 |
| **Model / Data** | `src/model/GameTypes.ts` | 状態・ホール定義・ギミック・スコア型定義 |
| └─ **Repository** | `src/repository/StageRepository.ts` | テストステージ（5ホール）定義＆エンドレスシードホール生成・ハイスコア永続化 |
| **ViewModel** | `src/viewmodel/GameViewModel.ts` | ゲームループ制御、入力変換、状態遷移（`GameUiState` 発行） |
| **View / Media** | `src/view/Renderer.ts` | 2.5D 窓ガラス（ゴボ斜光・サッシ・屈折水滴・親水レール・ベクトル矢印）描画 |
| └─ **Audio** | `src/view/SoundEngine.ts` | Web Audio API による合体スケール音・滑走音・ショット音・カップイン音 |
| └─ **Export** | `src/view/GifExporter.ts` | プレイハイライトのアニメーション書き出し（WebM/GIF互換フレームキャプチャ） |
| **Entry** | `src/main.ts`, `index.html` | レスポンシブ枠・DOM バインディング・ViewModel 購読 |

---

## 2. データフロー（ツリー型テーブル）

### 2.1 起動・ステージ初期化フロー

| Step | Component | Data / Action |
| :--- | :--- | :--- |
| Entry | `main.ts` | キャンバス初期化・`GameViewModel` 生成・`GameUiState` 購読開始 |
| └─ Init | `GameViewModel` | 初期画面（試打エリア兼用タイトルモード）起動 |
| 　└─ Load | `StageRepository` | モードに応じてホールデータ取得（`stageId` または `seed`） |
| 　　└─ Build | `PRNG` | シード値から決定論的乱数ストリーム生成 |
| 　　└─ Setup | `PhysicsWorld` | プレイヤー水滴・野良水滴・排水溝（カップ）を配置 |
| 　　　└─ Grid | `SpatialPacketGrid` | `Float32Array` バッファ初期化（湿潤度・ホコリ・ワックス・結露） |
| └─ Emit | `GameUiState` | `mode`, `holeInfo`, `par`, `strokes`, `score`, `status` を View へ通知 |

---

### 2.2 スリングショット入力 & 物理演算ループ

| Step | Component | Data / Action |
| :--- | :--- | :--- |
| Input | `main.ts` (Pointer Events) | ポインター押下・ドラッグ・解放座標を正規化座標へ変換 |
| └─ Aim | `GameViewModel` | 引っ張りベクトル算出（最大張力クランプ）→ プレビュー用矢印を更新 |
| └─ Release | `GameViewModel` | ショット確定（`strokes++`, `ReplayEngine.recordShot`） |
| 　└─ Impulse | `PhysicsWorld.shoot()` | 自機水滴に初速を付与し、一時的に表面張力ロックを解除 |
| Tick (`dt`) | `GameViewModel` | 固定タイムステップ（`1/60s`）で `PhysicsWorld.step(dt)` を実行 |
| └─ Surface | `SpatialPacketGrid` | 現在セルの `wetness`, `wax`, `dust` を参照 |
| 　└─ Dust | `PhysicsWorld` | ホコリ領域接触で質量 `m` を減少（`m <= m_min` で消失・ミス判定） |
| 　└─ Wax | `PhysicsWorld` | 撥水ワックス領域で表面張力を極小化し反発・高速滑走を適用 |
| 　└─ Rail | `SpatialPacketGrid.depositWetness()` | 水滴通過セルの湿潤度を上昇させ「親水レール」を形成 |
| └─ Gravity | `PhysicsWorld` | 滑落条件 `m * g * sin(theta) > T_surface(wetness, wax)` を判定 |
| 　└─ Slide | `PhysicsWorld` | 臨界質量超過時に重力加速度を適用し一気に滑落加速 |
| └─ Merge | `PhysicsWorld` | 自機と野良水滴（および野良同士）の接触判定 → 体積加算・運動量保存・連鎖カウント加算 |
| 　└─ Audio | `SoundEngine.playMerge(combo)` | 連続合体数に応じたペンタトニックスケール音を発音 |
| └─ Cup | `PhysicsWorld` | 最下部排水溝（カップ）到達判定 → クリアフラグ発火 |
| └─ Settle | `PhysicsWorld` | 全水滴の速度が静止閾値未満でターン終了 |
| 　└─ Grow | `SpatialPacketGrid.growCondensation()` | ターン経過による結露成長＆野良水滴の自然発生 |
| 　└─ Judge | `GameViewModel` | クリア／消失／規定打数超過を判定し `GameUiState` 更新 |

---

### 2.3 スコアリング & リプレイフロー

| Step | Component | Data / Action |
| :--- | :--- | :--- |
| Clear | `GameViewModel` | カップイン時の最終体積 `V_total`、最大連鎖 `C_combo`、打数差から `B_par` を算出 |
| └─ Formula | `GameViewModel` | `FinalScore = round(V_total * 100 * C_combo * B_par)` |
| └─ Save | `StageRepository` | ホール別ベストスコア／エンドレス最高スコアを `localStorage` に保存 |
| └─ Replay | `ReplayEngine` | 記録したシードとショット列から同条件で再シミュレーション再生 |
| └─ Capture | `GifExporter` | 記録フレームをエクスポート（ブラウザ内ダウンロード） |

---

## 3. 状態定義（`GameUiState`）

| Field | Type | Description |
| :--- | :--- | :--- |
| `screen` | `'title' \| 'playing' \| 'cleared' \| 'failed'` | 現在の画面状態（`title` 背景は試打エリアとして動作） |
| `mode` | `'stage' \| 'endless'` | ステージクリアモード / エンドレス・シードモード |
| `stageIndex` | `number` | 現在のステージ番号（0〜4） |
| `stageName` | `string` | ホール名 |
| `seed` | `number` | 決定論的シード値 |
| `par` | `number` | 規定打数（PAR） |
| `maxStrokes` | `number` | 最大許容打数（超過で失敗） |
| `strokes` | `number` | 現在の打数 |
| `dropletVolumeMl` | `number` | 自機水滴の現在体積（mL） |
| `criticalRatio` | `number` | 臨界質量に対する現在質量比（`>= 1.0` で滑落開始） |
| `comboCount` | `number` | 現在の連続合体数 |
| `maxCombo` | `number` | ホール内の最大連続合体数 |
| `finalScore` | `number` | 算出スコア |
| `parLabel` | `string` | `HOLE IN ONE`, `EAGLE`, `BIRDIE`, `PAR`, `BOGEY` 等 |
| `failReason` | `'none' \| 'dust' \| 'strokes'` | 失敗理由 |
| `isMoving` | `boolean` | 物理演算の進行中フラグ |
| `isReplaying` | `boolean` | リプレイ再生中フラグ |
| `muted` | `boolean` | サウンドミュート状態 |
