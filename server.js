const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const db = require("./database/database");

const app = express();
const PORT = process.env.PORT || 3000;

const PUBLIC_DIR = path.join(__dirname, "public");
const COVERS_DIR = path.join(PUBLIC_DIR, "uploads", "covers");
fs.mkdirSync(COVERS_DIR, { recursive: true });

const ALLOWED_IMAGE_MIME_TO_EXT = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
  ["image/gif", ".gif"]
]);
const MAX_COVER_BYTES = 5 * 1024 * 1024;

// JSONは通常2mbだが、カバー画像アップロード用ルートだけ大容量を許可する
app.use((req, res, next) => {
  if (req.path.match(/^\/api\/songs\/\d+\/cover$/) && req.method === "POST") {
    return express.json({ limit: "8mb" })(req, res, next);
  }
  return express.json({ limit: "2mb" })(req, res, next);
});
app.use(express.static(PUBLIC_DIR));

function resolveSafeCoverFilePath(coverImagePath) {
  if (typeof coverImagePath !== "string" || !coverImagePath.startsWith("/uploads/covers/")) {
    return null;
  }
  const relative = coverImagePath.replace(/^\/+/, "");
  const resolved = path.resolve(__dirname, "public", relative);
  if (!resolved.startsWith(COVERS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

function removeCoverFile(coverImagePath) {
  const filePath = resolveSafeCoverFilePath(coverImagePath);
  if (!filePath) return;
  fs.unlink(filePath, (err) => {
    if (err && err.code !== "ENOENT") {
      console.error("カバー画像ファイルの削除に失敗しました:", err);
    }
  });
}

// capo / my_capo 列は schema.sql で定義している（新規DBはそちらで作られる）。
// 列がない古いDBだけ、ここで追加する。列がある場合は何もしない。
const columns = db.prepare("PRAGMA table_info(songs)").all();
if (!columns.some(column => column.name === "capo")) {
  db.exec("ALTER TABLE songs ADD COLUMN capo INTEGER NOT NULL DEFAULT 0");
  console.log("データベースにカポ列を追加しました。");
}
if (!columns.some(column => column.name === "my_capo")) {
  db.exec("ALTER TABLE songs ADD COLUMN my_capo INTEGER NOT NULL DEFAULT 0");
  console.log("データベースに自分のカポ列を追加しました。");
}

// 行ごとの奏法・アルペジオ・ストローク記号列も、古いDBだけに追加する。
const lineColumns = db.prepare("PRAGMA table_info(song_lines)").all();
if (!lineColumns.some(column => column.name === "play_style")) {
  db.exec("ALTER TABLE song_lines ADD COLUMN play_style TEXT NOT NULL DEFAULT 'ストローク'");
  console.log("データベースに奏法の列を追加しました。");
}
if (!lineColumns.some(column => column.name === "arpeggio")) {
  db.exec("ALTER TABLE song_lines ADD COLUMN arpeggio TEXT NOT NULL DEFAULT ''");
  console.log("データベースにアルペジオの列を追加しました。");
}
if (!lineColumns.some(column => column.name === "stroke_pattern")) {
  db.exec("ALTER TABLE song_lines ADD COLUMN stroke_pattern TEXT NOT NULL DEFAULT ''");
  console.log("データベースに行ストロークの列を追加しました。");
}

const ALLOWED_SECTIONS = new Set(["イントロ", "アウトロ", "歌詞", "間奏"]);
const ARPEGGIO_MAX_COLUMNS = 64;
const MAX_CHORD_SHAPES = 2000;
const STROKE_TOKENS = ["⬆️", "⬇️", "⇧", "⇩", "◻︎", "✖︎", "｜"];
const STROKE_TOKEN_SET = new Set(STROKE_TOKENS);
const STROKE_TOKEN_REGEX = /(?:⬆️|⬇️|⇧|⇩|◻︎|✖︎|｜|⬆|⬇|◻|✖)/g;
const STROKE_ALIAS_MAP = new Map([
  ["⬆", "⬆️"],
  ["⬇", "⬇️"],
  ["◻", "◻︎"],
  ["✖", "✖︎"]
]);
const STROKE_MAX_TOKENS = 128;
const CHORD_NAME_REGEX = /^[A-Ga-g](?:#|b)?[a-zA-Z0-9+#/()-]*$/;
const SLOT_KEY_REGEX = /^line:\d+:(?:stroke:pos:\d+|inst:idx:\d+|arp:col:\d+)$/;
const SLOT_KEY_PREFIX = "slot:";
const ALLOWED_TECHNIQUES = new Set(["H", "P", "S"]);

function encodeSlotKey(slotKey) {
  return slotKey ? `${SLOT_KEY_PREFIX}${slotKey}` : null;
}

function decodeSlotKey(shapeName) {
  if (typeof shapeName !== "string" || !shapeName.startsWith(SLOT_KEY_PREFIX)) {
    return "";
  }
  const decoded = shapeName.slice(SLOT_KEY_PREFIX.length);
  return SLOT_KEY_REGEX.test(decoded) ? decoded : "";
}

function parseCapoValue(rawValue, fallbackValue = 0) {
  if (rawValue === undefined || rawValue === null || rawValue === "") {
    return fallbackValue;
  }
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 12) {
    return null;
  }
  return parsed;
}

function parseScrollSpeedValue(rawValue) {
  if (rawValue === undefined || rawValue === null || rawValue === "") {
    return null;
  }
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 20) {
    return null;
  }
  return parsed;
}

function normalizeSection(rawSection) {
  const value = typeof rawSection === "string" ? rawSection.trim() : "";
  return ALLOWED_SECTIONS.has(value) ? value : "歌詞";
}

// アルペジオ以外（以前の「指定なし」を含む）はストローク扱い
function normalizePlayStyle(rawStyle) {
  return rawStyle === "アルペジオ" ? "アルペジオ" : "ストローク";
}

function canonicalizeStrokeToken(rawToken) {
  if (typeof rawToken !== "string") return "";
  const trimmed = rawToken.trim();
  if (STROKE_TOKEN_SET.has(trimmed)) return trimmed;
  return STROKE_ALIAS_MAP.get(trimmed) || "";
}

function normalizeStrokeTokens(input) {
  if (input === undefined || input === null || input === "") {
    return [];
  }
  if (Array.isArray(input)) {
    return input
      .map(canonicalizeStrokeToken)
      .filter(Boolean);
  }
  if (typeof input === "string") {
    const matches = input.match(STROKE_TOKEN_REGEX) || [];
    return matches
      .map(canonicalizeStrokeToken)
      .filter(Boolean);
  }
  return null;
}

function normalizeStrokePattern(input) {
  const tokens = normalizeStrokeTokens(input);
  if (tokens === null) return null;
  if (tokens.length > STROKE_MAX_TOKENS) return null;
  return tokens.join("");
}

function isValidTechniques(techniques) {
  if (techniques === undefined) return true;
  return Array.isArray(techniques) &&
    techniques.length === 6 &&
    techniques.every(tech => tech === null || ALLOWED_TECHNIQUES.has(tech));
}

// アルペジオの1列分。notes は1弦〜6弦の順で、数字（フレット）か null。
function isValidColumn(column) {
  return Boolean(column) &&
    typeof column.chord === "string" &&
    (column.chord === "" ||
      (column.chord.length <= 12 && CHORD_NAME_REGEX.test(column.chord))) &&
    typeof column.lyric === "string" && column.lyric.length <= 100 &&
    Array.isArray(column.notes) && column.notes.length === 6 &&
    column.notes.every(note =>
      note === null || (Number.isInteger(note) && note >= 0 && note <= 24)
    ) &&
    isValidTechniques(column.techniques);
}

function normalizeColumn(column) {
  const rawTech = Array.isArray(column.techniques)
    ? column.techniques
    : [null, null, null, null, null, null];
  return {
    chord: column.chord,
    lyric: column.lyric,
    notes: [...column.notes],
    techniques: rawTech.map(tech => (ALLOWED_TECHNIQUES.has(tech) ? tech : null))
  };
}

// 保存用の文字列を返す。形式が正しくないときは null。
function serializeArpeggio(input) {
  if (input === undefined || (Array.isArray(input) && input.length === 0)) {
    return "";
  }

  const valid =
    Array.isArray(input) &&
    input.length <= ARPEGGIO_MAX_COLUMNS &&
    input.every(isValidColumn);

  return valid ? JSON.stringify(input.map(normalizeColumn)) : null;
}

// 以前の形式のデータは読み込まない
function readArpeggio(text) {
  if (!text) return [];
  try {
    const value = JSON.parse(text);
    return Array.isArray(value) && value.every(isValidColumn)
      ? value.map(normalizeColumn)
      : [];
  } catch {
    return [];
  }
}

// 曲一覧
app.get("/api/songs", (req, res) => {
  try {
    const songs = db.prepare(`
      SELECT *
      FROM songs
      ORDER BY updated_at DESC, id DESC
    `).all();

    res.json(songs);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "曲一覧を取得できませんでした。" });
  }
});

