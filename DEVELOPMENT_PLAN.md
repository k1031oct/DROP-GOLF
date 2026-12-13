# DEVELOPMENT_PLAN.md — DROP GOLF 開発計画

企画仕様書に基づき、テスト版（プロトタイプ）を以下の3ステップで構築する。

---

## Step 1: 物理コアの構築（演算コア・純粋 TypeScript）
- `src/core/PRNG.ts`: Mulberry32 決定論的乱数生成
- `src/core/SpatialPacketGrid.ts`: `TypedArray`（`Float32Array`）による 2D 空間パケットグリッド
  - 湿潤度（親水レール）
  - ホコリ・チョーク粉（水分吸収・質量減少）
  - 撥水ワックス（表面張力極小化・反発加速）
  - 結露パケット（ターン経過による成長）
- `src/core/PhysicsWorld.ts`:
  - 静止／滑落条件：$m \cdot g \cdot \sin\theta \le T_{\text{surface}}$ / $>$
  - 円形水滴のマージ（体積保存・運動量保存・連鎖カウント）
  - 最下部排水溝（カップ）判定と消失判定
- `src/core/ReplayEngine.ts`: シード＋ショット入力履歴の記録・再生

## Step 2: ビジュアル・描画＆音響の構築
- `src/view/Renderer.ts`:
  - 真俯瞰の窓ガラス・サッシ枠・雨天のボケ背景・ゴボ斜光
  - 立体感・リアルタイム屈折ハイライト・臨界質量ゲージを備えた水滴描画
  - 通過後に光る「親水レール」・ホコリ領域・撥水ワックス領域の視覚表現
  - テキストに頼らないスリングショット引っ張りベクトル矢印
- `src/view/SoundEngine.ts`:
  - 合体時の上昇スケール音（Web Audio API）
  - 滑走音・ショット音・カップイン音
- `src/view/GifExporter.ts`:
  - プレイのクリップ録画・書き出し機能

## Step 3: ステージ構築・MVVM統合・検証
- `src/repository/StageRepository.ts`:
  - 検証用テストステージ 5 ホール（基礎合体、親水レール活用、ホコリ回避、撥水ワックスピンボール、複合チャレンジ）
  - エンドレス・シード生成器
- `src/viewmodel/GameViewModel.ts`:
  - タイトル試打エリア、スリングショット操作、スコア計算（$V_{\text{total}} \times 100 \times C_{\text{combo}} \times B_{\text{par}}$）
- `index.html` / `src/main.ts`:
  - itch.io / モバイル端末対応レスポンシブ枠
  - `npm run build` での単体ビルド検証およびブラウザ動作確認
