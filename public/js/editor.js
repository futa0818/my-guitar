document.addEventListener("DOMContentLoaded", () => {
  const params = new URLSearchParams(window.location.search);
  const songId = params.get("id");

  const form = document.getElementById("editorForm");
  const titleInput = document.getElementById("editorTitle");
  const artistInput = document.getElementById("editorArtist");
  const capoInput = document.getElementById("editorCapo");
  const myCapoInput = document.getElementById("editorMyCapo");
  const mobileScrollSpeedSelect = document.getElementById("editorMobileScrollSpeed");
  const pcScrollSpeedSelect = document.getElementById("editorPcScrollSpeed");
  const basicStrokeUndoButton = document.getElementById("basicStrokeUndoButton");
  const basicStrokeClearButton = document.getElementById("basicStrokeClearButton");
  const basicStrokeCopyButton = document.getElementById("basicStrokeCopyButton");
  const basicStrokePasteButton = document.getElementById("basicStrokePasteButton");
  const basicStrokeStrip = document.getElementById("basicStrokeStrip");
  const strokeInput = document.getElementById("editorStroke");
  const clearStrokeButton = document.getElementById("clearStrokeButton");
  const lineList = document.getElementById("lineList");
  const addSectionSelect = document.getElementById("addSectionSelect");
  const addPlayStyleSelect = document.getElementById("addPlayStyleSelect");
  const addLineButton = document.getElementById("addLineButton");
  const status = document.getElementById("editorStatus");
  const saveButton = document.getElementById("saveButton");
  const backButton = document.getElementById("backButton");

  const chordModal = document.getElementById("chordModal");
  const modeCheckboxes = Array.from(document.querySelectorAll(".chord-choice-checkbox[data-chord-mode]"));
  const customChordPanel = document.getElementById("customChordPanel");
  const usedChordPanel = document.getElementById("usedChordPanel");
  const customChord = document.getElementById("customChord");
  const customChordPreview = document.getElementById("customChordPreview");
  const usedChordDiagrams = document.getElementById("usedChordDiagrams");
  const applyChordButton = document.getElementById("applyChordButton");
  const removeChordButton = document.getElementById("removeChordButton");

  // コードの押さえ方（コード図）
  const shapeList = document.getElementById("chordShapeList");
  const shapeModal = document.getElementById("shapeModal");
  const shapeModalTitle = document.getElementById("shapeModalTitle");
  const shapeBaseFret = document.getElementById("shapeBaseFret");
  const shapePicker = document.getElementById("shapePicker");
  const applyShapeButton = document.getElementById("applyShapeButton");
  const removeShapeButton = document.getElementById("removeShapeButton");

  const SECTION_OPTIONS = ["イントロ", "歌詞", "間奏", "アウトロ"];
  // 歌詞を入力しないセクション
  const INSTRUMENTAL_SECTIONS = new Set(["イントロ", "間奏", "アウトロ"]);
  const PLAY_STYLE_OPTIONS = ["ストローク", "アルペジオ"];
  const STROKE_TOKENS = [
    { token: "⬆️", label: "アップ" },
    { token: "⬇️", label: "ダウン" },
    { token: "⇧", label: "半アップ" },
    { token: "⇩", label: "半ダウン" },
    { token: "◻︎", label: "カラピッキング" },
    { token: "✖︎", label: "ミュート" },
    { token: "｜", label: "区切り" }
  ];
  const STROKE_TOKEN_SET = new Set(STROKE_TOKENS.map(item => item.token));
  const STROKE_TOKEN_REGEX = /(?:⬆️|⬇️|⇧|⇩|◻︎|✖︎|｜|⬆|⬇|◻|✖)/g;
  const STROKE_ALIAS_MAP = new Map([
    ["⬆", "⬆️"],
    ["⬇", "⬇️"],
    ["◻", "◻︎"],
    ["✖", "✖︎"]
  ]);
  const TECHNIQUE_OPTIONS = ["", "H", "P", "S"];
  const ARPEGGIO_DEFAULT_COLUMNS = 8;
  const ARPEGGIO_COLUMNS_PER_CHORD = 4;
  const ARPEGGIO_MAX_COLUMNS = 64;
  const ARPEGGIO_NARROW_WIDTH = 48;
  const MAX_FRET = 24;

  let basicStrokeTokens = [];
  // アプリ内コピペ用の一時保存
  let copiedStrokeTokens = [];
  let lines = [];
  // コード選択画面の対象
  let activeTarget = null;
  // 選択中の選び方（"custom" | "used" | ""）
  let activeChordMode = "";
  // 「この曲で使われているコードから選ぶ」の候補と、1つだけ選べる選択キー
  let modalUsedArrangements = [];
  let selectedUsedArrangementKey = "";
  let isDirty = false;
  let isSaving = false;

  // スロットごとの押さえ方（slotKey → { chord_name, slot_key, base_fret, positions, fingers }）
  const shapes = new Map();
  // 編集中の押さえ方（{ slotKey, name, base_fret, positions, fingers }）
  let shapeEditing = null;

  function makeStrokeSlotKey(lineIndex, position) {
    return `line:${lineIndex}:stroke:pos:${position}`;
  }

  function makeInstrumentalSlotKey(lineIndex, chordIndex) {
    return `line:${lineIndex}:inst:idx:${chordIndex}`;
  }

  function makeArpeggioSlotKey(lineIndex, colIndex) {
    return `line:${lineIndex}:arp:col:${colIndex}`;
  }

  function canonicalizeStrokeToken(rawToken) {
    if (typeof rawToken !== "string") return "";
    const trimmed = rawToken.trim();
    if (STROKE_TOKEN_SET.has(trimmed)) return trimmed;
    return STROKE_ALIAS_MAP.get(trimmed) || "";
  }

  function normalizeStrokeTokens(rawTokens) {
    if (Array.isArray(rawTokens)) {
      return rawTokens
        .map(canonicalizeStrokeToken)
        .filter(Boolean);
    }
    if (typeof rawTokens === "string") {
      const matches = rawTokens.match(STROKE_TOKEN_REGEX) || [];
      return matches
        .map(canonicalizeStrokeToken)
        .filter(Boolean);
    }
    return [];
  }

  function copyStrokeTokens(tokens, label = "ストローク") {
    const normalized = normalizeStrokeTokens(tokens);
    if (normalized.length === 0) return;

    copiedStrokeTokens = [...normalized];
    status.textContent = `${label}をコピーしました（${copiedStrokeTokens.length}個）`;

    renderBasicStrokeEditor();
    renderLines();
  }

  function renderBasicStrokeEditor() {
    if (!basicStrokeStrip) return;
    basicStrokeTokens = normalizeStrokeTokens(basicStrokeTokens);

    if (basicStrokeUndoButton) {
      basicStrokeUndoButton.disabled = basicStrokeTokens.length === 0;
    }
    if (basicStrokeClearButton) {
      basicStrokeClearButton.disabled = basicStrokeTokens.length === 0;
    }
    if (basicStrokeCopyButton) {
      basicStrokeCopyButton.disabled = basicStrokeTokens.length === 0;
    }
    if (basicStrokePasteButton) {
      basicStrokePasteButton.disabled = copiedStrokeTokens.length === 0;
      basicStrokePasteButton.title = copiedStrokeTokens.length > 0
        ? `コピーしたストローク（${copiedStrokeTokens.length}個）を追加して貼り付け`
        : "先にストロークをコピーしてください";
    }

    basicStrokeStrip.replaceChildren();

    if (basicStrokeTokens.length === 0) {
      const placeholder = document.createElement("span");
      placeholder.className = "inst-stroke-placeholder";
      placeholder.textContent = "上のボタンで基本ストローク記号を並べてください";
      basicStrokeStrip.appendChild(placeholder);
      return;
    }

    basicStrokeTokens.forEach((token, tokenIdx) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "inst-stroke-token";
      chip.textContent = token;
      chip.title = `${tokenIdx + 1}番目の記号を削除`;
      chip.addEventListener("click", () => {
        basicStrokeTokens.splice(tokenIdx, 1);
        markDirty();
        renderBasicStrokeEditor();
      });
      basicStrokeStrip.appendChild(chip);
    });
  }

  function buildDefaultShapeForChord(chordName, slotKey = "") {
    const preset = ChordLibrary.lookup(chordName);
    const normalized = preset
      ? ChordDiagram.normalizeShape(preset)
      : {
          chord_name: chordName,
          base_fret: 1,
          positions: [-1, -1, -1, -1, -1, -1],
          fingers: [0, 0, 0, 0, 0, 0]
        };

    return {
      chord_name: chordName,
      display_name: chordName,
      slot_key: slotKey,
      base_fret: normalized.base_fret,
      positions: [...normalized.positions],
      fingers: [...normalized.fingers]
    };
  }

  function ensureSlotShape(slotKey, chordName, fallbackShape = null) {
    if (!slotKey || !chordName) return null;
    const existing = shapes.get(slotKey);
    if (existing && existing.chord_name === chordName && !fallbackShape) {
      return existing;
    }

    const base = fallbackShape && fallbackShape.chord_name === chordName
      ? ChordDiagram.normalizeShape({ ...fallbackShape, chord_name: chordName, slot_key: slotKey })
      : buildDefaultShapeForChord(chordName, slotKey);

    shapes.set(slotKey, {
      ...base,
      chord_name: chordName,
      display_name: chordName,
      slot_key: slotKey
    });
    return shapes.get(slotKey);
  }

  function collectActiveSlotEntries() {
    const entries = [];

    lines.forEach((line, lineIndex) => {
      const style = normalizePlayStyle(line.playStyle);
      const instrumental = isInstrumental(line.section);

      if (style === "アルペジオ") {
        line.arpeggio.forEach((column, colIndex) => {
          if (!column.chord) return;
          const slotKey = makeArpeggioSlotKey(lineIndex, colIndex);
          const shape = ensureSlotShape(slotKey, column.chord);
          entries.push({
            slotKey,
            chordName: column.chord,
            label: `${lineIndex + 1}行目 ${colIndex + 1}列目（${column.chord}）`,
            shape
          });
        });
      } else if (instrumental) {
        const sorted = [...line.chords].sort((a, b) => a.position - b.position);
        sorted.forEach((chord, idx) => {
          const slotKey = makeInstrumentalSlotKey(lineIndex, idx);
          const shape = ensureSlotShape(slotKey, chord.name);
          entries.push({
            slotKey,
            chordName: chord.name,
            label: `${lineIndex + 1}行目 ${idx + 1}番目（${chord.name}）`,
            shape
          });
        });
      } else {
        const sorted = [...line.chords].sort((a, b) => a.position - b.position);
        sorted.forEach(chord => {
          const slotKey = makeStrokeSlotKey(lineIndex, chord.position);
          const shape = ensureSlotShape(slotKey, chord.name);
          entries.push({
            slotKey,
            chordName: chord.name,
            label: `${lineIndex + 1}行目 ${chord.position + 1}文字目（${chord.name}）`,
            shape
          });
        });
      }
    });

    return entries;
  }

  // 曲内で使われているコード（コード名＋押さえ方）を重複なしで収集する
  function collectUniqueSongArrangements() {
    const activeEntries = collectActiveSlotEntries();
    const byKey = new Map();
    const countByChordName = new Map();

    activeEntries.forEach(entry => {
      const shape = entry.shape || buildDefaultShapeForChord(entry.chordName, entry.slotKey);
      const key = JSON.stringify({
        chord: entry.chordName,
        base_fret: shape.base_fret,
        positions: shape.positions,
        fingers: shape.fingers
      });

      if (!byKey.has(key)) {
        const variantNumber = (countByChordName.get(entry.chordName) || 0) + 1;
        countByChordName.set(entry.chordName, variantNumber);
        byKey.set(key, {
          key,
          chordName: entry.chordName,
          variantNumber,
          shape: {
            chord_name: entry.chordName,
            display_name: entry.chordName,
            slot_key: "",
            base_fret: shape.base_fret,
            positions: [...shape.positions],
            fingers: [...shape.fingers]
          }
        });
      }
    });

    return Array.from(byKey.values()).map(item => {
      const totalVariants = countByChordName.get(item.chordName) || 1;
      const fretBadge = item.shape.base_fret > 1 ? `${item.shape.base_fret}fr` : "";
      const variantLabel = totalVariants > 1
        ? `型${item.variantNumber}${fretBadge ? `・${fretBadge}` : ""}`
        : fretBadge;

      return {
        ...item,
        variantLabel,
        caption: variantLabel ? `${item.chordName}（${variantLabel}）` : item.chordName
      };
    });
  }

  function normalizeSection(rawSection) {
    const value = typeof rawSection === "string" ? rawSection.trim() : "";
    return SECTION_OPTIONS.includes(value) ? value : "歌詞";
  }

  function isInstrumental(section) {
    return INSTRUMENTAL_SECTIONS.has(normalizeSection(section));
  }

  // アルペジオ以外はストローク扱い
  function normalizePlayStyle(rawStyle) {
    return rawStyle === "アルペジオ" ? "アルペジオ" : "ストローク";
  }

  function normalizeTechnique(rawTech) {
    return rawTech === "H" || rawTech === "P" || rawTech === "S" ? rawTech : "";
  }

  function normalizeTechniquesArray(rawTechniques) {
    if (!Array.isArray(rawTechniques)) {
      return [null, null, null, null, null, null];
    }
    return Array.from({ length: 6 }, (_, i) => {
      const tech = normalizeTechnique(rawTechniques[i]);
      return tech || null;
    });
  }

  // notes は1弦〜6弦の順（数字はフレット、null は弾かない）
  // techniques は列ごとの奏法配列（先頭要素 techniques[0] を「この列と次の列の間」のH/P/Sとして扱う）
  function createColumn(chord = "", lyric = "") {
    return {
      chord,
      lyric,
      notes: [null, null, null, null, null, null],
      techniques: [null, null, null, null, null, null]
    };
  }

  function createEmptyColumns() {
    return Array.from({ length: ARPEGGIO_DEFAULT_COLUMNS }, () => createColumn());
  }

  function copyColumns(columns) {
    return Array.isArray(columns)
      ? columns.map(column => ({
          chord: column.chord,
          lyric: column.lyric,
          notes: [...column.notes],
          techniques: normalizeTechniquesArray(column.techniques)
        }))
      : [];
  }

  function createLine(section = "歌詞", playStyle = "ストローク") {
    const style = normalizePlayStyle(playStyle);
    return {
      section: normalizeSection(section),
      playStyle: style,
      arpeggio: style === "アルペジオ" ? createEmptyColumns() : [],
      strokeTokens: [],
      text: "",
      chords: []
    };
  }

  function syncSaveButtonState() {
    if (isSaving) {
      saveButton.disabled = true;
      saveButton.textContent = "保存中...";
      return;
    }
    saveButton.disabled = false;
    saveButton.textContent = isDirty ? "保存する" : "弾き語る";
  }

  function markDirty() {
    isDirty = true;
    status.textContent = "未保存の変更があります";
    syncSaveButtonState();
  }

  function clearDirty() {
    isDirty = false;
    syncSaveButtonState();
  }

  if (!songId || !/^\d+$/.test(songId) || Number(songId) <= 0) {
    alert("曲が指定されていません。");
    location.href = "/";
    return;
  }

  window.addEventListener("beforeunload", event => {
    if (!isDirty || isSaving) return;
    event.preventDefault();
    event.returnValue = "";
  });

  backButton.addEventListener("click", () => {
    if (isDirty && !confirm("未保存の変更があります。ホームに戻りますか？")) {
      return;
    }
    isDirty = false;
    location.href = "/";
  });

  [titleInput, artistInput, capoInput, myCapoInput, strokeInput].forEach(input => {
    if (!input) return;
    input.addEventListener("input", () => {
      markDirty();
    });
  });

  [mobileScrollSpeedSelect, pcScrollSpeedSelect].forEach(select => {
    if (!select) return;
    select.addEventListener("change", () => {
      markDirty();
    });
  });

  document.querySelectorAll("[data-basic-stroke-token]").forEach(button => {
    button.addEventListener("click", () => {
      const canonical = canonicalizeStrokeToken(button.dataset.basicStrokeToken);
      if (!canonical) return;
      basicStrokeTokens.push(canonical);
      markDirty();
      renderBasicStrokeEditor();
    });
  });

  if (basicStrokeUndoButton) {
    basicStrokeUndoButton.addEventListener("click", () => {
      if (basicStrokeTokens.length === 0) return;
      basicStrokeTokens.pop();
      markDirty();
      renderBasicStrokeEditor();
    });
  }

  if (basicStrokeClearButton) {
    basicStrokeClearButton.addEventListener("click", () => {
      if (basicStrokeTokens.length === 0) return;
      basicStrokeTokens = [];
      markDirty();
      renderBasicStrokeEditor();
    });
  }

  if (basicStrokeCopyButton) {
    basicStrokeCopyButton.addEventListener("click", () => {
      copyStrokeTokens(basicStrokeTokens, "基本ストローク");
    });
  }

  if (basicStrokePasteButton) {
    basicStrokePasteButton.addEventListener("click", () => {
      if (copiedStrokeTokens.length === 0) return;
      basicStrokeTokens = [...basicStrokeTokens, ...copiedStrokeTokens];
      markDirty();
      renderBasicStrokeEditor();
      status.textContent = "基本ストロークに追加して貼り付けました（未保存）";
    });
  }

  document.querySelectorAll(".stroke-chip[data-token]").forEach(button => {
    button.addEventListener("click", () => {
      if (!strokeInput) return;
      const token = button.dataset.token;
      const current = strokeInput.value;
      strokeInput.value = current ? `${current}${token}` : token;
      markDirty();
      strokeInput.focus();
    });
  });

  if (clearStrokeButton && strokeInput) {
    clearStrokeButton.addEventListener("click", () => {
      if (!strokeInput.value) return;
      strokeInput.value = "";
      markDirty();
    });
  }

  // コード名の基準（ここ1か所だけ。server.js の CHORD_NAME_REGEX と同じ形）
  const CHORD_NAME_PATTERN = "[A-Ga-g](?:#|b)?[a-zA-Z0-9+#/()-]*";
  const CHORD_NAME_REGEX = new RegExp(`^${CHORD_NAME_PATTERN}$`);

  // コード記法を解析して、歌詞とコード位置に分ける
  function parseLine(content, section = "歌詞", playStyle = "ストローク", arpeggio = [], rawStroke = "") {
    const regex = new RegExp(`\\[(${CHORD_NAME_PATTERN})\\]`, "g");

    const chords = [];
    let text = "";
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(content)) !== null) {
      const before = content.slice(lastIndex, match.index);
      text += before;

      chords.push({
        position: Array.from(text).length,
        name: match[1]
      });

      lastIndex = regex.lastIndex;
    }

    text += content.slice(lastIndex);

    const line = {
      section: normalizeSection(section),
      playStyle: normalizePlayStyle(playStyle),
      arpeggio: copyColumns(arpeggio),
      strokeTokens: normalizeStrokeTokens(rawStroke),
      text,
      chords
    };

    if (line.playStyle === "アルペジオ" && line.arpeggio.length === 0) {
      line.arpeggio = columnsFromLine(line);
    }

    return line;
  }

  // コード位置を含む保存用テキストに戻す
  function serializeLine(line) {
    const chars = Array.from(line.text);
    const chordMap = new Map();

    line.chords.forEach(chord => {
      if (!chordMap.has(chord.position)) {
        chordMap.set(chord.position, []);
      }
      chordMap.get(chord.position).push(chord.name);
    });

    let result = "";

    for (let i = 0; i <= chars.length; i++) {
      const names = chordMap.get(i) || [];
      names.forEach(name => {
        result += `[${name}]`;
      });

      if (i < chars.length) {
        result += chars[i];
      }
    }

    return result;
  }

  // ストロークの歌詞とコードを、アルペジオの列に変換する
  function columnsFromLine(line) {
    const chars = Array.from(line.text);
    const chords = [...line.chords].sort((a, b) => a.position - b.position);
    const segments = [];

    const firstPosition = chords.length > 0 ? chords[0].position : chars.length;
    if (firstPosition > 0) {
      segments.push({ chord: "", lyric: chars.slice(0, firstPosition).join("") });
    }

    chords.forEach((chord, i) => {
      const end = i + 1 < chords.length ? chords[i + 1].position : chars.length;
      segments.push({
        chord: chord.name,
        lyric: chars.slice(chord.position, end).join("")
      });
    });

    if (segments.length === 0) return createEmptyColumns();

    const perChord = Math.max(1, Math.min(
      ARPEGGIO_COLUMNS_PER_CHORD,
      Math.floor(ARPEGGIO_MAX_COLUMNS / segments.length)
    ));
    const columns = [];

    segments.forEach(segment => {
      columns.push(createColumn(segment.chord, segment.lyric));
      for (let i = 1; i < perChord; i++) columns.push(createColumn());
    });

    while (columns.length < ARPEGGIO_DEFAULT_COLUMNS) columns.push(createColumn());

    return columns;
  }

  // アルペジオの列から、歌詞とコード位置を作る
  function deriveFromColumns(columns) {
    let text = "";
    const chords = [];

    columns.forEach((column, index) => {
      if (!column.chord && index !== 0) return;

      if (column.chord) {
        chords.push({ position: Array.from(text).length, name: column.chord });
      }

      let lyric = column.lyric;
      // 歌詞が空のコードが続くと位置が重なるので、空白を1つ入れる
      if (column.chord && !lyric && columns.slice(index + 1).some(next => next.chord)) {
        lyric = " ";
      }
      text += lyric;
    });

    return { text, chords };
  }

  function findChordAt(line, index) {
    return line.chords.find(chord => chord.position === index);
  }

  function captureScrollPositions() {
    const map = new Map();
    lineList.querySelectorAll(".lyric-line").forEach(wrapper => {
      const idx = Number(wrapper.dataset.lineIndex);
      const scrollEl = wrapper.querySelector(".line-scroll");
      if (!Number.isNaN(idx) && scrollEl) {
        map.set(idx, scrollEl.scrollLeft);
      }
    });
    return map;
  }

  function restoreScrollPositions(scrollMap) {
    if (!scrollMap || scrollMap.size === 0) return;
    lineList.querySelectorAll(".lyric-line").forEach(wrapper => {
      const idx = Number(wrapper.dataset.lineIndex);
      const scrollEl = wrapper.querySelector(".line-scroll");
      if (!Number.isNaN(idx) && scrollEl && scrollMap.has(idx)) {
        scrollEl.scrollLeft = scrollMap.get(idx);
      }
    });
  }

  // ==============================
  // コード図
  // ==============================

  function createDiagramItem(slotKey, chordName, labelText) {
    const shape = shapes.get(slotKey);

    const item = document.createElement("button");
    item.type = "button";
    item.addEventListener("click", () => openShapeEditor(slotKey, chordName, labelText));

    if (shape && window.ChordDiagram && typeof ChordDiagram.render === "function") {
      item.className = "diagram-item";
      item.title = `${labelText}の押さえ方を編集`;
      item.appendChild(ChordDiagram.render({
        ...shape,
        chord_name: chordName,
        display_name: chordName
      }));
    } else {
      item.className = "diagram-item diagram-missing";
      item.title = `${labelText}の押さえ方を登録`;

      const label = document.createElement("strong");
      label.textContent = chordName;

      const note = document.createElement("span");
      note.textContent = "＋ 登録";

      item.append(label, note);
    }

    return item;
  }

  function createAboveChordDiagram(slotKey, chordName, labelText = chordName) {
    const shape = shapes.get(slotKey);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "token-above-diagram";
    btn.title = `${labelText}の押さえ方を編集`;
    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      openShapeEditor(slotKey, chordName, labelText);
    });

    if (shape && window.ChordDiagram && typeof ChordDiagram.render === "function") {
      btn.appendChild(ChordDiagram.render({
        ...shape,
        chord_name: chordName,
        display_name: chordName
      }));
    } else {
      btn.classList.add("is-missing");
      btn.textContent = "＋図";
    }

    return btn;
  }

  function renderShapeList() {
    if (!shapeList) return;
    shapeList.replaceChildren();

    const activeEntries = collectActiveSlotEntries();

    if (activeEntries.length === 0) {
      const empty = document.createElement("p");
      empty.className = "shape-empty";
      empty.textContent = "歌詞にコードを追加すると、ここに表示されます。";
      shapeList.appendChild(empty);
      return;
    }

    activeEntries.forEach(entry => {
      shapeList.appendChild(createDiagramItem(entry.slotKey, entry.chordName, entry.label));
    });
  }

  function openShapeEditor(slotKey, chordName, labelText = chordName) {
    const existing = shapes.get(slotKey);
    const source = existing || ChordLibrary.lookup(chordName);

    shapeEditing = {
      slotKey,
      name: chordName,
      labelText,
      base_fret: source ? source.base_fret : 1,
      positions: source ? [...source.positions] : [-1, -1, -1, -1, -1, -1],
      fingers: source ? [...source.fingers] : [0, 0, 0, 0, 0, 0]
    };

    shapeModalTitle.textContent = `${labelText} の押さえ方`;
    shapeBaseFret.value = shapeEditing.base_fret;
    removeShapeButton.hidden = !existing;

    renderShapePicker();
    shapeModal.hidden = false;
  }

  function closeShapeEditor() {
    shapeModal.hidden = true;
    shapeEditing = null;
  }

  // 反時計回り90度回転：上→下＝1弦→6弦、左→右＝×/○ → 1〜5フレット
  // positions / fingers は配列 index 0=6弦 .. 5=1弦
  function renderShapePicker() {
    if (!shapeEditing) return;

    const { base_fret, positions, fingers } = shapeEditing;

    shapePicker.replaceChildren();
    shapePicker.classList.toggle("is-nut", base_fret === 1);

    for (let row = 0; row < ChordDiagram.STRING_COUNT; row++) {
      const s = ChordDiagram.STRING_COUNT - 1 - row; // 0=1弦 .. 5=6弦
      const stringNumber = s + 1;                   // 1弦 .. 6弦
      const stringLabel = `${stringNumber}弦`;

      const marker = document.createElement("button");
      marker.type = "button";
      marker.className = "shape-marker";
      marker.title = `${stringLabel}：クリックで ×／○ を切り替え`;
      marker.textContent = positions[s] === -1 ? "×" : positions[s] === 0 ? "○" : "";

      marker.addEventListener("click", () => {
        positions[s] = positions[s] === -1 ? 0 : -1;
        fingers[s] = 0;
        renderShapePicker();
      });

      shapePicker.appendChild(marker);

      for (let f = 0; f < ChordDiagram.FRET_COUNT; f++) {
        const fret = base_fret + f;

        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "shape-cell";
        cell.title = `${stringLabel} ${fret}フレット`;

        if (positions[s] === fret) {
          const dot = document.createElement("span");
          dot.className = "shape-dot";
          dot.textContent = fingers[s] > 0 ? String(fingers[s]) : "";
          cell.appendChild(dot);
        }

        cell.addEventListener("click", () => {
          if (positions[s] !== fret) {
            positions[s] = fret;
            fingers[s] = 0;
          } else if (fingers[s] < 4) {
            fingers[s] += 1;
          } else {
            positions[s] = 0;
            fingers[s] = 0;
          }
          renderShapePicker();
        });

        shapePicker.appendChild(cell);
      }
    }
  }

  // 1文字＝1ブロック（上にコード図、その下にコード名/＋、一番下に文字）を縦セットにして並べる
  function renderTokenStrip(line, lineIndex, tokenStrip) {
    tokenStrip.replaceChildren();

    const chars = Array.from(line.text);

    for (let i = 0; i <= chars.length; i++) {
      const unit = document.createElement("div");
      unit.className = "token-unit";

      const chordBox = document.createElement("div");
      chordBox.className = "token-chord-box";

      const button = document.createElement("button");
      button.type = "button";
      button.className = "character-chord-button";

      const chord = findChordAt(line, i);

      if (chord) {
        const slotKey = makeStrokeSlotKey(lineIndex, i);
        ensureSlotShape(slotKey, chord.name);
        chordBox.appendChild(createAboveChordDiagram(
          slotKey,
          chord.name,
          `${lineIndex + 1}行目 ${i + 1}文字目（${chord.name}）`
        ));
        button.textContent = chord.name;
        button.classList.add("has-chord");
        button.title = `${chord.name}を変更・削除`;
      } else {
        button.textContent = "+";
        button.title = i === chars.length
          ? "行末にコードを追加"
          : `「${chars[i]}」の前にコードを追加`;
      }

      button.addEventListener("click", () => {
        openStrokeChordPicker(line, lineIndex, i);
      });

      chordBox.appendChild(button);

      const charBox = document.createElement("div");
      charBox.className = "token-char-box";

      if (i < chars.length) {
        charBox.textContent = chars[i] === " " ? "␣" : chars[i];
        if (chars[i] === " ") {
          charBox.classList.add("is-end");
          charBox.title = "半角スペース";
        }
      } else {
        charBox.textContent = "end";
        charBox.classList.add("is-end");
      }

      unit.append(chordBox, charBox);
      tokenStrip.appendChild(unit);
    }
  }

  // ==============================
  // 歌詞がないストロークの編集（コードのすぐ上にボタン入力でストローク記号を並べる）
  // ==============================

  function sortedChordNames(line) {
    return [...line.chords]
      .sort((a, b) => a.position - b.position)
      .map(chord => chord.name);
  }

  // 保存形式を変えないために、コードの間に空白を1つずつ入れる
  function setChordSequence(line, names) {
    line.text = " ".repeat(Math.max(0, names.length - 1));
    line.chords = names.map((name, position) => ({ position, name }));
  }

  function openInstrumentalChordPicker(line, lineIndex, index) {
    const names = sortedChordNames(line);
    const slotKey = makeInstrumentalSlotKey(lineIndex, index);

    openChordPicker(
      names[index] || "",
      (name, chosenShape = null) => {
        names[index] = name;
        setChordSequence(line, names);
        ensureSlotShape(slotKey, name, chosenShape);
      },
      () => {
        const afterPairs = [];
        for (let i = index + 1; i < names.length; i++) {
          afterPairs.push({
            oldKey: makeInstrumentalSlotKey(lineIndex, i),
            newKey: makeInstrumentalSlotKey(lineIndex, i - 1),
            chordName: names[i]
          });
        }
        names.splice(index, 1);
        setChordSequence(line, names);
        shapes.delete(slotKey);
        afterPairs.forEach(pair => {
          const prev = shapes.get(pair.oldKey);
          shapes.delete(pair.oldKey);
          if (prev && prev.chord_name === pair.chordName) {
            shapes.set(pair.newKey, { ...prev, slot_key: pair.newKey });
          }
        });
      }
    );
  }

  function createInstrumentalStrokeEditor(line, lineIndex) {
    line.strokeTokens = normalizeStrokeTokens(line.strokeTokens);

    const wrapper = document.createElement("div");
    wrapper.className = "inst-stroke-editor";

    // ボタンで記号を並べるパレット
    const palette = document.createElement("div");
    palette.className = "inst-stroke-palette";

    STROKE_TOKENS.forEach(({ token, label }) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "inst-stroke-btn";
      btn.textContent = `${token} ${label}`;
      btn.title = `${label}を追加`;
      btn.addEventListener("click", () => {
        line.strokeTokens.push(token);
        markDirty();
        renderLines();
      });
      palette.appendChild(btn);
    });

    const backspaceBtn = document.createElement("button");
    backspaceBtn.type = "button";
    backspaceBtn.className = "inst-stroke-util-btn";
    backspaceBtn.textContent = "1つ戻す";
    backspaceBtn.disabled = line.strokeTokens.length === 0;
    backspaceBtn.addEventListener("click", () => {
      if (line.strokeTokens.length === 0) return;
      line.strokeTokens.pop();
      markDirty();
      renderLines();
    });

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "inst-stroke-util-btn";
    clearBtn.textContent = "クリア";
    clearBtn.disabled = line.strokeTokens.length === 0;
    clearBtn.addEventListener("click", () => {
      if (line.strokeTokens.length === 0) return;
      line.strokeTokens = [];
      markDirty();
      renderLines();
    });

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "inst-stroke-util-btn inst-stroke-copy-btn";
    copyBtn.textContent = "コピー";
    copyBtn.disabled = line.strokeTokens.length === 0;
    copyBtn.title = "この行のストロークをコピー";
    copyBtn.addEventListener("click", () => {
      copyStrokeTokens(line.strokeTokens, `${lineIndex + 1}行目のストローク`);
    });

    const pasteBtn = document.createElement("button");
    pasteBtn.type = "button";
    pasteBtn.className = "inst-stroke-util-btn inst-stroke-paste-btn";
    pasteBtn.textContent = "貼り付け";
    pasteBtn.disabled = copiedStrokeTokens.length === 0;
    pasteBtn.title = copiedStrokeTokens.length > 0
      ? `コピーしたストローク（${copiedStrokeTokens.length}個）を追加して貼り付け`
      : "先にストロークをコピーしてください";
    pasteBtn.addEventListener("click", () => {
      if (copiedStrokeTokens.length === 0) return;
      line.strokeTokens = [...line.strokeTokens, ...copiedStrokeTokens];
      markDirty();
      renderLines();
      status.textContent = `${lineIndex + 1}行目にストロークを追加して貼り付けました（未保存）`;
    });

    palette.append(backspaceBtn, clearBtn, copyBtn, pasteBtn);

    const scroll = document.createElement("div");
    scroll.className = "line-scroll";

    const content = document.createElement("div");
    content.className = "line-content";

    // コード譜のすぐ上に並べるストローク記号列
    const strokeStrip = document.createElement("div");
    strokeStrip.className = "inst-stroke-strip";

    if (line.strokeTokens.length === 0) {
      const placeholder = document.createElement("span");
      placeholder.className = "inst-stroke-placeholder";
      placeholder.textContent = "上のボタンでストローク記号を並べてください";
      strokeStrip.appendChild(placeholder);
    } else {
      line.strokeTokens.forEach((token, tokenIdx) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "inst-stroke-token";
        chip.textContent = token;
        chip.title = `${tokenIdx + 1}番目の記号を削除`;
        chip.addEventListener("click", () => {
          line.strokeTokens.splice(tokenIdx, 1);
          markDirty();
          renderLines();
        });
        strokeStrip.appendChild(chip);
      });
    }

    const tokenStrip = document.createElement("div");
    tokenStrip.className = "line-token-strip";

    const names = sortedChordNames(line);

    // 最後の1つは追加用の＋ボタン
    for (let i = 0; i <= names.length; i++) {
      const unit = document.createElement("div");
      unit.className = "token-unit";
      unit.style.padding = "0 4px";

      const chordBox = document.createElement("div");
      chordBox.className = "token-chord-box";

      const button = document.createElement("button");
      button.type = "button";
      button.className = "character-chord-button";

      if (i < names.length) {
        const slotKey = makeInstrumentalSlotKey(lineIndex, i);
        ensureSlotShape(slotKey, names[i]);
        chordBox.appendChild(createAboveChordDiagram(
          slotKey,
          names[i],
          `${lineIndex + 1}行目 ${i + 1}番目（${names[i]}）`
        ));
        button.textContent = names[i];
        button.classList.add("has-chord");
        button.title = `${names[i]}を変更・削除`;
      } else {
        button.textContent = "+";
        button.title = "コードを追加";
      }

      button.addEventListener("click", () => openInstrumentalChordPicker(line, lineIndex, i));

      chordBox.appendChild(button);
      unit.appendChild(chordBox);
      tokenStrip.appendChild(unit);
    }

    content.append(strokeStrip, tokenStrip);
    scroll.appendChild(content);
    wrapper.append(palette, scroll);

    return wrapper;
  }

  // ==============================
  // アルペジオの編集（上が1弦、下が6弦。左の列から順に弾く）
  // ==============================

  function createSmallButton(text, title, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "line-action-button";
    button.textContent = text;
    button.title = title;
    button.addEventListener("click", onClick);
    return button;
  }

  // その列で使うコード（なければ左側の列のコード）
  function chordForColumn(columns, index) {
    for (let i = index; i >= 0; i--) {
      if (columns[i].chord) return columns[i].chord;
    }
    return "";
  }

  // その列で使うコードのスロットキー
  function slotKeyForColumn(lineIndex, columns, index) {
    for (let i = index; i >= 0; i--) {
      if (columns[i].chord) return makeArpeggioSlotKey(lineIndex, i);
    }
    return "";
  }

  // コードの押さえ方から、その弦の最初の数字を決める
  function defaultFret(slotKey, chordName, stringNumber) {
    if (!chordName) return null;

    let shape = slotKey ? shapes.get(slotKey) : null;
    if (!shape) {
      const preset = ChordLibrary.lookup(chordName);
      if (preset) shape = ChordDiagram.normalizeShape(preset);
    }
    if (!shape) return null;

    // positions は6弦→1弦の順
    const fret = shape.positions[6 - stringNumber];
    return fret >= 0 ? fret : null;
  }

  // その列より左で、歌詞欄を持っている列の番号
  function segmentStartBefore(columns, index) {
    for (let i = index - 1; i > 0; i--) {
      if (columns[i].chord) return i;
    }
    return 0;
  }

  function preventEnterSubmit(input) {
    input.addEventListener("keydown", event => {
      if (event.key === "Enter") event.preventDefault();
    });
  }

  function createNoteInput(lineIndex, columns, columnIndex, stringNumber) {
    const column = columns[columnIndex];
    const noteIndex = stringNumber - 1;

    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "numeric";
    input.autocomplete = "off";
    input.className = "arp-note";
    input.ariaLabel = `${columnIndex + 1}列目 ${stringNumber}弦`;
    input.value = column.notes[noteIndex] === null ? "" : String(column.notes[noteIndex]);
    input.classList.toggle("has-value", input.value !== "");

    function update() {
      // 全角数字も受け付ける
      let digits = input.value.normalize("NFKC").replace(/[^0-9]/g, "").slice(0, 2);
      if (Number(digits) > MAX_FRET) digits = digits.slice(0, 1);
      if (input.value !== digits) input.value = digits;

      column.notes[noteIndex] = digits === "" ? null : Number(digits);
      input.classList.toggle("has-value", digits !== "");
      markDirty();
    }

    input.addEventListener("click", () => {
      if (input.value === "") {
        const chordName = chordForColumn(columns, columnIndex);
        const slotKey = slotKeyForColumn(lineIndex, columns, columnIndex);
        const fret = defaultFret(slotKey, chordName, stringNumber);
        if (fret !== null) {
          input.value = String(fret);
          update();
        }
      }
      input.select();
    });

    input.addEventListener("input", event => {
      if (!event.isComposing) update();
    });
    input.addEventListener("compositionend", update);
    preventEnterSubmit(input);

    return input;
  }

  // 列と列の「間（gapIndex = 0 .. columns.length - 2）」に置く H/P/S セレクト
  function createGapTechniqueSelect(columns, gapIndex) {
    const column = columns[gapIndex];
    const techniques = normalizeTechniquesArray(column.techniques);
    column.techniques = techniques;

    const select = document.createElement("select");
    select.className = "arp-tech-select";
    select.ariaLabel = `${gapIndex + 1}列目と${gapIndex + 2}列目の間の奏法（H/P/S）`;
    select.title = `${gapIndex + 1}〜${gapIndex + 2}列目の間：奏法を選択（H: ハンマリング / P: プリング / S: スライド）`;

    TECHNIQUE_OPTIONS.forEach(opt => {
      const option = document.createElement("option");
      option.value = opt;
      option.textContent = opt || "—";
      select.appendChild(option);
    });

    const current = normalizeTechnique(techniques[0]);
    select.value = current;
    select.classList.toggle("has-value", Boolean(current));

    select.addEventListener("change", () => {
      const next = normalizeTechnique(select.value);
      column.techniques[0] = next || null;
      select.classList.toggle("has-value", Boolean(next));
      markDirty();
    });

    return select;
  }

  function shiftArpeggioShapes(lineIndex, columns, transformIndex) {
    const snapshots = new Map();
    columns.forEach((col, oldIdx) => {
      if (!col.chord) return;
      const oldKey = makeArpeggioSlotKey(lineIndex, oldIdx);
      const existing = shapes.get(oldKey);
      if (existing) {
        snapshots.set(oldIdx, { ...existing });
      }
      shapes.delete(oldKey);
    });

    columns.forEach((col, newIdx) => {
      if (!col.chord) return;
      const newKey = makeArpeggioSlotKey(lineIndex, newIdx);
      const oldIdx = transformIndex(newIdx);
      const snap = oldIdx !== null ? snapshots.get(oldIdx) : null;
      if (snap && snap.chord_name === col.chord) {
        shapes.set(newKey, {
          ...snap,
          chord_name: col.chord,
          display_name: col.chord,
          slot_key: newKey
        });
      } else {
        shapes.set(newKey, buildDefaultShapeForChord(col.chord, newKey));
      }
    });
  }

  // 指定インデックス（0 .. columns.length）に新列を挿入する
  // ・途中に挿入するとき、直前（index - 1）の列が持っていた「次の列との間の奏法」は新列へ引き継ぐ
  // ・一番左（index === 0）に挿入するとき、元1列目のコードと歌詞を新しい1列目へ引き継ぐ
  function insertColumn(line, lineIndex, index) {
    const columns = line.arpeggio;
    if (columns.length >= ARPEGGIO_MAX_COLUMNS) return;

    const clampedIndex = Math.max(0, Math.min(index, columns.length));
    const inserted = createColumn();
    let shiftedFirstChordToZero = false;

    if (clampedIndex === 0 && columns.length > 0) {
      const firstCol = columns[0];
      if (firstCol.chord) {
        inserted.chord = firstCol.chord;
        firstCol.chord = "";
        shiftedFirstChordToZero = true;
      }
      if (firstCol.lyric) {
        inserted.lyric = firstCol.lyric;
        firstCol.lyric = "";
      }
    } else if (clampedIndex > 0 && clampedIndex < columns.length) {
      const prevCol = columns[clampedIndex - 1];
      const prevTechs = normalizeTechniquesArray(prevCol.techniques);
      inserted.techniques[0] = prevTechs[0];
      prevCol.techniques[0] = null;
    }

    columns.splice(clampedIndex, 0, inserted);
    shiftArpeggioShapes(lineIndex, columns, newIdx => {
      if (newIdx === clampedIndex) {
        return shiftedFirstChordToZero ? 0 : null;
      }
      return newIdx > clampedIndex ? newIdx - 1 : newIdx;
    });
    markDirty();
    renderLines();
  }

  // 列を削除する。コードと歌詞は隣に引き継ぐ
  function deleteColumn(line, lineIndex, index) {
    const columns = line.arpeggio;
    if (columns.length <= 1) return;

    const clampedIndex = Math.max(0, Math.min(index, columns.length - 1));
    const column = columns[clampedIndex];
    const next = columns[clampedIndex + 1];

    if (column.chord && next && !next.chord) {
      next.chord = column.chord;
      next.lyric = column.lyric + next.lyric;
    } else if (column.lyric) {
      if (clampedIndex > 0) {
        columns[segmentStartBefore(columns, clampedIndex)].lyric += column.lyric;
      } else if (next) {
        next.lyric = column.lyric + next.lyric;
      }
    }

    columns.splice(clampedIndex, 1);
    shiftArpeggioShapes(lineIndex, columns, newIdx => (newIdx >= clampedIndex ? newIdx + 1 : newIdx));
    markDirty();
    renderLines();
  }

  // 縦ライン（列 index の左境界）上の操作ガター
  // ・1〜3弦（stringNumber <= 3）：「＋」で index 位置に列を追加（index === 0 のときは一番左に追加）
  // ・4〜6弦（stringNumber >= 4）：「−」で index 列を削除（index >= 0、一番左の列も削除可能）
  function createColumnEdgeGutter(line, lineIndex, columnIndex, stringNumber, colCount, isMaxReached) {
    const isUpperHalf = stringNumber <= 3;

    const gutter = document.createElement("div");
    gutter.className = `arp-edge-gutter ${isUpperHalf ? "arp-edge-gutter--add" : "arp-edge-gutter--remove"}`;

    const button = document.createElement("button");
    button.type = "button";
    button.className = `arp-edge-button ${isUpperHalf ? "arp-edge-button--add" : "arp-edge-button--remove"}`;

    if (isUpperHalf) {
      button.textContent = "+";
      button.disabled = isMaxReached;
      const label = columnIndex === 0
        ? "一番左に列を追加"
        : `${columnIndex}列目と${columnIndex + 1}列目の間に列を追加`;
      button.ariaLabel = `${label}（${stringNumber}弦ライン）`;
      button.title = label;
      button.addEventListener("click", event => {
        event.stopPropagation();
        insertColumn(line, lineIndex, columnIndex);
      });
    } else {
      button.textContent = "−";
      button.disabled = colCount <= 1;
      button.ariaLabel = `${columnIndex + 1}列目を削除（${stringNumber}弦ライン）`;
      button.title = `${columnIndex + 1}列目を削除`;
      button.addEventListener("click", event => {
        event.stopPropagation();
        deleteColumn(line, lineIndex, columnIndex);
      });
    }

    gutter.appendChild(button);
    return gutter;
  }

  function openColumnChordPicker(line, lineIndex, index) {
    const columns = line.arpeggio;
    const column = columns[index];
    const slotKey = makeArpeggioSlotKey(lineIndex, index);

    openChordPicker(
      column.chord,
      (name, chosenShape = null) => {
        column.chord = name;
        ensureSlotShape(slotKey, name, chosenShape);
      },
      () => {
        column.chord = "";
        shapes.delete(slotKey);
        // 歌詞は左側の歌詞欄につなげる
        if (index > 0) {
          columns[segmentStartBefore(columns, index)].lyric += column.lyric;
          column.lyric = "";
        }
      }
    );
  }

  function createArpeggioEditor(line, lineIndex) {
    const columns = line.arpeggio;
    const instrumental = isInstrumental(line.section);
    const colCount = columns.length;
    const isMaxReached = colCount >= ARPEGGIO_MAX_COLUMNS;

    const panel = document.createElement("div");
    panel.className = "arp-panel";

    const scroll = document.createElement("div");
    scroll.className = "line-scroll";

    const grid = document.createElement("div");
    grid.className = "arp-grid";

    // コード譜の有無に関係なく、すべての列を狭い幅に統一
    const widths = columns.map(() => ARPEGGIO_NARROW_WIDTH);
    grid.style.gridTemplateColumns =
      `54px ${widths.map(width => `${width}px`).join(" ")}`;

    function place(element, gridColumn, gridRow) {
      element.style.gridColumn = gridColumn;
      element.style.gridRow = String(gridRow);
      grid.appendChild(element);
    }

    // 弦の名前（2〜7行目）
    for (let stringNumber = 1; stringNumber <= 6; stringNumber++) {
      const label = document.createElement("span");
      label.className = "arp-string-label";
      label.textContent = `${stringNumber}弦`;
      place(label, "1", stringNumber + 1);
    }

    columns.forEach((column, index) => {
      const gridColumn = String(index + 2);

      // 1段目：コード図とコードの＋ボタン
      const head = document.createElement("div");
      head.className = "arp-head";

      if (column.chord) {
        const slotKey = makeArpeggioSlotKey(lineIndex, index);
        ensureSlotShape(slotKey, column.chord);
        head.appendChild(createAboveChordDiagram(
          slotKey,
          column.chord,
          `${lineIndex + 1}行目 ${index + 1}列目（${column.chord}）`
        ));
      }

      const chordButton = document.createElement("button");
      chordButton.type = "button";
      chordButton.className = "character-chord-button";
      chordButton.textContent = column.chord || "+";
      chordButton.classList.toggle("has-chord", Boolean(column.chord));
      chordButton.title = column.chord ? `${column.chord}を変更・削除` : "コードを追加";
      chordButton.addEventListener("click", () => openColumnChordPicker(line, lineIndex, index));
      head.appendChild(chordButton);

      place(head, gridColumn, 1);

      // 2〜7段目：弦の線と数字（左境界に上3弦は「＋」、下3弦は「−」ガターを配置）
      for (let stringNumber = 1; stringNumber <= 6; stringNumber++) {
        const cell = document.createElement("div");
        cell.className = "arp-cell";

        const gutter = createColumnEdgeGutter(
          line,
          lineIndex,
          index,
          stringNumber,
          colCount,
          isMaxReached
        );
        if (gutter) {
          cell.appendChild(gutter);
        }

        cell.appendChild(createNoteInput(lineIndex, columns, index, stringNumber));
        place(cell, gridColumn, stringNumber + 1);
      }
    });

    // 8段目左（弦ラベルの真下）：常時表示する × / ＋
    const rowControls = document.createElement("div");
    rowControls.className = "arp-row-controls";

    const removeLastColumnButton = createSmallButton("×", "末尾の列を削除", () => {
      deleteColumn(line, lineIndex, columns.length - 1);
    });
    removeLastColumnButton.disabled = columns.length <= 1;

    const addColumnButton = createSmallButton("＋", "末尾に列を追加", () => {
      insertColumn(line, lineIndex, columns.length);
    });
    addColumnButton.disabled = isMaxReached;

    rowControls.append(removeLastColumnButton, addColumnButton);
    place(rowControls, "1", 8);

    // 8段目右（各列の境界線＝「間」の真下）：常時表示する H/P/S
    const gapsRow = document.createElement("div");
    gapsRow.className = "arp-gap-techniques";
    gapsRow.style.gridTemplateColumns = widths.map(w => `${w}px`).join(" ");

    if (colCount >= 2) {
      for (let gapIndex = 0; gapIndex < colCount - 1; gapIndex++) {
        const slot = document.createElement("div");
        slot.className = "arp-gap-slot";
        slot.style.gridColumn = String(gapIndex + 1);
        slot.appendChild(createGapTechniqueSelect(columns, gapIndex));
        gapsRow.appendChild(slot);
      }
    }

    place(gapsRow, `2 / span ${colCount}`, 8);

    // 9段目：コードごとの歌詞（イントロ・間奏・アウトロには出さない）
    const starts = instrumental
      ? []
      : columns
          .map((column, index) => (index === 0 || column.chord ? index : -1))
          .filter(index => index >= 0);

    starts.forEach((start, i) => {
      const end = i + 1 < starts.length ? starts[i + 1] : columns.length;

      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 100;
      input.className = "arp-lyric";
      input.placeholder = "歌詞";
      input.ariaLabel = `${columns[start].chord || "コードなし"}の歌詞`;
      input.value = columns[start].lyric;
      input.addEventListener("input", () => {
        columns[start].lyric = input.value;
        markDirty();
      });
      preventEnterSubmit(input);

      place(input, `${start + 2} / span ${end - start}`, 9);
    });

    scroll.appendChild(grid);
    panel.appendChild(scroll);

    return panel;
  }

  // ==============================
  // 行の編集
  // ==============================

  function createSectionSelect(line) {
    const select = document.createElement("select");
    select.className = "line-section-select";
    select.ariaLabel = "セクション種別";

    SECTION_OPTIONS.forEach(opt => {
      const option = document.createElement("option");
      option.value = opt;
      option.textContent = opt;
      select.appendChild(option);
    });

    select.value = normalizeSection(line.section);
    select.addEventListener("change", () => {
      line.section = normalizeSection(select.value);
      markDirty();
      renderLines();
    });

    return select;
  }

  function changePlayStyle(line, lineIndex, style) {
    if (style === "アルペジオ") {
      const prevStrokeChords = [...line.chords].sort((a, b) => a.position - b.position);
      // 歌詞とコードが変わっていなければ、前に入力した数字をそのまま使う
      const unchanged = line.arpeggio.length > 0 &&
        serializeLine(deriveFromColumns(line.arpeggio)) === serializeLine(line);
      if (!unchanged) line.arpeggio = columnsFromLine(line);

      let strokeIdx = 0;
      line.arpeggio.forEach((col, colIdx) => {
        if (!col.chord) return;
        const oldKey = strokeIdx < prevStrokeChords.length
          ? makeStrokeSlotKey(lineIndex, prevStrokeChords[strokeIdx].position)
          : "";
        strokeIdx++;
        const newKey = makeArpeggioSlotKey(lineIndex, colIdx);
        const existing = oldKey ? shapes.get(oldKey) : null;
        if (existing && existing.chord_name === col.chord) {
          shapes.set(newKey, { ...existing, slot_key: newKey, display_name: col.chord });
        } else {
          ensureSlotShape(newKey, col.chord);
        }
      });
    } else {
      const arpEntries = [];
      line.arpeggio.forEach((col, colIdx) => {
        if (col.chord) {
          arpEntries.push({
            chord: col.chord,
            shape: shapes.get(makeArpeggioSlotKey(lineIndex, colIdx))
          });
        }
      });
      Object.assign(line, deriveFromColumns(line.arpeggio));
      const sortedChords = [...line.chords].sort((a, b) => a.position - b.position);
      sortedChords.forEach((chord, idx) => {
        const newKey = makeStrokeSlotKey(lineIndex, chord.position);
        const matched = arpEntries[idx];
        if (matched && matched.chord === chord.name && matched.shape) {
          shapes.set(newKey, { ...matched.shape, slot_key: newKey, display_name: chord.name });
        } else {
          ensureSlotShape(newKey, chord.name);
        }
      });
    }
    line.playStyle = style;
  }

  function createPlayStyleSelect(line, lineIndex) {
    const select = document.createElement("select");
    select.className = "line-section-select line-style-select";
    select.ariaLabel = "奏法";

    PLAY_STYLE_OPTIONS.forEach(opt => {
      const option = document.createElement("option");
      option.value = opt;
      option.textContent = opt;
      select.appendChild(option);
    });

    select.value = normalizePlayStyle(line.playStyle);
    select.addEventListener("change", () => {
      changePlayStyle(line, lineIndex, normalizePlayStyle(select.value));
      markDirty();
      renderLines();
    });

    return select;
  }

  // ストローク用の編集欄
  function createStrokeEditor(line, lineIndex) {
    if (isInstrumental(line.section)) {
      return createInstrumentalStrokeEditor(line, lineIndex);
    }

    const scroll = document.createElement("div");
    scroll.className = "line-scroll";

    const content = document.createElement("div");
    content.className = "line-content";

    const tokenStrip = document.createElement("div");
    tokenStrip.className = "line-token-strip";

    const editRow = document.createElement("div");
    editRow.className = "line-edit-row";

    const textarea = document.createElement("textarea");
    textarea.className = "line-textarea";
    textarea.rows = 1;
    textarea.value = line.text;
    textarea.placeholder = "ここに歌詞を入力してください";

    textarea.addEventListener("input", () => {
      const oldChars = Array.from(line.text);
      const newText = textarea.value;
      const newChars = Array.from(newText);

      let prefix = 0;

      while (
        prefix < oldChars.length &&
        prefix < newChars.length &&
        oldChars[prefix] === newChars[prefix]
      ) {
        prefix++;
      }

      let suffix = 0;

      while (
        suffix < oldChars.length - prefix &&
        suffix < newChars.length - prefix &&
        oldChars[oldChars.length - 1 - suffix] ===
        newChars[newChars.length - 1 - suffix]
      ) {
        suffix++;
      }

      const oldSuffixStart = oldChars.length - suffix;
      const shift = newChars.length - oldChars.length;

      const movedPairs = [];
      line.chords = line.chords
        .map(chord => {
          const oldKey = makeStrokeSlotKey(lineIndex, chord.position);
          if (chord.position < prefix) {
            movedPairs.push({ oldKey, newKey: oldKey, chordName: chord.name });
            return chord;
          }

          if (chord.position >= oldSuffixStart) {
            const nextPos = chord.position + shift;
            movedPairs.push({
              oldKey,
              newKey: makeStrokeSlotKey(lineIndex, nextPos),
              chordName: chord.name
            });
            return {
              ...chord,
              position: nextPos
            };
          }

          shapes.delete(oldKey);
          return null;
        })
        .filter(Boolean);

      const tempSaved = new Map();
      movedPairs.forEach(pair => {
        const s = shapes.get(pair.oldKey);
        if (s) tempSaved.set(pair.oldKey, { ...s });
        shapes.delete(pair.oldKey);
      });
      movedPairs.forEach(pair => {
        const s = tempSaved.get(pair.oldKey);
        if (s && s.chord_name === pair.chordName) {
          shapes.set(pair.newKey, { ...s, slot_key: pair.newKey });
        }
      });

      line.text = newText;

      markDirty();
      renderTokenStrip(line, lineIndex, tokenStrip);
      renderShapeList();
    });

    renderTokenStrip(line, lineIndex, tokenStrip);

    editRow.appendChild(textarea);
    content.append(tokenStrip, editRow);
    scroll.appendChild(content);

    return scroll;
  }

  function snapshotLineShapes(line, lineIndex) {
    const style = normalizePlayStyle(line.playStyle);
    const items = [];
    if (style === "アルペジオ") {
      line.arpeggio.forEach((col, colIdx) => {
        if (!col.chord) return;
        const key = makeArpeggioSlotKey(lineIndex, colIdx);
        items.push({ kind: "arp", index: colIdx, chord: col.chord, shape: shapes.get(key) });
      });
    } else if (isInstrumental(line.section)) {
      const sorted = [...line.chords].sort((a, b) => a.position - b.position);
      sorted.forEach((ch, idx) => {
        const key = makeInstrumentalSlotKey(lineIndex, idx);
        items.push({ kind: "inst", index: idx, chord: ch.name, shape: shapes.get(key) });
      });
    } else {
      line.chords.forEach(ch => {
        const key = makeStrokeSlotKey(lineIndex, ch.position);
        items.push({ kind: "stroke", position: ch.position, chord: ch.name, shape: shapes.get(key) });
      });
    }
    return items;
  }

  function applySnapshotShapesToLine(line, newLineIndex, items) {
    const style = normalizePlayStyle(line.playStyle);
    items.forEach(item => {
      if (!item.shape || item.shape.chord_name !== item.chord) return;
      let newKey = "";
      if (style === "アルペジオ" && item.kind === "arp") {
        newKey = makeArpeggioSlotKey(newLineIndex, item.index);
      } else if (style !== "アルペジオ" && isInstrumental(line.section) && item.kind === "inst") {
        newKey = makeInstrumentalSlotKey(newLineIndex, item.index);
      } else if (style !== "アルペジオ" && !isInstrumental(line.section) && item.kind === "stroke") {
        newKey = makeStrokeSlotKey(newLineIndex, item.position);
      }
      if (newKey) {
        shapes.set(newKey, { ...item.shape, slot_key: newKey, display_name: item.chord });
      }
    });
  }

  function rebuildAllLineShapesAfter(updatedLines, snapshotsByOldIndex) {
    shapes.clear();
    updatedLines.forEach((line, newIdx) => {
      const snap = snapshotsByOldIndex.get(newIdx);
      if (snap) {
        applySnapshotShapesToLine(line, newIdx, snap);
      }
    });
  }

  // 1行分の編集UI（ヘッダー＋編集欄）を生成
  function createLineRowElement(line, index, options = {}) {
    const { showSectionLabel = true } = options;

    const row = document.createElement("div");
    row.className = "lyric-line";
    row.dataset.lineIndex = String(index);

    const header = document.createElement("div");
    header.className = "line-header";

    const leftMeta = document.createElement("div");
    leftMeta.className = "line-meta";

    if (showSectionLabel) {
      leftMeta.appendChild(createSectionSelect(line));
    }

    // 奏法は行ごとに選べるように、すべての行に表示する
    leftMeta.appendChild(createPlayStyleSelect(line, index));

    const actions = document.createElement("div");
    actions.className = "line-actions";

    const upButton = createSmallButton("↑", "上の行と入れ替え", () => {
      if (index === 0) return;
      const snapMap = new Map(lines.map((l, i) => [i, snapshotLineShapes(l, i)]));
      [lines[index - 1], lines[index]] = [lines[index], lines[index - 1]];
      const nextSnapMap = new Map();
      lines.forEach((l, newIdx) => {
        const oldIdx = newIdx === index - 1 ? index : newIdx === index ? index - 1 : newIdx;
        nextSnapMap.set(newIdx, snapMap.get(oldIdx) || []);
      });
      rebuildAllLineShapesAfter(lines, nextSnapMap);
      markDirty();
      renderLines();
    });
    upButton.disabled = index === 0;

    const downButton = createSmallButton("↓", "下の行と入れ替え", () => {
      if (index >= lines.length - 1) return;
      const snapMap = new Map(lines.map((l, i) => [i, snapshotLineShapes(l, i)]));
      [lines[index], lines[index + 1]] = [lines[index + 1], lines[index]];
      const nextSnapMap = new Map();
      lines.forEach((l, newIdx) => {
        const oldIdx = newIdx === index ? index + 1 : newIdx === index + 1 ? index : newIdx;
        nextSnapMap.set(newIdx, snapMap.get(oldIdx) || []);
      });
      rebuildAllLineShapesAfter(lines, nextSnapMap);
      markDirty();
      renderLines();
    });
    downButton.disabled = index === lines.length - 1;

    const duplicateButton = createSmallButton("複製", "この行を下に複製", () => {
      const snapMap = new Map(lines.map((l, i) => [i, snapshotLineShapes(l, i)]));
      const sourceSnap = snapMap.get(index) || [];
      const cloned = {
        section: normalizeSection(line.section),
        playStyle: normalizePlayStyle(line.playStyle),
        arpeggio: copyColumns(line.arpeggio),
        strokeTokens: normalizeStrokeTokens(line.strokeTokens),
        text: line.text,
        chords: line.chords.map(c => ({ ...c }))
      };
      lines.splice(index + 1, 0, cloned);
      const nextSnapMap = new Map();
      lines.forEach((l, newIdx) => {
        if (newIdx <= index) {
          nextSnapMap.set(newIdx, snapMap.get(newIdx) || []);
        } else if (newIdx === index + 1) {
          nextSnapMap.set(newIdx, sourceSnap);
        } else {
          nextSnapMap.set(newIdx, snapMap.get(newIdx - 1) || []);
        }
      });
      rebuildAllLineShapesAfter(lines, nextSnapMap);
      markDirty();
      renderLines();
    });

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "delete-line-button";
    deleteButton.textContent = "この行を削除";

    deleteButton.addEventListener("click", () => {
      if (lines.length === 1) {
        lines[0] = createLine();
        shapes.clear();
      } else {
        const snapMap = new Map(lines.map((l, i) => [i, snapshotLineShapes(l, i)]));
        lines.splice(index, 1);
        const nextSnapMap = new Map();
        lines.forEach((l, newIdx) => {
          const oldIdx = newIdx >= index ? newIdx + 1 : newIdx;
          nextSnapMap.set(newIdx, snapMap.get(oldIdx) || []);
        });
        rebuildAllLineShapesAfter(lines, nextSnapMap);
      }
      markDirty();
      renderLines();
    });

    actions.append(upButton, downButton, duplicateButton, deleteButton);
    header.append(leftMeta, actions);

    // ここで編集方法が分かれる
    const editor = line.playStyle === "アルペジオ"
      ? createArpeggioEditor(line, index)
      : createStrokeEditor(line, index);

    row.append(header, editor);

    return row;
  }

  // 同じセクション種別が2個以上連続した場合は中の黒い枠（.section-group）を1つにまとめる
  function groupConsecutiveLines(items) {
    const groups = [];
    items.forEach((line, index) => {
      const section = normalizeSection(line.section);
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.section === section) {
        lastGroup.entries.push({ line, index });
      } else {
        groups.push({
          section,
          entries: [{ line, index }]
        });
      }
    });
    return groups;
  }

  function renderLines() {
    const scrollMap = captureScrollPositions();
    lineList.replaceChildren();

    const groups = groupConsecutiveLines(lines);

    groups.forEach(group => {
      const groupWrapper = document.createElement("div");
      groupWrapper.className = "section-group";
      if (group.entries.length >= 2) {
        groupWrapper.classList.add("is-grouped");
      }

      group.entries.forEach(({ line, index }) => {
        const rowEl = createLineRowElement(line, index, {
          showSectionLabel: true
        });
        groupWrapper.appendChild(rowEl);
      });

      lineList.appendChild(groupWrapper);
    });

    restoreScrollPositions(scrollMap);
    renderShapeList();
  }

  // ==============================
  // コード選択画面（排他チェックボックス＋各直下の入力・コード譜枠）
  // ==============================

  function syncChordModeUi() {
    modeCheckboxes.forEach(checkbox => {
      const mode = checkbox.dataset.chordMode || "";
      const isSelected = mode === activeChordMode && activeChordMode !== "";
      checkbox.checked = isSelected;
      checkbox.setAttribute("aria-checked", String(isSelected));
      const block = checkbox.closest(".chord-choice-block");
      if (block) {
        block.classList.toggle("is-active", isSelected);
      }
    });

    if (customChordPanel) {
      customChordPanel.hidden = activeChordMode !== "custom";
    }
    if (usedChordPanel) {
      usedChordPanel.hidden = activeChordMode !== "used";
    }

    if (activeChordMode === "custom") {
      renderCustomChordPreview();
    } else if (activeChordMode === "used") {
      renderUsedChordDiagrams();
    }

    applyChordButton.disabled = activeChordMode === "";
  }

  function setActiveChordMode(nextMode) {
    activeChordMode = nextMode;
    syncChordModeUi();
    if (activeChordMode === "custom") {
      customChord.focus();
    }
  }

  function renderCustomChordPreview() {
    if (!customChordPreview) return;
    customChordPreview.replaceChildren();

    const rawName = customChord.value.trim();
    if (!rawName) {
      const p = document.createElement("p");
      p.className = "custom-chord-preview-empty";
      p.textContent = "コード名を入力すると、基準のコード譜が表示されます（例：C#m7）。";
      customChordPreview.appendChild(p);
      return;
    }

    if (!CHORD_NAME_REGEX.test(rawName)) {
      const p = document.createElement("p");
      p.className = "custom-chord-preview-empty";
      p.textContent = "コード名の形式を確認してください。";
      customChordPreview.appendChild(p);
      return;
    }

    const preset = ChordLibrary.lookup(rawName);
    if (!preset) {
      const p = document.createElement("p");
      p.className = "custom-chord-preview-empty";
      p.textContent = `「${rawName}」の基準コード譜データはありません（このままコード名として追加できます）。`;
      customChordPreview.appendChild(p);
      return;
    }

    if (window.ChordDiagram && typeof ChordDiagram.render === "function") {
      customChordPreview.appendChild(ChordDiagram.render({
        ...preset,
        chord_name: rawName,
        display_name: rawName
      }));
    }
  }

  function renderUsedChordDiagrams() {
    if (!usedChordDiagrams) return;
    usedChordDiagrams.replaceChildren();

    if (modalUsedArrangements.length === 0) {
      const empty = document.createElement("p");
      empty.className = "used-chord-empty";
      empty.textContent = "まだこの曲で使われているコードはありません。";
      usedChordDiagrams.appendChild(empty);
      return;
    }

    modalUsedArrangements.forEach(item => {
      const isSelected = item.key === selectedUsedArrangementKey;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "used-chord-diagram-card";
      card.classList.toggle("is-selected", isSelected);
      card.setAttribute("role", "radio");
      card.setAttribute("aria-checked", String(isSelected));
      card.title = `${item.caption} を選択`;

      if (window.ChordDiagram && typeof ChordDiagram.render === "function") {
        card.appendChild(ChordDiagram.render(item.shape));
      }

      const caption = document.createElement("span");
      caption.className = "used-chord-diagram-caption";
      caption.textContent = item.caption;
      card.appendChild(caption);

      // 1つだけ選べるように排他選択する
      card.addEventListener("click", () => {
        selectedUsedArrangementKey = isSelected ? "" : item.key;
        renderUsedChordDiagrams();
      });

      usedChordDiagrams.appendChild(card);
    });
  }

  // チェックボックスは常に1つだけ選択可能（チェックを外すことも可能）
  modeCheckboxes.forEach(checkbox => {
    checkbox.addEventListener("change", () => {
      const mode = checkbox.dataset.chordMode || "";
      if (checkbox.checked) {
        setActiveChordMode(mode);
      } else if (activeChordMode === mode) {
        setActiveChordMode("");
      }
    });
  });

  customChord.addEventListener("input", () => {
    if (activeChordMode === "custom") {
      renderCustomChordPreview();
    }
  });

  function submitChordSelection() {
    if (!activeTarget || !activeChordMode) return;

    let chordName = "";
    let chosenShape = null;

    if (activeChordMode === "custom") {
      chordName = customChord.value.trim();
    } else if (activeChordMode === "used") {
      const selectedItem = modalUsedArrangements.find(item =>
        item.key === selectedUsedArrangementKey
      );
      if (!selectedItem) {
        alert("曲内で使われているコード譜を1つ選択してください。");
        return;
      }
      chordName = selectedItem.chordName;
      chosenShape = selectedItem.shape;
    }

    if (!CHORD_NAME_REGEX.test(chordName)) {
      alert("コード名を確認してください。例：C、Am、C#m7");
      return;
    }

    activeTarget.onApply(chordName, chosenShape);

    markDirty();
    renderLines();
    closeChordPicker();
  }

  customChord.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    submitChordSelection();
  });

  chordModal.addEventListener("keydown", event => {
    if (chordModal.hidden || event.key !== "Enter" || event.isComposing) return;
    const tag = event.target?.tagName;
    if (tag === "BUTTON") return;
    event.preventDefault();
    submitChordSelection();
  });

  function openChordPicker(currentName, onApply, onRemove) {
    activeTarget = { onApply, onRemove };

    customChord.value = currentName || "";
    modalUsedArrangements = collectUniqueSongArrangements();
    selectedUsedArrangementKey = "";
    removeChordButton.hidden = !currentName;

    chordModal.hidden = false;
    setActiveChordMode("custom");
    customChord.select();
  }

  function openStrokeChordPicker(line, lineIndex, position) {
    const slotKey = makeStrokeSlotKey(lineIndex, position);
    const removeAtPosition = () => {
      line.chords = line.chords.filter(chord => chord.position !== position);
      shapes.delete(slotKey);
    };

    openChordPicker(
      findChordAt(line, position)?.name || "",
      (name, chosenShape = null) => {
        removeAtPosition();
        line.chords.push({ position, name });
        line.chords.sort((a, b) => a.position - b.position);
        ensureSlotShape(slotKey, name, chosenShape);
      },
      removeAtPosition
    );
  }

  function closeChordPicker() {
    chordModal.hidden = true;
    activeTarget = null;
    activeChordMode = "";
    selectedUsedArrangementKey = "";
  }

  document.getElementById("closeChordModal")
    .addEventListener("click", closeChordPicker);

  document.getElementById("cancelChordButton")
    .addEventListener("click", closeChordPicker);

  chordModal.addEventListener("click", event => {
    if (event.target === chordModal) {
      closeChordPicker();
    }
  });

  applyChordButton.addEventListener("click", submitChordSelection);

  removeChordButton.addEventListener("click", () => {
    if (!activeTarget) return;

    activeTarget.onRemove();

    markDirty();
    renderLines();
    closeChordPicker();
  });

  // ==============================
  // 押さえ方の編集画面
  // ==============================

  document.getElementById("closeShapeModal")
    .addEventListener("click", closeShapeEditor);

  document.getElementById("cancelShapeButton")
    .addEventListener("click", closeShapeEditor);

  shapeModal.addEventListener("click", event => {
    if (event.target === shapeModal) {
      closeShapeEditor();
    }
  });

  shapeBaseFret.addEventListener("input", () => {
    if (!shapeEditing) return;

    const value = Number(shapeBaseFret.value);

    if (Number.isInteger(value) && value >= 1 && value <= 20) {
      shapeEditing.base_fret = value;
      renderShapePicker();
    }
  });

  applyShapeButton.addEventListener("click", () => {
    if (!shapeEditing) return;

    const { slotKey, name, base_fret, positions, fingers } = shapeEditing;

    const outOfRange = positions.some(
      position => position > 0 &&
        (position < base_fret || position >= base_fret + ChordDiagram.FRET_COUNT)
    );

    if (outOfRange) {
      alert("開始フレットから5フレット分の範囲に収まっていない弦があります。開始フレットを確認してください。");
      return;
    }

    if (positions.every(position => position === -1)) {
      alert("鳴らす弦を1本以上選んでください。");
      return;
    }

    shapes.set(slotKey, {
      chord_name: name,
      display_name: name,
      slot_key: slotKey,
      base_fret,
      positions: [...positions],
      fingers: positions.map((position, s) => (position > 0 ? fingers[s] : 0))
    });

    markDirty();
    closeShapeEditor();
    renderLines();
  });

  removeShapeButton.addEventListener("click", () => {
    if (!shapeEditing) return;

    const { slotKey, name } = shapeEditing;
    shapes.set(slotKey, buildDefaultShapeForChord(name, slotKey));

    markDirty();
    closeShapeEditor();
    renderLines();
  });

  addLineButton.addEventListener("click", () => {
    lines.push(createLine(addSectionSelect?.value, addPlayStyleSelect?.value));
    markDirty();
    renderLines();

    const rows = lineList.querySelectorAll(".lyric-line");
    rows[rows.length - 1]?.querySelector(".line-textarea, .arp-lyric")?.focus();
  });

  function hydrateShapesFromSong(song, loadedLines) {
    shapes.clear();
    const rawChords = Array.isArray(song.chords) ? song.chords : [];
    const bySlotKey = new Map();

    rawChords.forEach(row => {
      const norm = ChordDiagram.normalizeShape(row);
      if (!norm.chord_name || !norm.slot_key) return;
      bySlotKey.set(norm.slot_key, norm);
    });

    loadedLines.forEach((line, lineIndex) => {
      const style = normalizePlayStyle(line.playStyle);
      if (style === "アルペジオ") {
        line.arpeggio.forEach((col, colIdx) => {
          if (!col.chord) return;
          const slotKey = makeArpeggioSlotKey(lineIndex, colIdx);
          const matched = bySlotKey.get(slotKey) || buildDefaultShapeForChord(col.chord, slotKey);
          shapes.set(slotKey, {
            ...matched,
            chord_name: col.chord,
            display_name: col.chord,
            slot_key: slotKey
          });
        });
      } else if (isInstrumental(line.section)) {
        const sorted = [...line.chords].sort((a, b) => a.position - b.position);
        sorted.forEach((chord, idx) => {
          const slotKey = makeInstrumentalSlotKey(lineIndex, idx);
          const matched = bySlotKey.get(slotKey) || buildDefaultShapeForChord(chord.name, slotKey);
          shapes.set(slotKey, {
            ...matched,
            chord_name: chord.name,
            display_name: chord.name,
            slot_key: slotKey
          });
        });
      } else {
        const sorted = [...line.chords].sort((a, b) => a.position - b.position);
        sorted.forEach(chord => {
          const slotKey = makeStrokeSlotKey(lineIndex, chord.position);
          const matched = bySlotKey.get(slotKey) || buildDefaultShapeForChord(chord.name, slotKey);
          shapes.set(slotKey, {
            ...matched,
            chord_name: chord.name,
            display_name: chord.name,
            slot_key: slotKey
          });
        });
      }
    });
  }

  async function loadSong() {
    try {
      const response = await fetch(`/api/songs/${songId}`);

      if (!response.ok) {
        throw new Error("曲情報を取得できませんでした。");
      }

      const song = await response.json();

      titleInput.value = song.title || "";
      artistInput.value = song.artist || "";
      capoInput.value = song.capo ?? 0;
      if (myCapoInput) {
        myCapoInput.value = song.my_capo ?? song.capo ?? 0;
      }
      if (mobileScrollSpeedSelect) {
        mobileScrollSpeedSelect.value =
          song.mobile_scroll_speed !== null && song.mobile_scroll_speed !== undefined
            ? String(song.mobile_scroll_speed)
            : "";
      }
      if (pcScrollSpeedSelect) {
        pcScrollSpeedSelect.value =
          song.pc_scroll_speed !== null && song.pc_scroll_speed !== undefined
            ? String(song.pc_scroll_speed)
            : "";
      }

      basicStrokeTokens = normalizeStrokeTokens(
        song.basic_stroke_tokens ?? song.basic_stroke ?? ""
      );
      renderBasicStrokeEditor();

      if (strokeInput) {
        const firstStroke = Array.isArray(song.strokes) ? song.strokes[0] : null;
        strokeInput.value = firstStroke?.pattern || firstStroke?.stroke || "";
      }

      lines = (song.lines || []).map(item =>
        parseLine(
          item.content || "",
          item.section || "歌詞",
          item.play_style,
          item.arpeggio,
          item.stroke_tokens ?? item.stroke_pattern ?? item.strokePattern ?? ""
        )
      );

      if (lines.length === 0) {
        lines = [createLine()];
      }

      hydrateShapesFromSong(song, lines);

      renderLines();
      clearDirty();
      status.textContent = "";

    } catch (error) {
      console.error(error);
      alert(error.message);
      isDirty = false;
      location.href = "/";
    }
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();

    if (!isDirty) {
      location.href = `play.html?id=${encodeURIComponent(songId)}`;
      return;
    }

    const title = titleInput.value.trim();
    const artist = artistInput.value.trim();
    const capoText = capoInput.value.trim();
    const capo = Number(capoText);
    const myCapoText = myCapoInput ? myCapoInput.value.trim() : capoText;
    const myCapo = Number(myCapoText);
    const mobileScrollSpeed = mobileScrollSpeedSelect && mobileScrollSpeedSelect.value !== ""
      ? Number(mobileScrollSpeedSelect.value)
      : null;
    const pcScrollSpeed = pcScrollSpeedSelect && pcScrollSpeedSelect.value !== ""
      ? Number(pcScrollSpeedSelect.value)
      : null;
    const normalizedBasicStroke = normalizeStrokeTokens(basicStrokeTokens);
    // 入力欄がないときは送らない（登録済みのストロークを消さないため）
    const stroke = strokeInput ? strokeInput.value.trim() : undefined;

    if (!title || !artist || capoText === "" || (myCapoInput && myCapoText === "")) {
      alert("曲名・アーティスト名・原曲のカポ・自分のカポを入力してください。");
      return;
    }

    if (!Number.isInteger(capo) || capo < 0 || capo > 12) {
      alert("原曲のカポは0〜12の整数で入力してください。");
      capoInput.focus();
      return;
    }

    if (!Number.isInteger(myCapo) || myCapo < 0 || myCapo > 12) {
      alert("自分のカポは0〜12の整数で入力してください。");
      myCapoInput?.focus();
      return;
    }

    const serializedLines = lines.map(line => {
      // アルペジオの行は、列の内容から歌詞とコードを作る
      if (line.playStyle === "アルペジオ") {
        Object.assign(line, deriveFromColumns(line.arpeggio));
      }
      const normalizedStroke = normalizeStrokeTokens(line.strokeTokens);
      return {
        section: normalizeSection(line.section),
        play_style: normalizePlayStyle(line.playStyle),
        arpeggio: line.arpeggio.map(column => ({
          chord: column.chord,
          lyric: column.lyric,
          notes: [...column.notes],
          techniques: normalizeTechniquesArray(column.techniques)
        })),
        stroke_pattern: normalizedStroke.join(""),
        stroke_tokens: normalizedStroke,
        content: serializeLine(line)
      };
    });
    const lyrics = serializedLines.map(item => item.content).join("\n");

    const chords = collectActiveSlotEntries().map(entry => {
      const shape = shapes.get(entry.slotKey) || buildDefaultShapeForChord(entry.chordName, entry.slotKey);
      return {
        chord_name: entry.chordName,
        slot_key: entry.slotKey,
        base_fret: shape.base_fret,
        positions: shape.positions,
        fingers: shape.fingers
      };
    });

    isSaving = true;
    syncSaveButtonState();
    status.textContent = "";

    try {
      const response = await fetch(`/api/songs/${songId}/editor`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          title,
          artist,
          capo,
          my_capo: myCapo,
          basic_stroke: normalizedBasicStroke.join(""),
          basic_stroke_tokens: normalizedBasicStroke,
          mobile_scroll_speed: mobileScrollSpeed,
          pc_scroll_speed: pcScrollSpeed,
          stroke,
          lyrics,
          lines: serializedLines,
          chords
        })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "保存できませんでした。");
      }

      isDirty = false;
      status.textContent = "保存しました！演奏画面に移動します...";
      location.href = `play.html?id=${encodeURIComponent(songId)}`;

    } catch (error) {
      console.error(error);
      alert(error.message);
    } finally {
      isSaving = false;
      syncSaveButtonState();
    }
  });

  renderBasicStrokeEditor();
  syncSaveButtonState();
  loadSong();
});