document.addEventListener("DOMContentLoaded", () => {
  const params = new URLSearchParams(window.location.search);
  const songId = params.get("id");

  const form = document.getElementById("editorForm");
  const titleInput = document.getElementById("editorTitle");
  const artistInput = document.getElementById("editorArtist");
  const capoInput = document.getElementById("editorCapo");
  const lineList = document.getElementById("lineList");
  const addLineButton = document.getElementById("addLineButton");
  const status = document.getElementById("editorStatus");
  const saveButton = document.getElementById("saveButton");

  const chordModal = document.getElementById("chordModal");
  const chordSelect = document.getElementById("chordSelect");
  const customChord = document.getElementById("customChord");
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

  let lines = [];
  let activeTarget = null;

  // 登録済みの押さえ方（コード名 → { chord_name, base_fret, positions, fingers }）
  const shapes = new Map();
  // 編集中の押さえ方
  let shapeEditing = null;

  if (!songId || !/^\d+$/.test(songId) || Number(songId) <= 0) {
    alert("曲が指定されていません。");
    location.href = "/";
    return;
  }

  document.getElementById("backButton").addEventListener("click", () => {
    location.href = "/";
  });

  // コード名の基準（ここ1か所だけ。server.js の nameRegex と同じ形）
  // 歌詞の解析と、コード追加時の入力チェックの両方でこれを使う
  const CHORD_NAME_PATTERN = "[A-Ga-g](?:#|b)?[a-zA-Z0-9+#/()-]*";
  const CHORD_NAME_REGEX = new RegExp(`^${CHORD_NAME_PATTERN}$`);

  // コード記法を解析して、歌詞とコード位置に分ける
  function parseLine(content) {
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

    return { text, chords };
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

  // 文字幅（px）を、歌詞欄と同じフォントで実測する。
  // 「ch」だと全角文字の幅が実際の描画とずれるため、ピクセルで揃える。
  // ※ フォントは editor.css の .line-textarea（16px monospace）と同じにすること
  const LINE_FONT = "16px monospace";
  const END_SLOT_WIDTH = 24; // 行末の＋ボタンの幅
  const measureContext = document.createElement("canvas").getContext("2d");
  measureContext.font = LINE_FONT;
  const widthCache = new Map();

  function characterWidth(character) {
    if (!widthCache.has(character)) {
      widthCache.set(character, measureContext.measureText(character).width);
    }
    return widthCache.get(character);
  }

  // ==============================
  // コード図
  // ==============================

  // 行で使っているコード名を、出てくる順・重複なしで返す
  function uniqueChordNames(chords) {
    const names = [];

    [...chords]
      .sort((a, b) => a.position - b.position)
      .forEach(chord => {
        if (!names.includes(chord.name)) names.push(chord.name);
      });

    return names;
  }

  // コード図1つ分（登録済みなら図、未登録なら「未登録」ボタン）
  function createDiagramItem(name) {
    const shape = shapes.get(name);

    const item = document.createElement("button");
    item.type = "button";
    item.addEventListener("click", () => openShapeEditor(name));

    if (shape) {
      item.className = "diagram-item";
      item.title = `${name}の押さえ方を編集`;
      item.appendChild(ChordDiagram.render(shape));
    } else {
      item.className = "diagram-item diagram-missing";
      item.title = `${name}の押さえ方を登録`;

      const label = document.createElement("strong");
      label.textContent = name;

      const note = document.createElement("span");
      note.textContent = "＋ 登録";

      item.append(label, note);
    }

    return item;
  }

  // 歌詞1行の上に、その行のコード図を並べる
  function renderDiagramStrip(line, strip) {
    strip.replaceChildren();

    const names = uniqueChordNames(line.chords);
    strip.hidden = names.length === 0;

    names.forEach(name => {
      strip.appendChild(createDiagramItem(name));
    });
  }

  // 「コードの押さえ方」カード（曲全体のコード一覧）
  function renderShapeList() {
    shapeList.replaceChildren();

    const names = [];

    lines.forEach(line => {
      uniqueChordNames(line.chords).forEach(name => {
        if (!names.includes(name)) names.push(name);
      });
    });

    shapes.forEach((_, name) => {
      if (!names.includes(name)) names.push(name);
    });

    if (names.length === 0) {
      const empty = document.createElement("p");
      empty.className = "shape-empty";
      empty.textContent = "歌詞にコードを追加すると、ここに表示されます。";
      shapeList.appendChild(empty);
      return;
    }

    names.forEach(name => {
      shapeList.appendChild(createDiagramItem(name));
    });
  }

  // 押さえ方の編集画面を開く
  function openShapeEditor(name) {
    const existing = shapes.get(name);

    // 未登録なら、標準の押さえ方があればそれを初期値にする
    const source = existing || ChordLibrary.lookup(name);

    shapeEditing = {
      name,
      base_fret: source ? source.base_fret : 1,
      positions: source ? [...source.positions] : [-1, -1, -1, -1, -1, -1],
      fingers: source ? [...source.fingers] : [0, 0, 0, 0, 0, 0]
    };

    shapeModalTitle.textContent = `${name} の押さえ方`;
    shapeBaseFret.value = shapeEditing.base_fret;
    removeShapeButton.hidden = !existing;

    renderShapePicker();
    shapeModal.hidden = false;
  }

  function closeShapeEditor() {
    shapeModal.hidden = true;
    shapeEditing = null;
  }

  // クリックで押さえ方を入力する指板を描く
  function renderShapePicker() {
    if (!shapeEditing) return;

    const { base_fret, positions, fingers } = shapeEditing;
    const stringNames = ["6弦", "5弦", "4弦", "3弦", "2弦", "1弦"];

    shapePicker.replaceChildren();
    shapePicker.classList.toggle("is-nut", base_fret === 1);

    // 1段目：×（弾かない）／○（開放）
    positions.forEach((position, s) => {
      const marker = document.createElement("button");
      marker.type = "button";
      marker.className = "shape-marker";
      marker.title = `${stringNames[s]}：クリックで ×／○ を切り替え`;
      marker.textContent = position === -1 ? "×" : position === 0 ? "○" : "";

      marker.addEventListener("click", () => {
        positions[s] = positions[s] === -1 ? 0 : -1;
        fingers[s] = 0;
        renderShapePicker();
      });

      shapePicker.appendChild(marker);
    });

    // 2段目以降：5フレット分
    for (let r = 0; r < ChordDiagram.FRET_COUNT; r++) {
      const fret = base_fret + r;

      positions.forEach((position, s) => {
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "shape-cell";
        cell.title = `${stringNames[s]} ${fret}フレット`;

        if (position === fret) {
          const dot = document.createElement("span");
          dot.className = "shape-dot";
          dot.textContent = fingers[s] > 0 ? String(fingers[s]) : "";
          cell.appendChild(dot);
        }

        // 押さえる → 指番号 1→2→3→4 → 解除（開放）の順に切り替わる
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
      });
    }
  }

  // 文字の上に＋ボタンを並べる
  function renderToolbar(line, toolbar) {
    toolbar.replaceChildren();

    const chars = Array.from(line.text);

    for (let i = 0; i <= chars.length; i++) {
      const slot = document.createElement("div");
      slot.className = "character-slot";

      const button = document.createElement("button");
      button.type = "button";
      button.className = "character-chord-button";

      const chord = line.chords.find(item => item.position === i);

      if (chord) {
        button.textContent = chord.name;
        button.classList.add("has-chord");
        button.title = `${chord.name}を変更・削除`;
      } else {
        button.textContent = "+";
        button.title = i === chars.length
          ? "行末にコードを追加"
          : `「${chars[i]}」の前にコードを追加`;
      }

      const width = i < chars.length
        ? characterWidth(chars[i])
        : END_SLOT_WIDTH;

      slot.style.width = `${width}px`;

      button.addEventListener("click", () => {
        openChordPicker(line, i);
      });

      slot.appendChild(button);
      toolbar.appendChild(slot);
    }
  }

  // 歌詞の1行を画面に作る
  function createLine(line, index) {
    const wrapper = document.createElement("div");
    wrapper.className = "lyric-line";

    const header = document.createElement("div");
    header.className = "line-header";

    const number = document.createElement("span");
    number.className = "line-number";
    number.textContent = `LINE ${index + 1}`;

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "delete-line-button";
    deleteButton.textContent = "この行を削除";

    deleteButton.addEventListener("click", () => {
      if (lines.length === 1) {
        lines[0] = { text: "", chords: [] };
      } else {
        lines.splice(index, 1);
      }
      renderLines();
    });

    header.append(number, deleteButton);

    // この行のコード図（歌詞の上に並べる）
    const strip = document.createElement("div");
    strip.className = "line-diagrams";
    renderDiagramStrip(line, strip);

    const scroll = document.createElement("div");
    scroll.className = "line-scroll";

    const content = document.createElement("div");
    content.className = "line-content";

    const toolbar = document.createElement("div");
    toolbar.className = "character-toolbar";

    const textarea = document.createElement("textarea");
    textarea.className = "line-textarea";
    textarea.rows = 1;
    textarea.value = line.text;
    textarea.placeholder = "ここに歌詞を入力してください";

    function updateWidth() {
      const textWidth = Array.from(line.text)
        .reduce((sum, character) => sum + characterWidth(character), 0);

      // 文字幅 ＋ 左右の余白（12px×2）＋ 枠線（1px×2）＋ 行末の＋ボタン
      const width = `${Math.ceil(Math.max(textWidth + 26 + END_SLOT_WIDTH, 280))}px`;
      textarea.style.width = width;
      content.style.width = width;
    }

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

      line.chords = line.chords
        .map(chord => {
          if (chord.position < prefix) {
            return chord;
          }

          if (chord.position >= oldSuffixStart) {
            return {
              ...chord,
              position: chord.position + shift
            };
          }

          return null;
        })
        .filter(Boolean);

      line.text = newText;

      updateWidth();
      renderToolbar(line, toolbar);

      // 文字の編集でコードが消えることがあるので、コード図も更新
      renderDiagramStrip(line, strip);
      renderShapeList();
    });

    updateWidth();
    renderToolbar(line, toolbar);

    content.append(toolbar, textarea);
    scroll.appendChild(content);
    wrapper.append(header, strip, scroll);

    return wrapper;
  }

  function renderLines() {
    lineList.replaceChildren();

    lines.forEach((line, index) => {
      lineList.appendChild(createLine(line, index));
    });

    renderShapeList();
  }

  // コード選択画面を開く
  function openChordPicker(line, position) {
    activeTarget = { line, position };

    const existing = line.chords.find(
      chord => chord.position === position
    );

    customChord.value = "";

    if (existing) {
      const optionExists = Array.from(chordSelect.options)
        .some(option => option.value === existing.name);

      chordSelect.value = optionExists ? existing.name : "";
      if (!optionExists) customChord.value = existing.name;
      removeChordButton.hidden = false;
    } else {
      chordSelect.selectedIndex = 0;
      removeChordButton.hidden = true;
    }

    chordModal.hidden = false;
  }

  function closeChordPicker() {
    chordModal.hidden = true;
    activeTarget = null;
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

  // 選んだコードを配置する
  applyChordButton.addEventListener("click", () => {
    if (!activeTarget) return;

    const custom = customChord.value.trim();
    const chordName = custom || chordSelect.value;

    if (!CHORD_NAME_REGEX.test(chordName)) {
      alert("コード名を確認してください。例：C、Am、C#m7");
      return;
    }

    const { line, position } = activeTarget;

    line.chords = line.chords.filter(
      chord => chord.position !== position
    );

    line.chords.push({
      position,
      name: chordName
    });

    line.chords.sort((a, b) => a.position - b.position);

    // まだ押さえ方が未登録なら、標準の押さえ方を自動で設定する
    // （登録済みの押さえ方は上書きしない）
    if (!shapes.has(chordName)) {
      const preset = ChordLibrary.lookup(chordName);
      if (preset) shapes.set(chordName, ChordDiagram.normalizeShape(preset));
    }

    renderLines();
    closeChordPicker();
  });

  // コードを削除する
  removeChordButton.addEventListener("click", () => {
    if (!activeTarget) return;

    const { line, position } = activeTarget;

    line.chords = line.chords.filter(
      chord => chord.position !== position
    );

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

  // 開始フレットを変えたら指板を描き直す
  shapeBaseFret.addEventListener("input", () => {
    if (!shapeEditing) return;

    const value = Number(shapeBaseFret.value);

    if (Number.isInteger(value) && value >= 1 && value <= 20) {
      shapeEditing.base_fret = value;
      renderShapePicker();
    }
  });

  // 登録
  applyShapeButton.addEventListener("click", () => {
    if (!shapeEditing) return;

    const { name, base_fret, positions, fingers } = shapeEditing;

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

    shapes.set(name, {
      chord_name: name,
      base_fret,
      positions: [...positions],
      fingers: positions.map((position, s) => (position > 0 ? fingers[s] : 0))
    });

    closeShapeEditor();
    renderLines();
  });

  // 登録を削除
  removeShapeButton.addEventListener("click", () => {
    if (!shapeEditing) return;

    shapes.delete(shapeEditing.name);

    closeShapeEditor();
    renderLines();
  });

  // 歌詞の行を追加
  addLineButton.addEventListener("click", () => {
    lines.push({ text: "", chords: [] });
    renderLines();

    const lastLine = lineList.lastElementChild;
    lastLine?.querySelector("textarea")?.focus();
  });

  // 曲データを読み込む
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

      // 登録済みの押さえ方
      shapes.clear();
      (song.chords || []).forEach(row => {
        const shape = ChordDiagram.normalizeShape(row);
        shapes.set(shape.chord_name, shape);
      });

      lines = (song.lines || []).map(item =>
        parseLine(item.content || "")
      );

      if (lines.length === 0) {
        lines = [{ text: "", chords: [] }];
      }

      renderLines();

    } catch (error) {
      console.error(error);
      alert(error.message);
      location.href = "/";
    }
  }

  // 保存
  form.addEventListener("submit", async event => {
    event.preventDefault();

    const title = titleInput.value.trim();
    const artist = artistInput.value.trim();
    const capoText = capoInput.value.trim();
    const capo = Number(capoText);

    if (!title || !artist || capoText === "") {
      alert("曲名・アーティスト名・カポを入力してください。");
      return;
    }

    if (!Number.isInteger(capo) || capo < 0 || capo > 12) {
      alert("カポは0〜12の整数で入力してください。");
      capoInput.focus();
      return;
    }

    const lyrics = lines.map(serializeLine).join("\n");

    // 押さえ方（コード図）
    const chords = Array.from(shapes.values()).map(shape => ({
      chord_name: shape.chord_name,
      base_fret: shape.base_fret,
      positions: shape.positions,
      fingers: shape.fingers
    }));

    saveButton.disabled = true;
    saveButton.textContent = "保存中...";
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
          lyrics,
          chords
        })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "保存できませんでした。");
      }

      status.textContent = "保存しました！";
      alert("曲情報・歌詞・コード位置・コード図を保存しました！");

    } catch (error) {
      console.error(error);
      alert(error.message);
    } finally {
      saveButton.disabled = false;
      saveButton.textContent = "保存する";
    }
  });

  loadSong();
});