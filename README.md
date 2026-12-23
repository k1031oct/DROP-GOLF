# DROP GOLF — 窓ガラスの水滴落とし物理パターゴルフ

**2.5D物理パターゴルフ × 流体表面張力チェーンアクション**

雨の日に窓ガラスについた水滴同士をくっつけて大きくし、臨界質量を超えた瞬間に自重で一気に最下部の排水溝（カップ）まで滑り落とす物理パズルアクションゲーム（テスト版プロトタイプ）。

## コアメカニクス
- **スリングショット操作**: 自機水滴（青い輪郭）をドラッグして引っ張り、放して発射。
- **表面張力と臨界質量**: 小さな水滴はガラスに吸着して静止。野良水滴を巻き込んで臨界質量を超えると一気に滑落加速。
- **親水レール**: 水滴が通った軌跡は湿潤度が上がり、2打目以降はガイドレールのように滑りやすく加速。
- **環境ギミック**:
  - **ホコリ・チョーク粉**: 水分を吸収して水滴を小さくするバンカー（消滅でミス）。
  - **撥水ワックス**: 表面張力を極小化し、高速滑走・反発を起こすグリーン。
  - **結露成長**: 1打ごとに結露が育ち、新たな野良水滴が自然発生。

## アーキテクチャ
- **MVVM + Repository パターン**（詳細は [`DATA_FLOW.md`](./DATA_FLOW.md) を参照）
- 演算コア（`src/core/`）は DOM 非依存の純粋 TypeScript（`TypedArray` ベース）

## 開発・ビルドコマンド
```powershell
npm install
npm run dev         # ローカル開発サーバー起動
npm run build       # 単一HTMLファイル（dist/index.html）をビルド
npm run build:itch  # 単一HTMLビルド + itch.io用ZIP（release/drop-golf-itch.zip）生成
npm run build:exe   # 単一HTMLビルド + Windowsポータブル実行ファイル（release/DROP_GOLF.exe）生成
npm run build:all   # itch.io用ZIP + Windows .exe を一括ビルド
```
