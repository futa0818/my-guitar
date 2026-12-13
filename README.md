# My Guitar

自分専用のギター弾き語りコード譜・練習Webアプリ（Node.js + Express + SQLite）。

## 必要環境
- Node.js（v18 以上推奨）
- npm

## セットアップと起動

```bash
git clone <リポジトリURL>
cd my-guitar
npm install
npm start
```

起動後、ブラウザで `http://localhost:3000` にアクセスしてください（`PORT` 環境変数で変更可能）。

## 主な画面・機能
- **ホーム / マイソング**（`public/index.html`）：曲の登録・検索・並び替え・削除
- **曲の編集**（`public/editor.html`）：カポ設定、ストローク入力、歌詞ごとのコード配置、コード図（押さえ方）登録
- **演奏（閲覧）画面**（`public/play.html`）：コード譜・コード図の表示、自動スクロール

## ディレクトリ構成
- `server.js`：Expressサーバー・REST API（`/api/songs`）
- `database/database.js`：SQLite接続・スキーマ初期化
- `database/schema.sql`：テーブル定義
- `public/`：HTML / CSS / フロントエンドJS