// 曲を1件取得
app.get("/api/songs/:id", (req, res) => {
  try {
    const song = db.prepare(
      "SELECT * FROM songs WHERE id = ?"
    ).get(req.params.id);

    if (!song) {
      return res.status(404).json({ error: "曲が見つかりません。" });
    }

    const lines = db.prepare(`
      SELECT * FROM song_lines
      WHERE song_id = ?
      ORDER BY sort_order ASC, id ASC
    `).all(song.id).map(row => {
      const strokeTokens = normalizeStrokeTokens(row.stroke_pattern) || [];
      return {
        ...row,
        section: normalizeSection(row.section),
        play_style: normalizePlayStyle(row.play_style),
        stroke_pattern: strokeTokens.join(""),
        stroke_tokens: strokeTokens,
        arpeggio: readArpeggio(row.arpeggio)
      };
    });

    const chords = db.prepare(`
      SELECT * FROM chord_shapes
      WHERE song_id = ?
      ORDER BY id ASC
    `).all(song.id).map(row => ({
      ...row,
      slot_key: decodeSlotKey(row.shape_name)
    }));

    const strokes = db.prepare(`
      SELECT * FROM strokes
      WHERE song_id = ?
      ORDER BY id ASC
    `).all(song.id);

    const basicStrokeTokens = normalizeStrokeTokens(song.basic_stroke) || [];

    res.json({
      ...song,
      my_capo: song.my_capo ?? song.capo ?? 0,
      basic_stroke: basicStrokeTokens.join(""),
      basic_stroke_tokens: basicStrokeTokens,
      mobile_scroll_speed: parseScrollSpeedValue(song.mobile_scroll_speed),
      pc_scroll_speed: parseScrollSpeedValue(song.pc_scroll_speed),
      lines,
      chords,
      strokes
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "曲を取得できませんでした。" });
  }
});

