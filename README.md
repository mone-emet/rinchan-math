# りんちゃんの算数教室（Vercel版）

ChatGPT Sites 第27版（`rinchan-math.quietvale.chatgpt.site`）から、通常の Next.js App Router + Vercel 構成へ移植したリポジトリ。

## 主な引き継ぎ方針

- UI・デザイン・問題生成・通分ステップ・図解・筆算解説・花丸・再挑戦仕様は第27版と同一。
- `/api/progress` を Next.js Route Handler（`app/api/progress/route.ts`）へ移植し、非破壊の `Math.max` マージを継承。
- 保存先は `DATABASE_URL`（Neon Postgres）または `KV_REST_API_URL` / `KV_REST_API_TOKEN`（Upstash Redis）に対応。未設定のローカル開発時のみ `.local-data/rinchan-progress.json` を使用する。
- 初回起動時に `lib/restored-progress.json`（2026-11-27 取得のバックアップ：6,447問 / 連続86日）をベースに初期シードする。

## ローカル開発

```bash
npm install
npm run dev
```
