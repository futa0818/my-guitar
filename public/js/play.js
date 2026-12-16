document.addEventListener("DOMContentLoaded", () => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(window.location.search);
  const songId = params.get("id");

  const titleElement = $("songTitle");
  const artistElement = $("songArtist");
  const capoElement = $("songCapo");
  const myCapoElement = $("songMyCapo");
  const mobileScrollSpeedElement = $("songMobileScrollSpeed");
  const pcScrollSpeedElement = $("songPcScrollSpeed");
  const basicStrokeElement = $("songBasicStroke");
  const lineList = $("lineList");
  const status = $("playStatus");
  const editButton = $("editButton");

  const autoScrollToggle = $("autoScrollToggle");
  const speedRange = $("speedRange");
  const speedDownButton = $("speedDownButton");
  const speedUpButton = $("speedUpButton");
  const speedValue = $("speedValue");
  const scrollTopButton = $("scrollTopButton");

  const CHORD_NAME_PATTERN = "[A-Ga-g](?:#|b)?[a-zA-Z0-9+#/()-]*";
  const CHORD_NAME_REGEX = new RegExp(`\\[(${CHORD_NAME_PATTERN})\\]`, "g");
  const ALLOWED_SECTIONS = new Set(["イントロ", "アウトロ", "歌詞", "間奏"]);
  // 歌詞を表示しないセクション
  const INSTRUMENTAL_SECTIONS = new Set(["イントロ", "間奏", "アウトロ"]);
  const STROKE_TOKENS = ["⬆️", "⬇️", "⇧", "⇩", "◻︎", "✖︎", "｜"];
  const STROKE_TOKEN_SET = new Set(STROKE_TOKENS);
  const STROKE_TOKEN_REGEX = /(?:⬆️|⬇️|⇧|⇩|◻︎|✖︎|｜|⬆|⬇|◻|✖)/g;
  const STROKE_ALIAS_MAP = new Map([
    ["⬆", "⬆️"],
    ["⬇", "⬇️"],
    ["◻", "◻︎"],
    ["✖", "✖︎"]
  ]);

  const shapesBySlot = new Map();
  const shapesByChordName = new Map();
  let currentGroups = [];
  let resizeRafId = null;
  let sheetResizeObserver = null;

  const SPEED_STEPS = 20;
  const DEFAULT_SPEED_LEVEL = 6;
  const MIN_SPEED_PX_PER_SEC = 8;
  const MAX_SPEED_PX_PER_SEC = 95;

  let isScrolling = false;
  let rafId = null;
  let lastTimestamp = null;
  let fractionalScroll = 0;

  if (!songId || !/^\d+$/.test(songId) || Number(songId) <= 0) {
    showError("曲が指定されていません。ホームに戻って曲を選択してください。");
    return;
  }

  $("backButton").addEventListener("click", () => {
    window.location.href = "/#songs";
  });

  editButton.addEventListener("click", () => {
    window.location.href = `editor.html?id=${encodeURIComponent(songId)}`;
  });

  function showError(message) {
    status.textContent = message;
    status.classList.add("is-error");
    lineList.replaceChildren();
  }

  function formatCapoLabel(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return "—";
    return num === 0 ? "なし" : `${num} フレット`;
  }

  function formatScrollSpeedLabel(value) {
    if (value === null || value === undefined || value === "") return "—";
    const num = Number(value);
    if (!Number.isInteger(num) || num < 1 || num > 20) return "—";
    return `${num}/20`;
  }

  function normalizeSection(rawSection) {
    const value = typeof rawSection === "string" ? rawSection.trim() : "";
    return ALLOWED_SECTIONS.has(value) ? value : "歌詞";
  }

  // アルペジオ以外はストローク扱い
  function normalizePlayStyle(rawStyle) {
    return rawStyle === "アルペジオ" ? "アルペジオ" : "ストローク";
  }

  function canonicalizeStrokeToken(rawToken) {
    if (typeof rawToken !== "string") return "";
    const trimmed = rawToken.trim();
    if (STROKE_TOKEN_SET.has(trimmed)) return trimmed;
    return STROKE_ALIAS_MAP.get(trimmed) || "";
  }

  function parseStrokeTokenList(raw) {
    if (Array.isArray(raw)) {
      return raw.map(canonicalizeStrokeToken).filter(Boolean);
    }
    if (typeof raw === "string") {
      const matches = raw.match(STROKE_TOKEN_REGEX) || [];
      return matches.map(canonicalizeStrokeToken).filter(Boolean);
    }
    return [];
  }

  function normalizeStrokeTokens(rawLine) {
    const raw = rawLine?.stroke_tokens ?? rawLine?.stroke_pattern ?? rawLine?.strokePattern ?? "";
    return parseStrokeTokenList(raw);
  }

  function renderBasicStroke(song) {
    if (!basicStrokeElement) return;
    const raw = song?.basic_stroke_tokens ?? song?.basic_stroke ?? "";
    const tokens = parseStrokeTokenList(raw);

    basicStrokeElement.replaceChildren();

    if (tokens.length === 0) {
      const empty = document.createElement("span");
      empty.className = "play-basic-stroke-empty";
      empty.textContent = "—";
      basicStrokeElement.appendChild(empty);
      return;
    }

    tokens.forEach(token => {
      const chip = document.createElement("span");
      chip.className = "play-stroke-token";
      chip.textContent = token;
      basicStrokeElement.appendChild(chip);
    });
  }

  function normalizeTechnique(rawTech) {
    return rawTech === "H" || rawTech === "P" || rawTech === "S" ? rawTech : "";
  }

  // 列と次の列の「間」に設定された H/P/S を取得する
  function getColumnTechnique(column) {
    if (!column || !Array.isArray(column.techniques)) return "";
    return normalizeTechnique(column.techniques[0]);
  }

  function makeStrokeSlotKey(lineIndex, position) {
    return `line:${lineIndex}:stroke:pos:${position}`;
  }

  function makeInstrumentalSlotKey(lineIndex, chordIndex) {
    return `line:${lineIndex}:inst:idx:${chordIndex}`;
  }

  function makeArpeggioSlotKey(lineIndex, colIndex) {
    return `line:${lineIndex}:arp:col:${colIndex}`;
  }

  // 保存形式の [C] などを、歌詞本文とコードの配置位置に分ける。
  // position は Array.from() 基準なので、日本語や絵文字も文字単位で扱う。
  function parseLine(content) {
    const chords = [];
    let text = "";
    let lastIndex = 0;
    let match;
    const regex = new RegExp(CHORD_NAME_REGEX.source, "g");

    while ((match = regex.exec(content)) !== null) {
      text += content.slice(lastIndex, match.index);
      chords.push({
        position: Array.from(text).length,
        name: match[1]
      });
      lastIndex = regex.lastIndex;
    }

    text += content.slice(lastIndex);
    return { text, chords };
  }

  function resolveShape(slotKey, name) {
    if (slotKey && shapesBySlot.has(slotKey)) {
      const slotShape = shapesBySlot.get(slotKey);
      if (!name || slotShape.chord_name === name) {
        return { ...slotShape, display_name: name || slotShape.chord_name };
      }
    }
    if (name && shapesByChordName.has(name)) {
      const chordShape = shapesByChordName.get(name);
      return { ...chordShape, display_name: name };
    }
    return null;
  }

  function createChordNode(name, slotKey = "") {
    const shape = resolveShape(slotKey, name);
    if (shape && window.ChordDiagram && typeof ChordDiagram.render === "function") {
      return ChordDiagram.render(shape);
    }

    const label = document.createElement("span");
    label.className = "play-chord-name";
    label.textContent = name;
    label.title = `${name}（押さえ方未登録）`;
    return label;
  }

  // 1文字＝1ブロック（コード図＋その下の文字）の配列を生成する
  function buildTokenUnits(line, lineIndex) {
    const units = [];
    const chars = Array.from(line.text);
    const chordsByPosition = new Map();

    line.chords.forEach(chord => {
      if (!chordsByPosition.has(chord.position)) {
        chordsByPosition.set(chord.position, []);
      }
      chordsByPosition.get(chord.position).push(chord.name);
    });

    for (let index = 0; index < chars.length; index++) {
      const unit = document.createElement("div");
      unit.className = "play-token-unit";

      const chordBox = document.createElement("div");
      chordBox.className = "play-token-chord";

      const names = chordsByPosition.get(index) || [];
      const slotKey = makeStrokeSlotKey(lineIndex, index);
      names.forEach(name => {
        chordBox.appendChild(createChordNode(name, slotKey));
      });

      const charBox = document.createElement("div");
      charBox.className = "play-token-char";
      if (chars[index] === " ") {
        charBox.textContent = "␣";
        charBox.classList.add("is-space");
        charBox.title = "半角スペース";
      } else {
        charBox.textContent = chars[index];
      }

      unit.append(chordBox, charBox);
      units.push(unit);
    }

    // 行末にコードが置かれている場合だけ末尾ブロックを追加
    const endNames = chordsByPosition.get(chars.length) || [];
    if (endNames.length > 0) {
      const unit = document.createElement("div");
      unit.className = "play-token-unit";

      const chordBox = document.createElement("div");
      chordBox.className = "play-token-chord";

      const endSlotKey = makeStrokeSlotKey(lineIndex, chars.length);
      endNames.forEach(name => {
        chordBox.appendChild(createChordNode(name, endSlotKey));
      });

      const charBox = document.createElement("div");
      charBox.className = "play-token-char is-space";
      charBox.textContent = "end";

      unit.append(chordBox, charBox);
      units.push(unit);
    }

    return units;
  }

  // 歌詞がない行は、コードだけを順に並べる
  function buildChordOnlyUnits(line, lineIndex) {
    return line.chords.map((chord, idx) => {
      const unit = document.createElement("div");
      unit.className = "play-token-unit";
      unit.style.padding = "0 6px";

      const chordBox = document.createElement("div");
      chordBox.className = "play-token-chord";
      chordBox.appendChild(createChordNode(chord.name, makeInstrumentalSlotKey(lineIndex, idx)));

      unit.appendChild(chordBox);
      return unit;
    });
  }

  function createRowElement(units, strokeTokens = []) {
    const row = document.createElement("div");
    row.className = "play-line-row";

    if (strokeTokens.length > 0) {
      const strokeStrip = document.createElement("div");
      strokeStrip.className = "play-stroke-strip";
      strokeTokens.forEach(token => {
        const chip = document.createElement("span");
        chip.className = "play-stroke-token";
        chip.textContent = token;
        strokeStrip.appendChild(chip);
      });
      row.appendChild(strokeStrip);
    }

    const content = document.createElement("div");
    content.className = "play-line-content";
    units.forEach(unit => content.appendChild(unit));

    row.appendChild(content);
    return row;
  }

  // ==============================
  // アルペジオの表示（上が1弦、下が6弦。左の列から順に弾く）
  // ==============================

  // 末尾の何も入っていない列は表示しない（元の列番号も保持する）
  function trimColumnsWithIndex(columns) {
    let end = columns.length;

    while (end > 0) {
      const column = columns[end - 1];
      const tech = getColumnTechnique(column);
      const empty = !column.chord && !column.lyric && !tech &&
        column.notes.every(note => note === null);
      if (!empty) break;
      end--;
    }

    return columns.slice(0, end).map((column, originalIndex) => ({
      column,
      originalIndex
    }));
  }

  // 歌詞欄の始まり（先頭の列と、コードがある列）
  function isSegmentStart(column, index) {
    return index === 0 || Boolean(column.chord);
  }

  // 1段に入る幅で分ける。できるだけコードの区切りで折り返す
  function splitColumns(items, maxWidth, widthOf) {
    const segments = [];

    items.forEach((item, index) => {
      if (isSegmentStart(item.column, index)) segments.push([]);
      segments[segments.length - 1].push(index);
    });

    const rows = [];
    let current = [];
    let currentWidth = 0;

    function flush() {
      rows.push(current);
      current = [];
      currentWidth = 0;
    }

    segments.forEach(segment => {
      const segmentWidth = segment.reduce(
        (sum, index) => sum + widthOf(items[index].column), 0
      );

      if (current.length > 0 && currentWidth + segmentWidth > maxWidth) {
        flush();
      }

      segment.forEach(index => {
        const width = widthOf(items[index].column);
        if (current.length > 0 && currentWidth + width > maxWidth) {
          flush();
        }
        current.push(index);
        currentWidth += width;
      });
    });

    if (current.length > 0) rows.push(current);

    return rows;
  }

  function findFirstNote(column) {
    if (!column || !Array.isArray(column.notes)) return null;
    for (let i = 0; i < column.notes.length; i++) {
      if (column.notes[i] !== null) {
        return { stringIndex: i, fret: column.notes[i] };
      }
    }
    return null;
  }

  function createTechniqueArcSvg(tech) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 44 10");
    svg.setAttribute("class", "play-arp-arc");
    svg.setAttribute("aria-hidden", "true");

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M 4 9 Q 22 0 40 9");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "#ff8a7a");
    path.setAttribute("stroke-width", "1.8");
    path.setAttribute("stroke-linecap", "round");

    svg.appendChild(path);
    return svg;
  }

  function createSlideOverlay(direction) {
    const overlay = document.createElement("span");
    overlay.className = `play-arp-slide is-${direction}`;
    overlay.setAttribute("aria-hidden", "true");

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 18");

    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    if (direction === "up") {
      line.setAttribute("x1", "3");
      line.setAttribute("y1", "15");
      line.setAttribute("x2", "21");
      line.setAttribute("y2", "3");
    } else {
      line.setAttribute("x1", "3");
      line.setAttribute("y1", "3");
      line.setAttribute("x2", "21");
      line.setAttribute("y2", "15");
    }
    line.setAttribute("stroke", "#ff8a7a");
    line.setAttribute("stroke-width", "2");
    line.setAttribute("stroke-linecap", "round");

    svg.appendChild(line);
    overlay.appendChild(svg);
    return overlay;
  }

  function createArpeggioBlock(items, lineIndex, indexes, labelWidth, widthOf, instrumental) {
    const block = document.createElement("div");
    block.className = "play-arp-block";

    const grid = document.createElement("div");
    grid.className = "play-arp-grid";
    const widths = indexes.map(index => `${widthOf(items[index].column)}px`);
    grid.style.gridTemplateColumns = `${labelWidth}px ${widths.join(" ")}`;

    function place(element, gridColumn, gridRow) {
      element.style.gridColumn = gridColumn;
      element.style.gridRow = String(gridRow);
      grid.appendChild(element);
    }

    for (let stringNumber = 1; stringNumber <= 6; stringNumber++) {
      const label = document.createElement("span");
      label.className = "play-arp-string";
      label.textContent = `${stringNumber}弦`;
      place(label, "1", stringNumber + 1);
    }

    indexes.forEach((itemIndex, i) => {
      const { column, originalIndex } = items[itemIndex];
      const nextItem = i + 1 < indexes.length ? items[indexes[i + 1]] : null;
      const nextColumn = nextItem ? nextItem.column : null;
      // 次の列が存在する「間」に指定された奏法のみ有効とする
      const tech = nextColumn ? getColumnTechnique(column) : "";
      const gridColumn = String(i + 2);

      const head = document.createElement("div");
      head.className = "play-arp-head";
      if (column.chord) {
        const slotKey = makeArpeggioSlotKey(lineIndex, originalIndex);
        head.appendChild(createChordNode(column.chord, slotKey));
      }
      place(head, gridColumn, 1);

      const firstNote = findFirstNote(column);
      const nextNote = findFirstNote(nextColumn);

      column.notes.forEach((note, noteIndex) => {
        const cell = document.createElement("div");
        cell.className = "play-arp-cell";

        if (note !== null) {
          const number = document.createElement("span");
          number.className = "play-arp-number";
          number.textContent = String(note);
          cell.appendChild(number);

          if (tech && firstNote && firstNote.stringIndex === noteIndex) {
            const techLabel = document.createElement("span");
            techLabel.className = "play-arp-tech-label";
            techLabel.textContent = tech;
            cell.appendChild(techLabel);

            if (tech === "H" || tech === "P") {
              cell.appendChild(createTechniqueArcSvg(tech));
            } else if (tech === "S" && nextNote) {
              const direction = nextNote.fret >= note ? "up" : "down";
              cell.appendChild(createSlideOverlay(direction));
            }
          }
        }

        place(cell, gridColumn, noteIndex + 2);
      });
    });

    // コードごとの歌詞
    indexes.forEach((itemIndex, i) => {
      if (instrumental) return;

      const { column } = items[itemIndex];
      const isStart = isSegmentStart(column, itemIndex);

      // 段の先頭が区切りの途中なら、歌詞は前の段に表示済み
      if (!isStart) return;

      let span = 1;
      while (
        i + span < indexes.length &&
        !isSegmentStart(items[indexes[i + span]].column, indexes[i + span])
      ) {
        span++;
      }

      const lyric = document.createElement("div");
      lyric.className = "play-arp-lyric";
      lyric.textContent = column.lyric;
      place(lyric, `${i + 2} / span ${span}`, 8);
    });

    block.appendChild(grid);
    return block;
  }

  function populateArpeggioLine(sheet, rawColumns, lineIndex, availableWidth, instrumental) {
    // 歌詞がない行は、残っている歌詞を無視する
    const items = trimColumnsWithIndex(
      instrumental
        ? rawColumns.map(column => ({ ...column, lyric: "" }))
        : rawColumns
    );
    if (items.length === 0) return;

    const isNarrow = window.innerWidth <= 650;
    const labelWidth = 28;
    const shortWidth = isNarrow ? 34 : 40;
    const padding = isNarrow ? 16 : 28;

    // コード譜の有無に関係なく、すべての列を狭い幅に統一
    const widthOf = () => shortWidth;

    const maxWidth = availableWidth - padding - labelWidth;

    splitColumns(items, maxWidth, widthOf).forEach(indexes => {
      sheet.appendChild(
        createArpeggioBlock(items, lineIndex, indexes, labelWidth, widthOf, instrumental)
      );
    });
  }

  // コンテナ幅を計測し、はみ出すトークンを次の行へ押し出して複数行に分割する
  function populateWrappedLine(sheet, rawLine, lineIndex, availableWidth, instrumental) {
    const parsed = parseLine(rawLine.content || "");
    const strokeTokens = instrumental ? normalizeStrokeTokens(rawLine) : [];
    const units = instrumental
      ? buildChordOnlyUnits(parsed, lineIndex)
      : buildTokenUnits(parsed, lineIndex);

    if (units.length === 0) {
      sheet.appendChild(createRowElement([], strokeTokens));
      return;
    }

    // 計測用に一時配置して各ブロックの幅を取得
    const measureRow = document.createElement("div");
    measureRow.className = "play-line-row is-measuring";
    const measureContent = document.createElement("div");
    measureContent.className = "play-line-content";
    units.forEach(unit => measureContent.appendChild(unit));
    measureRow.appendChild(measureContent);
    sheet.appendChild(measureRow);

    const horizontalPadding = window.innerWidth <= 650 ? 16 : 28;
    const maxRowWidth = Math.max(120, availableWidth - horizontalPadding);
    const widths = units.map(unit => unit.getBoundingClientRect().width || unit.offsetWidth || 26);

    sheet.removeChild(measureRow);

    const chunks = [];
    let currentChunk = [];
    let currentWidth = 0;

    units.forEach((unit, idx) => {
      const unitWidth = widths[idx];
      if (currentChunk.length > 0 && currentWidth + unitWidth > maxRowWidth) {
        chunks.push(currentChunk);
        currentChunk = [unit];
        currentWidth = unitWidth;
      } else {
        currentChunk.push(unit);
        currentWidth += unitWidth;
      }
    });

    if (currentChunk.length > 0) {
      chunks.push(currentChunk);
    }

    chunks.forEach((chunk, chunkIdx) => {
      sheet.appendChild(createRowElement(chunk, chunkIdx === 0 ? strokeTokens : []));
    });
  }

  function groupConsecutiveLines(rawLines) {
    const groups = [];

    rawLines.forEach((rawLine, lineIndex) => {
      const section = normalizeSection(rawLine.section);
      const entry = { rawLine, lineIndex };
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.section === section) {
        lastGroup.entries.push(entry);
      } else {
        groups.push({
          section,
          entries: [entry]
        });
      }
    });

    return groups;
  }

  function createSectionGroup(group) {
    const card = document.createElement("article");
    card.className = "play-lyric-line play-section-group";
    if (group.entries.length >= 2) {
      card.classList.add("is-grouped");
    }

    const heading = document.createElement("div");
    heading.className = "play-line-heading";

    const section = document.createElement("span");
    section.className = "play-line-section";
    section.textContent = group.section;
    heading.appendChild(section);

    const sheet = document.createElement("div");
    sheet.className = "play-section-sheet";
    sheet.dataset.groupIndex = String(group._index ?? 0);

    card.append(heading, sheet);
    return { card, sheet };
  }

  function renderWrappedSections() {
    if (currentGroups.length === 0) return;

    const prevScrollY = window.scrollY;
    lineList.replaceChildren();

    const sheetEntries = currentGroups.map((group, index) => {
      const entry = createSectionGroup({ ...group, _index: index });
      lineList.appendChild(entry.card);
      return { group, sheet: entry.sheet };
    });

    sheetEntries.forEach(({ group, sheet }) => {
      const width = sheet.clientWidth || lineList.clientWidth || window.innerWidth - 64;
      const instrumental = INSTRUMENTAL_SECTIONS.has(group.section);

      group.entries.forEach(({ rawLine, lineIndex }) => {
        const style = normalizePlayStyle(rawLine.play_style);
        const columns = Array.isArray(rawLine.arpeggio) ? rawLine.arpeggio : [];
        if (style === "アルペジオ" && columns.length > 0) {
          populateArpeggioLine(sheet, columns, lineIndex, width, instrumental);
        } else {
          populateWrappedLine(sheet, rawLine, lineIndex, width, instrumental);
        }
      });
    });

    if (prevScrollY > 0) {
      window.scrollTo({ top: Math.min(prevScrollY, getMaxScrollY()), behavior: "auto" });
    }
  }

  function scheduleWrapRender() {
    if (resizeRafId !== null) return;
    resizeRafId = requestAnimationFrame(() => {
      resizeRafId = null;
      renderWrappedSections();
    });
  }

  function getSpeedLevel() {
    const minLevel = Number(speedRange?.min) || 1;
    const maxLevel = Number(speedRange?.max) || SPEED_STEPS;
    const raw = Number(speedRange?.value);
    if (!Number.isFinite(raw)) return DEFAULT_SPEED_LEVEL;
    return Math.min(maxLevel, Math.max(minLevel, Math.round(raw)));
  }

  // 1〜20段階を px/秒 に変換する（最大速度は従来の 140 px/s より抑えた 95 px/s）
  function speedLevelToPxPerSec(level) {
    const minLevel = Number(speedRange?.min) || 1;
    const maxLevel = Number(speedRange?.max) || SPEED_STEPS;
    if (maxLevel <= minLevel) return MIN_SPEED_PX_PER_SEC;
    const ratio = (level - minLevel) / (maxLevel - minLevel);
    return MIN_SPEED_PX_PER_SEC + (MAX_SPEED_PX_PER_SEC - MIN_SPEED_PX_PER_SEC) * ratio;
  }

  function getSpeed() {
    return speedLevelToPxPerSec(getSpeedLevel());
  }

  function updateSpeedDisplay() {
    if (speedValue) {
      const level = getSpeedLevel();
      const maxLevel = Number(speedRange?.max) || SPEED_STEPS;
      speedValue.textContent = `${level}/${maxLevel}`;
    }
  }

  function setSpeedLevel(nextLevel) {
    if (!speedRange) return;
    const minLevel = Number(speedRange.min) || 1;
    const maxLevel = Number(speedRange.max) || SPEED_STEPS;
    const clamped = Math.min(maxLevel, Math.max(minLevel, Math.round(nextLevel)));
    speedRange.value = String(clamped);
    updateSpeedDisplay();
  }

  function getMaxScrollY() {
    const docHeight = Math.max(
      document.body.scrollHeight,
      document.documentElement.scrollHeight
    );
    return Math.max(0, docHeight - window.innerHeight);
  }

  function updateToggleButton() {
    if (!autoScrollToggle) return;
    autoScrollToggle.textContent = isScrolling ? "❚❚" : "▶";
    const label = isScrolling ? "自動スクロール停止" : "自動スクロール";
    autoScrollToggle.setAttribute("aria-label", label);
    autoScrollToggle.setAttribute("title", label);
    autoScrollToggle.classList.toggle("is-playing", isScrolling);
  }

  function stopAutoScroll() {
    isScrolling = false;
    lastTimestamp = null;
    fractionalScroll = 0;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    updateToggleButton();
  }

  function stepScroll(timestamp) {
    if (!isScrolling) return;

    if (lastTimestamp !== null) {
      const elapsedSec = Math.min((timestamp - lastTimestamp) / 1000, 0.1);
      const maxScrollY = getMaxScrollY();
      const currentY = window.scrollY;

      if (currentY >= maxScrollY - 1) {
        window.scrollTo({ top: maxScrollY, behavior: "auto" });
        stopAutoScroll();
        return;
      }

      fractionalScroll += getSpeed() * elapsedSec;
      const wholePx = Math.trunc(fractionalScroll);
      if (wholePx !== 0) {
        fractionalScroll -= wholePx;
        const nextY = Math.min(maxScrollY, currentY + wholePx);
        window.scrollTo({ top: nextY, behavior: "auto" });
      }
    }

    lastTimestamp = timestamp;
    rafId = requestAnimationFrame(stepScroll);
  }

  function startAutoScroll() {
    if (autoScrollToggle?.disabled) return;
    const maxScrollY = getMaxScrollY();
    if (maxScrollY <= 0) return;

    if (window.scrollY >= maxScrollY - 1) {
      window.scrollTo({ top: 0, behavior: "auto" });
    }

    isScrolling = true;
    lastTimestamp = null;
    fractionalScroll = 0;
    updateToggleButton();
    rafId = requestAnimationFrame(stepScroll);
  }

  function toggleAutoScroll() {
    if (isScrolling) {
      stopAutoScroll();
    } else {
      startAutoScroll();
    }
  }

  autoScrollToggle?.addEventListener("click", toggleAutoScroll);
  speedRange?.addEventListener("input", updateSpeedDisplay);
  speedDownButton?.addEventListener("click", () => setSpeedLevel(getSpeedLevel() - 1));
  speedUpButton?.addEventListener("click", () => setSpeedLevel(getSpeedLevel() + 1));

  scrollTopButton?.addEventListener("click", () => {
    stopAutoScroll();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  document.addEventListener("keydown", (event) => {
    if (event.code !== "Space" || event.repeat) return;
    const target = event.target;
    const isInteractive =
      target instanceof HTMLElement &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.tagName === "BUTTON" ||
        target.isContentEditable);

    if (isInteractive) return;
    event.preventDefault();
    toggleAutoScroll();
  });

  window.addEventListener("resize", scheduleWrapRender);
  window.addEventListener("pagehide", stopAutoScroll);
  updateSpeedDisplay();
  updateToggleButton();

  if (typeof ResizeObserver === "function") {
    sheetResizeObserver = new ResizeObserver(() => {
      if (currentGroups.length > 0) {
        scheduleWrapRender();
      }
    });
    sheetResizeObserver.observe(lineList);
  }

  function renderSong(song) {
    stopAutoScroll();
    titleElement.textContent = song.title || "曲名未設定";
    artistElement.textContent = song.artist || "アーティスト未設定";
    capoElement.textContent = formatCapoLabel(song.capo ?? 0);
    if (myCapoElement) {
      myCapoElement.textContent = formatCapoLabel(song.my_capo ?? song.capo ?? 0);
    }
    if (mobileScrollSpeedElement) {
      mobileScrollSpeedElement.textContent = formatScrollSpeedLabel(song.mobile_scroll_speed);
    }
    if (pcScrollSpeedElement) {
      pcScrollSpeedElement.textContent = formatScrollSpeedLabel(song.pc_scroll_speed);
    }

    renderBasicStroke(song);

    document.title = `${song.title || "曲"} | My Guitar`;
    editButton.disabled = false;
    if (autoScrollToggle) autoScrollToggle.disabled = false;

    shapesBySlot.clear();
    shapesByChordName.clear();
    (song.chords || []).forEach(row => {
      const shape = ChordDiagram.normalizeShape(row);
      if (!shape.chord_name) return;
      if (shape.slot_key) {
        shapesBySlot.set(shape.slot_key, shape);
      }
      if (!shapesByChordName.has(shape.chord_name)) {
        shapesByChordName.set(shape.chord_name, shape);
      }
    });

    const lines = song.lines || [];
    currentGroups = [];
    lineList.replaceChildren();

    if (lines.length === 0) {
      const empty = document.createElement("p");
      empty.className = "play-empty-message";
      empty.textContent = "歌詞・コードがまだ登録されていません。「編集」から追加できます。";
      lineList.appendChild(empty);
      status.textContent = "";
      return;
    }

    currentGroups = groupConsecutiveLines(lines);
    renderWrappedSections();

    status.textContent = "";
  }

  async function loadSong() {
    try {
      const response = await fetch(`/api/songs/${encodeURIComponent(songId)}`);
      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(result.error || "曲情報を取得できませんでした。");
      }

      renderSong(result);
    } catch (error) {
      console.error("曲の読み込みエラー:", error);
      stopAutoScroll();
      titleElement.textContent = "曲を読み込めませんでした";
      artistElement.textContent = "";
      capoElement.textContent = "—";
      if (myCapoElement) myCapoElement.textContent = "—";
      if (mobileScrollSpeedElement) mobileScrollSpeedElement.textContent = "—";
      if (pcScrollSpeedElement) pcScrollSpeedElement.textContent = "—";
      if (basicStrokeElement) {
        basicStrokeElement.replaceChildren();
        const empty = document.createElement("span");
        empty.className = "play-basic-stroke-empty";
        empty.textContent = "—";
        basicStrokeElement.appendChild(empty);
      }
      editButton.disabled = true;
      if (autoScrollToggle) autoScrollToggle.disabled = true;
      showError(error.message || "曲を読み込めませんでした。サーバーを確認してください。");
    }
  }

  loadSong();
});