// 曲を新規登録
app.post("/api/songs", (req, res) => {
  try {
    const title = String(req.body.title || "").trim();
    const artist = String(req.body.artist || "").trim();
    const capo = Number(req.body.capo);
    const myCapo = parseCapoValue(req.body.my_capo, capo);

    if (!title || !artist || req.body.capo === undefined ||
        req.body.capo === "") {
      return res.status(400).json({
        error: "曲名・アーティスト名・カポをすべて入力してください。"
      });
    }

    if (!Number.isInteger(capo) || capo < 0 || capo > 12) {
      return res.status(400).json({
        error: "原曲のカポは0〜12の整数で入力してください。"
      });
    }

    if (myCapo === null) {
      return res.status(400).json({
        error: "自分のカポは0〜12の整数で入力してください。"
      });
    }

    const result = db.prepare(`
      INSERT INTO songs (title, artist, capo, my_capo)
      VALUES (?, ?, ?, ?)
    `).run(title, artist, capo, myCapo);

    const song = db.prepare(
      "SELECT * FROM songs WHERE id = ?"
    ).get(result.lastInsertRowid);

    res.status(201).json(song);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "曲を登録できませんでした。" });
  }
});

// 曲のカバー画像を保存（元ファイルが移動しても残るようプロジェクト内に複製保存）
app.post("/api/songs/:id/cover", (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "曲IDが不正です。" });
    }

    const existing = db.prepare("SELECT id, cover_image FROM songs WHERE id = ?").get(id);
    if (!existing) {
      return res.status(404).json({ error: "曲が見つかりません。" });
    }

    const dataUrl = String(req.body?.image_data || "");
    const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      return res.status(400).json({
        error: "対応している画像形式（JPEG / PNG / WebP / GIF）を選択してください。"
      });
    }

    const mimeType = match[1];
    const ext = ALLOWED_IMAGE_MIME_TO_EXT.get(mimeType);
    const buffer = Buffer.from(match[2], "base64");

    if (!ext || buffer.length === 0) {
      return res.status(400).json({ error: "画像データを読み込めませんでした。" });
    }

    if (buffer.length > MAX_COVER_BYTES) {
      return res.status(400).json({ error: "画像は5MB以下のファイルを選択してください。" });
    }

    const fileName = `song-${id}-${crypto.randomUUID()}${ext}`;
    const targetFilePath = path.join(COVERS_DIR, fileName);
    fs.writeFileSync(targetFilePath, buffer);

    const publicCoverPath = `/uploads/covers/${fileName}`;

    db.prepare(`
      UPDATE songs
      SET cover_image = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(publicCoverPath, id);

    if (existing.cover_image && existing.cover_image !== publicCoverPath) {
      removeCoverFile(existing.cover_image);
    }

    const updatedSong = db.prepare("SELECT * FROM songs WHERE id = ?").get(id);
    res.json(updatedSong);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "カバー画像を保存できませんでした。" });
  }
});

// 曲のカバー画像を取り消す（音符アイコンに戻し、保存済みファイルも削除）
app.delete("/api/songs/:id/cover", (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "曲IDが不正です。" });
    }

    const existing = db.prepare("SELECT id, cover_image FROM songs WHERE id = ?").get(id);
    if (!existing) {
      return res.status(404).json({ error: "曲が見つかりません。" });
    }

    db.prepare(`
      UPDATE songs
      SET cover_image = NULL,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(id);

    if (existing.cover_image) {
      removeCoverFile(existing.cover_image);
    }

    const updatedSong = db.prepare("SELECT * FROM songs WHERE id = ?").get(id);
    res.json(updatedSong);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "カバー画像を取り消せませんでした。" });
  }
});

