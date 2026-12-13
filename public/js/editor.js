document.addEventListener("DOMContentLoaded", () => {
  const params = new URLSearchParams(window.location.search);
  const songId = params.get("id");

  const form = document.getElementById("editorForm");
  const titleInput = document.getElementById("editorTitle");
  const artistInput = document.getElementById("editorArtist");
  const capoInput = document.getElementById("editorCapo");
  const myCapoInput = document.getElementById("editorMyCapo");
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

  const SECTION_OPTIONS = ["イントロ", "歌詞", "間奏", "アウトロ"];
  const PLAY_STYLE_OPTIONS = ["ストローク", "アルペジオ"];
  const ARPEGGIO_DEFAULT_STEPS = 8;
  const ARPEGGIO_MIN_STEPS = 4;
  const ARPEGGIO_MAX_STEPS = 16;

  let lines = [];
  let activeTarget = null;
  let isDirty = false;
  let isSaving = false;

  // 登録済みの押さえ方（コード名 → { chord_name, base_fret, positions, fingers }）
  const shapes = new Map();
  // 編集中の押さえ方
  let shapeEditing = null;

  function normalizeSection(rawSection) {
    const value = typeof rawSection === "string" ? rawSection.trim() : "";
    return SECTION_OPTIONS.includes(value) ? value : "歌詞";
  }

  // アルペジオ以外はストローク扱い
  function normalizePlayStyle(rawStyle) {
    return rawStyle === "アルペジオ" ? "アルペジオ" : "ストローク";
  }

  function createEmptyArpeggio() {
    return Array.from({ length: ARPEGGIO_DEFAULT_STEPS }, () => []);
  }

  function copyArpeggio(arpeggio) {
    return Array.isArray(arpeggio)
      ? arpeggio.map(step => (Array.isArray(step) ? [...step] : []))
      : [];
  }

  function createLine(section = "歌詞", playStyle = "ストローク") {
    const style = normalizePlayStyle(playStyle);
    return {
      section: normalizeSection(section),
      playStyle: style,
      arpeggio: style === "アルペジオ" ? createEmptyArpeggio() : [],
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

  // コード名の基準（ここ1か所だけ。server.js の nameRegex と同じ形）
  const CHORD_NAME_PATTERN = "[A-Ga-g](?:#|b)?[a-zA-Z0-9+#/()-]*";
  const CHORD_NAME_REGEX = new RegExp(`^${CHORD_NAME_PATTERN}$`);

  // コード記法を解析して、歌詞とコード位置に分ける
  function parseLine(content, section = "歌詞", playStyle = "ストローク", arpeggio = []) {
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

    const style = normalizePlayStyle(playStyle);
    let steps = copyArpeggio(arpeggio);
    if (style === "アルペジオ" && steps.length === 0) {
      steps = createEmptyArpeggio();
    }

    return {
      section: normalizeSection(section),
      playStyle: style,
      arpeggio: steps,
      text,
      chords
    };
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

  function uniqueChordNames(chords) {
    const names = [];

    [...chords]
      .sort((a, b) => a.position - b.position)
      .forEach(chord => {
        if (!names.includes(chord.name)) names.push(chord.name);
      });

    return names;
  }

  function createDiagramItem(name) {
    const shape = shapes.get(name);

    const item = document.createElement("button");
    item.type = "button";
    item.addEventListener("click", () => openShapeEditor(name));

    if (shape && window.ChordDiagram && typeof ChordDiagram.render === "function") {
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

  function createAboveChordDiagram(name) {
    const shape = shapes.get(name);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "token-above-diagram";
    btn.title = `${name}の押さえ方を編集`;
    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      openShapeEditor(name);
    });

    if (shape && window.ChordDiagram && typeof ChordDiagram.render === "function") {
      btn.appendChild(ChordDiagram.render(shape));
    } else {
      btn.classList.add("is-missing");
      btn.textContent = "＋図";
    }

    return btn;
  }

  function renderShapeList() {
    if (!shapeList) return;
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

  function openShapeEditor(name) {
    const existing = shapes.get(name);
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

  function renderShapePicker() {
    if (!shapeEditing) return;

    const { base_fret, positions, fingers } = shapeEditing;
    const stringNames = ["6弦", "5弦", "4弦", "3弦", "2弦", "1弦"];

    shapePicker.replaceChildren();
    shapePicker.classList.toggle("is-nut", base_fret === 1);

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

  // 1文字＝1ブロック（上にコード図、その下にコード名/＋、一番下に文字）を縦セットにして並べる
  function renderTokenStrip(line, tokenStrip) {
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
        chordBox.appendChild(createAboveChordDiagram(chord.name));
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
        openChordPicker(line, i);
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
  // アルペジオの編集（上が1弦、下が6弦。左から順に弾く）
  // ==============================

  function createSmallButton(text, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "line-action-button";
    button.textContent = text;
    button.addEventListener("click", onClick);
    return button;
  }

  function createArpeggioPanel(line) {
    const panel = document.createElement("div");
    panel.className = "arp-panel";

    function render(scrollLeft = 0) {
      panel.replaceChildren();

      const header = document.createElement("div");
      header.className = "arp-header";

      const title = document.createElement("span");
      title.className = "arp-title";
      title.textContent = `アルペジオ（${line.arpeggio.length}マス・左から順に弾く）`;

      const scroll = document.createElement("div");
      scroll.className = "arp-scroll";

      const minusButton = createSmallButton("− 減らす", () => {
        if (line.arpeggio.length <= ARPEGGIO_MIN_STEPS) return;
        line.arpeggio.pop();
        markDirty();
        render(scroll.scrollLeft);
      });
      minusButton.disabled = line.arpeggio.length <= ARPEGGIO_MIN_STEPS;

      const plusButton = createSmallButton("＋ 増やす", () => {
        if (line.arpeggio.length >= ARPEGGIO_MAX_STEPS) return;
        line.arpeggio.push([]);
        markDirty();
        render(scroll.scrollLeft);
      });
      plusButton.disabled = line.arpeggio.length >= ARPEGGIO_MAX_STEPS;

      const clearButton = createSmallButton("クリア", () => {
        line.arpeggio = line.arpeggio.map(() => []);
        markDirty();
        render(scroll.scrollLeft);
      });

      header.append(title, minusButton, plusButton, clearButton);

      const grid = document.createElement("div");
      grid.className = "arp-grid";

      // 一番上の番号の行
      const numberRow = document.createElement("div");
      numberRow.className = "arp-row";

      const corner = document.createElement("span");
      corner.className = "arp-string-label";
      numberRow.appendChild(corner);

      line.arpeggio.forEach((_, stepIndex) => {
        const number = document.createElement("span");
        number.className = "arp-number";
        number.textContent = String(stepIndex + 1);
        numberRow.appendChild(number);
      });

      grid.appendChild(numberRow);

      for (let stringNumber = 1; stringNumber <= 6; stringNumber++) {
        const row = document.createElement("div");
        row.className = "arp-row";

        const label = document.createElement("span");
        label.className = "arp-string-label";
        label.textContent = `${stringNumber}弦`;
        row.appendChild(label);

        line.arpeggio.forEach((step, stepIndex) => {
          const cell = document.createElement("button");
          cell.type = "button";
          cell.className = "arp-cell";
          cell.ariaLabel = `${stepIndex + 1}番目 ${stringNumber}弦`;

          const selected = step.includes(stringNumber);
          cell.classList.toggle("is-on", selected);
          cell.setAttribute("aria-pressed", String(selected));

          cell.addEventListener("click", () => {
            const found = step.indexOf(stringNumber);
            if (found === -1) {
              step.push(stringNumber);
            } else {
              step.splice(found, 1);
            }
            const isOn = found === -1;
            cell.classList.toggle("is-on", isOn);
            cell.setAttribute("aria-pressed", String(isOn));
            markDirty();
          });

          row.appendChild(cell);
        });

        grid.appendChild(row);
      }

      scroll.appendChild(grid);
      panel.append(header, scroll);
      scroll.scrollLeft = scrollLeft;
    }

    render();
    return panel;
  }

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

  function createPlayStyleSelect(line) {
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
      line.playStyle = normalizePlayStyle(select.value);
      if (line.playStyle === "アルペジオ" && line.arpeggio.length === 0) {
        line.arpeggio = createEmptyArpeggio();
      }
      markDirty();
      renderLines();
    });

    return select;
  }

  // 1行分の編集UI（ヘッダー＋横スクロール領域）を生成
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
    leftMeta.appendChild(createPlayStyleSelect(line));

    const actions = document.createElement("div");
    actions.className = "line-actions";

    const upButton = document.createElement("button");
    upButton.type = "button";
    upButton.className = "line-action-button";
    upButton.textContent = "↑";
    upButton.title = "上の行と入れ替え";
    upButton.disabled = index === 0;
    upButton.addEventListener("click", () => {
      if (index === 0) return;
      [lines[index - 1], lines[index]] = [lines[index], lines[index - 1]];
      markDirty();
      renderLines();
    });

    const downButton = document.createElement("button");
    downButton.type = "button";
    downButton.className = "line-action-button";
    downButton.textContent = "↓";
    downButton.title = "下の行と入れ替え";
    downButton.disabled = index === lines.length - 1;
    downButton.addEventListener("click", () => {
      if (index >= lines.length - 1) return;
      [lines[index], lines[index + 1]] = [lines[index + 1], lines[index]];
      markDirty();
      renderLines();
    });

    const duplicateButton = document.createElement("button");
    duplicateButton.type = "button";
    duplicateButton.className = "line-action-button";
    duplicateButton.textContent = "複製";
    duplicateButton.title = "この行を下に複製";
    duplicateButton.addEventListener("click", () => {
      const cloned = {
        section: normalizeSection(line.section),
        playStyle: normalizePlayStyle(line.playStyle),
        arpeggio: copyArpeggio(line.arpeggio),
        text: line.text,
        chords: line.chords.map(c => ({ ...c }))
      };
      lines.splice(index + 1, 0, cloned);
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
      } else {
        lines.splice(index, 1);
      }
      markDirty();
      renderLines();
    });

    actions.append(upButton, downButton, duplicateButton, deleteButton);
    header.append(leftMeta, actions);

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
    textarea.placeholder = line.section === "歌詞"
      ? "ここに歌詞を入力してください"
      : `${line.section}のメモや拍・歌詞があれば入力（空欄でも可）`;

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

      markDirty();
      renderTokenStrip(line, tokenStrip);
      renderShapeList();
    });

    renderTokenStrip(line, tokenStrip);

    editRow.appendChild(textarea);
    content.append(tokenStrip, editRow);
    scroll.appendChild(content);
    row.append(header, scroll);

    // ここで編集方法が分かれる：アルペジオの行だけマス目を追加
    if (line.playStyle === "アルペジオ") {
      row.appendChild(createArpeggioPanel(line));
    }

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

      group.entries.forEach(({ line, index }, entryIdx) => {
        const rowEl = createLineRowElement(line, index, {
          showSectionLabel: entryIdx === 0
        });
        groupWrapper.appendChild(rowEl);
      });

      lineList.appendChild(groupWrapper);
    });

    restoreScrollPositions(scrollMap);
    renderShapeList();
  }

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

    if (!shapes.has(chordName)) {
      const preset = ChordLibrary.lookup(chordName);
      if (preset) shapes.set(chordName, ChordDiagram.normalizeShape(preset));
    }

    markDirty();
    renderLines();
    closeChordPicker();
  });

  removeChordButton.addEventListener("click", () => {
    if (!activeTarget) return;

    const { line, position } = activeTarget;

    line.chords = line.chords.filter(
      chord => chord.position !== position
    );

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

    markDirty();
    closeShapeEditor();
    renderLines();
  });

  removeShapeButton.addEventListener("click", () => {
    if (!shapeEditing) return;

    shapes.delete(shapeEditing.name);

    markDirty();
    closeShapeEditor();
    renderLines();
  });

  addLineButton.addEventListener("click", () => {
    lines.push(createLine(addSectionSelect?.value, addPlayStyleSelect?.value));
    markDirty();
    renderLines();

    const textareas = lineList.querySelectorAll(".line-textarea");
    textareas[textareas.length - 1]?.focus();
  });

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

      if (strokeInput) {
        const firstStroke = Array.isArray(song.strokes) ? song.strokes[0] : null;
        strokeInput.value = firstStroke?.pattern || firstStroke?.stroke || "";
      }

      shapes.clear();
      (song.chords || []).forEach(row => {
        const shape = ChordDiagram.normalizeShape(row);
        shapes.set(shape.chord_name, shape);
      });

      lines = (song.lines || []).map(item =>
        parseLine(
          item.content || "",
          item.section || "歌詞",
          item.play_style,
          item.arpeggio
        )
      );

      if (lines.length === 0) {
        lines = [createLine()];
      }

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

    const serializedLines = lines.map(line => ({
      section: normalizeSection(line.section),
      play_style: normalizePlayStyle(line.playStyle),
      arpeggio: line.arpeggio,
      content: serializeLine(line)
    }));
    const lyrics = serializedLines.map(item => item.content).join("\n");

    const chords = Array.from(shapes.values()).map(shape => ({
      chord_name: shape.chord_name,
      base_fret: shape.base_fret,
      positions: shape.positions,
      fingers: shape.fingers
    }));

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

  syncSaveButtonState();
  loadSong();
});