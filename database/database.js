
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

console.log("SQLiteデータベース接続成功！");

module.exports = db;