// 曲情報を更新
app.put("/api/songs/:id", (req, res) => {
  try {
    const id = Number(req.params.id);
    const title = String(req.body.title || "").trim();
    const artist = String(req.body.artist || "").trim();
    const capo = Number(req.body.capo);
    const myCapo = parseCapoValue(req.body.my_capo, capo);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "IDが不正です。" });
    }

    if (!title || !artist || req.body.capo === undefined ||
        req.body.capo === "") {
      return res.status(400).json({
        error: "曲名・アーティスト名・カポをすべて入力してください。"
      });
    }

    if (!Number.isInteger(capo) || capo < 0 || capo > 12) {
      return res.status(400).json({
        error: "原曲のカポは0〜12の整数で入力してください。"
      });
    }

    if (myCapo === null) {
      return res.status(400).json({
        error: "自分のカポは0〜12の整数で入力してください。"
      });
    }

    const result = db.prepare(`
      UPDATE songs
      SET title = ?,
          artist = ?,
          capo = ?,
          my_capo = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(title, artist, capo, myCapo, id);

    if (result.changes === 0) {
      return res.status(404).json({ error: "曲が見つかりません。" });
    }

    const song = db.prepare(
      "SELECT * FROM songs WHERE id = ?"
    ).get(id);

    res.json(song);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "曲を更新できませんでした。" });
  }
});

// 押さえ方（コード図）の入力チェック
function parseChordShapes(input) {
  if (input === undefined) return { shapes: null };

  if (!Array.isArray(input)) {
    return { error: "コード図の形式が正しくありません。" };
  }

  if (input.length > MAX_CHORD_SHAPES) {
    return { error: `コード図は1曲につき${MAX_CHORD_SHAPES}個までです。` };
  }

  const seen = new Set();
  const shapes = [];

  for (const item of input) {
    const name = String(item?.chord_name ?? "").trim();
    const rawSlotKey = typeof item?.slot_key === "string" ? item.slot_key.trim() : "";
    const slotKey = SLOT_KEY_REGEX.test(rawSlotKey) ? rawSlotKey : "";
    const baseFret = Number(item?.base_fret ?? 1);
    const positions = item?.positions;
    const fingers = item?.fingers ?? [0, 0, 0, 0, 0, 0];

    const valid =
      name.length > 0 && name.length <= 12 && CHORD_NAME_REGEX.test(name) &&
      (rawSlotKey === "" || slotKey !== "") &&
      Number.isInteger(baseFret) && baseFret >= 1 && baseFret <= 20 &&
      Array.isArray(positions) && positions.length === 6 &&
      positions.every(p => Number.isInteger(p) && p >= -1 && p <= 24) &&
      Array.isArray(fingers) && fingers.length === 6 &&
      fingers.every(f => Number.isInteger(f) && f >= 0 && f <= 4);

    if (!valid) {
      return { error: "コード図の内容が正しくありません。" };
    }

    const dedupeKey = slotKey || `chord:${name}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    shapes.push({ name, slotKey, baseFret, positions, fingers });
  }

  return { shapes };
}

