const Database = require("better-sqlite3");
const fs = require("fs");
const path = require("path");

// データベースファイルの場所
const dbPath = path.join(__dirname, "my-guitar.db");

// SQLiteに接続
const db = new Database(dbPath);

// 外部キー制約を有効にする
db.pragma("foreign_keys = ON");

// テーブルを作成
const schemaPath = path.join(__dirname, "schema.sql");
const schema = fs.readFileSync(schemaPath, "utf8");

db.exec(schema);

// 既存のDBに不足している列があれば追加する
const songColumns = db.prepare("PRAGMA table_info(songs)").all();
if (!songColumns.some(column => column.name === "cover_image")) {
  db.exec("ALTER TABLE songs ADD COLUMN cover_image TEXT");
  console.log("データベースにカバー画像列を追加しました。");
}
if (!songColumns.some(column => column.name === "basic_stroke")) {
  db.exec("ALTER TABLE songs ADD COLUMN basic_stroke TEXT NOT NULL DEFAULT ''");
  console.log("データベースに基本ストローク列を追加しました。");
}
if (!songColumns.some(column => column.name === "mobile_scroll_speed")) {
  db.exec("ALTER TABLE songs ADD COLUMN mobile_scroll_speed INTEGER");
  console.log("データベースにスマホ版自動スクロール速度列を追加しました。");
}
if (!songColumns.some(column => column.name === "pc_scroll_speed")) {
  db.exec("ALTER TABLE songs ADD COLUMN pc_scroll_speed INTEGER");
  console.log("データベースにPC版自動スクロール速度列を追加しました。");
}

// 削除した曲のデータが残っていたら掃除する
const CHILD_TABLES = ["song_lines", "chord_shapes", "strokes"];
const ORPHAN_CONDITION = "song_id NOT IN (SELECT id FROM songs)";

const orphanCount = CHILD_TABLES.reduce((total, table) => {
  const row = db.prepare(
    `SELECT COUNT(*) AS count FROM ${table} WHERE ${ORPHAN_CONDITION}`
  ).get();
  return total + row.count;
}, 0);

if (orphanCount > 0) {
  // 消す前にバックアップを作る
  const backupPath = path.join(__dirname, `my-guitar.backup-${Date.now()}.db`);
  db.prepare("VACUUM INTO ?").run(backupPath);
  console.log(`バックアップを作成しました: ${backupPath}`);

  db.transaction(() => {
    CHILD_TABLES.forEach(table => {
      db.prepare(`DELETE FROM ${table} WHERE ${ORPHAN_CONDITION}`).run();
    });
  })();

  console.log(`削除済みの曲の残りデータを ${orphanCount} 件掃除しました。`);
}

const songTotal = db.prepare("SELECT COUNT(*) AS count FROM songs").get().count;
console.log(`SQLiteデータベース接続成功！（登録曲数: ${songTotal}曲）`);

module.exports = db;