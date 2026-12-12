
const express = require("express");
const path = require("path");
const db = require("./database/database");

const app = express();
const PORT = 3000;

// JSONデータを受け取れるようにする
app.use(express.json());

// publicフォルダ内のファイルを公開する
app.use(express.static(path.join(__dirname, "public")));

// サーバー起動
app.listen(PORT, () => {
    console.log("--------------------------------");
    console.log("My Guitar サーバー起動成功！");
    console.log("SQLiteデータベース接続済み！");
    console.log(`http://localhost:${PORT}`);
    console.log("--------------------------------");
});