function parseStrokePattern(input) {
  if (input === undefined) return { stroke: null };
  if (typeof input !== "string") {
    return { error: "ストロークの形式が正しくありません。" };
  }

  const trimmed = input.trim();
  if (trimmed.length > 100) {
    return { error: "ストロークは100文字以内で入力してください。" };
  }

  const allowedRegex = /^[↓↑・\s-]*$/;
  if (!allowedRegex.test(trimmed)) {
    return { error: "ストロークには ↓ と ↑（および空白・区切り記号）を使用してください。" };
  }

  return { stroke: trimmed };
}

function parseEditorLines(body) {
  if (Array.isArray(body.lines)) {
    if (body.lines.length > 1000) {
      return { error: "行数が多すぎます。" };
    }
    const normalized = [];
    for (const item of body.lines) {
      if (!item || typeof item.content !== "string") {
        return { error: "歌詞の形式が正しくありません。" };
      }
      if (item.content.length > 2000) {
        return { error: "1行あたりの文字数が長すぎます。" };
      }
      const arpeggio = serializeArpeggio(item.arpeggio);
      if (arpeggio === null) {
        return { error: "アルペジオの形式が正しくありません。" };
      }
      const rawStroke = item.stroke_tokens ?? item.stroke_pattern ?? item.strokePattern;
      const strokePattern = normalizeStrokePattern(rawStroke);
      if (strokePattern === null) {
        return { error: "行ストロークの形式が正しくありません。" };
      }
      normalized.push({
        section: normalizeSection(item.section),
        playStyle: normalizePlayStyle(item.play_style),
        arpeggio,
        strokePattern,
        content: item.content
      });
    }
    return { lines: normalized };
  }

  if (typeof body.lyrics !== "string") {
    return { error: "歌詞の形式が正しくありません。" };
  }

  const rawLines = body.lyrics === "" ? [] : body.lyrics.split(/\r?\n/);
  return {
    lines: rawLines.map(content => ({
      section: "歌詞",
      playStyle: "ストローク",
      arpeggio: "",
      strokePattern: "",
      content
    }))
  };
}

// 曲の基本情報・歌詞・コード位置・コード図をまとめて保存
app.put("/api/songs/:id/editor", (req, res) => {
  try {
    const id = Number(req.params.id);
    const title = String(req.body.title || "").trim();
    const artist = String(req.body.artist || "").trim();
    const capo = Number(req.body.capo);
    const myCapo = parseCapoValue(req.body.my_capo, capo);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "曲IDが不正です。" });
    }

    if (!title || !artist || req.body.capo === undefined ||
        req.body.capo === "") {
      return res.status(400).json({
        error: "曲名・アーティスト名・カポを入力してください。"
      });
    }

    if (!Number.isInteger(capo) || capo < 0 || capo > 12) {
      return res.status(400).json({
        error: "原曲のカポは0〜12の整数で入力してください。"
      });
    }

    if (myCapo === null) {
      return res.status(400).json({
        error: "自分のカポは0〜12の整数で入力してください。"
      });
    }

    const rawBasicStroke = req.body.basic_stroke_tokens ?? req.body.basic_stroke;
    const basicStrokeTokens = rawBasicStroke === undefined
      ? null
      : normalizeStrokeTokens(rawBasicStroke);
    if (basicStrokeTokens === null || basicStrokeTokens.length > STROKE_MAX_TOKENS) {
      return res.status(400).json({ error: "基本ストロークの形式が正しくありません。" });
    }

    const rawMobileSpeed = req.body.mobile_scroll_speed;
    const mobileScrollSpeed = rawMobileSpeed === undefined || rawMobileSpeed === null || rawMobileSpeed === ""
      ? null
      : parseScrollSpeedValue(rawMobileSpeed);
    if (rawMobileSpeed !== undefined && rawMobileSpeed !== null && rawMobileSpeed !== "" && mobileScrollSpeed === null) {
      return res.status(400).json({ error: "スマホ版おすすめ自動スクロールは1〜20の整数で指定してください。" });
    }

    const rawPcSpeed = req.body.pc_scroll_speed;
    const pcScrollSpeed = rawPcSpeed === undefined || rawPcSpeed === null || rawPcSpeed === ""
      ? null
      : parseScrollSpeedValue(rawPcSpeed);
    if (rawPcSpeed !== undefined && rawPcSpeed !== null && rawPcSpeed !== "" && pcScrollSpeed === null) {
      return res.status(400).json({ error: "PC版おすすめ自動スクロールは1〜20の整数で指定してください。" });
    }

    const parsedLines = parseEditorLines(req.body);
    if (parsedLines.error) {
      return res.status(400).json({ error: parsedLines.error });
    }

    const parsed = parseChordShapes(req.body.chords);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }

    const parsedStroke = parseStrokePattern(req.body.stroke);
    if (parsedStroke.error) {
      return res.status(400).json({ error: parsedStroke.error });
    }

    const existing = db.prepare(
      "SELECT id, basic_stroke, mobile_scroll_speed, pc_scroll_speed FROM songs WHERE id = ?"
    ).get(id);

    if (!existing) {
      return res.status(404).json({ error: "曲が見つかりません。" });
    }

    const nextBasicStroke = basicStrokeTokens === null
      ? (existing.basic_stroke || "")
      : basicStrokeTokens.join("");
    const nextMobileSpeed = rawMobileSpeed === undefined
      ? existing.mobile_scroll_speed
      : mobileScrollSpeed;
    const nextPcSpeed = rawPcSpeed === undefined
      ? existing.pc_scroll_speed
      : pcScrollSpeed;

    const saveTransaction = db.transaction(() => {
      db.prepare(`
        UPDATE songs
        SET title = ?,
            artist = ?,
            capo = ?,
            my_capo = ?,
            basic_stroke = ?,
            mobile_scroll_speed = ?,
            pc_scroll_speed = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(title, artist, capo, myCapo, nextBasicStroke, nextMobileSpeed, nextPcSpeed, id);

      db.prepare(
        "DELETE FROM song_lines WHERE song_id = ?"
      ).run(id);

      const insertLine = db.prepare(`
        INSERT INTO song_lines
          (song_id, section, play_style, arpeggio, stroke_pattern, content, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      parsedLines.lines.forEach((line, index) => {
        insertLine.run(
          id,
          line.section,
          line.playStyle,
          line.arpeggio,
          line.strokePattern,
          line.content,
          index
        );
      });

      if (parsed.shapes !== null) {
        db.prepare(
          "DELETE FROM chord_shapes WHERE song_id = ?"
        ).run(id);

        const insertShape = db.prepare(`
          INSERT INTO chord_shapes
            (song_id, chord_name, shape_name, base_fret, positions, fingers)
          VALUES (?, ?, ?, ?, ?, ?)
        `);

        parsed.shapes.forEach(shape => {
          insertShape.run(
            id,
            shape.name,
            encodeSlotKey(shape.slotKey),
            shape.baseFret,
            JSON.stringify(shape.positions),
            JSON.stringify(shape.fingers)
          );
        });
      }

      if (parsedStroke.stroke !== null) {
        db.prepare("DELETE FROM strokes WHERE song_id = ?").run(id);
        if (parsedStroke.stroke !== "") {
          db.prepare(`
            INSERT INTO strokes (song_id, pattern)
            VALUES (?, ?)
          `).run(id, parsedStroke.stroke);
        }
      }
    });

    saveTransaction();

    res.json({ message: "曲情報・歌詞・コード図を保存しました。" });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: "保存に失敗しました。"
    });
  }
});

// 曲を削除（歌詞・コード図・ストローク・カバー画像も一緒に消す）
app.delete("/api/songs/:id", (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "曲IDが不正です。" });
    }

    const existingSong = db.prepare("SELECT cover_image FROM songs WHERE id = ?").get(id);

    const deleteTransaction = db.transaction(() => {
      db.prepare("DELETE FROM song_lines WHERE song_id = ?").run(id);
      db.prepare("DELETE FROM chord_shapes WHERE song_id = ?").run(id);
      db.prepare("DELETE FROM strokes WHERE song_id = ?").run(id);
      return db.prepare("DELETE FROM songs WHERE id = ?").run(id);
    });

    const result = deleteTransaction();

    if (result.changes === 0) {
      return res.status(404).json({ error: "曲が見つかりません。" });
    }

    if (existingSong?.cover_image) {
      removeCoverFile(existingSong.cover_image);
    }

    res.json({ message: "曲を削除しました。" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "曲を削除できませんでした。" });
  }
});

app.listen(PORT, () => {
  console.log("--------------------------------");
  console.log("My Guitar サーバー起動成功！");
  console.log("SQLiteデータベース接続済み！");
  console.log(`http://localhost:${PORT}`);
  console.log("--------------------------------");
});