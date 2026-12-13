document.addEventListener("DOMContentLoaded", () => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(window.location.search);
  const songId = params.get("id");

  const titleElement = $("songTitle");
  const artistElement = $("songArtist");
  const capoElement = $("songCapo");
  const myCapoElement = $("songMyCapo");
  const strokeElement = $("songStroke");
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

  const shapes = new Map();

  const MIN_SPEED = Number(speedRange?.min) || 10;
  const MAX_SPEED = Number(speedRange?.max) || 140;
  const SPEED_STEP = Number(speedRange?.step) || 5;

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

  function normalizeSection(rawSection) {
    const value = typeof rawSection === "string" ? rawSection.trim() : "";
    return ALLOWED_SECTIONS.has(value) ? value : "歌詞";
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

  function createChordNode(name) {
    const shape = shapes.get(name);
    if (shape && window.ChordDiagram && typeof ChordDiagram.render === "function") {
      return ChordDiagram.render(shape);
    }

    const label = document.createElement("span");
    label.className = "play-chord-name";
    label.textContent = name;
    label.title = `${name}（押さえ方未登録）`;
    return label;
  }

  // 1文字＝1ブロック（コード図＋その下の文字）で縦セットにして横並びにする
  function createAlignedSheet(line) {
    const wrapper = document.createElement("div");
    wrapper.className = "play-line-content";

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
      names.forEach(name => {
        chordBox.appendChild(createChordNode(name));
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
      wrapper.appendChild(unit);
    }

    // 行末にコードが置かれている場合だけ末尾ブロックを追加
    const endNames = chordsByPosition.get(chars.length) || [];
    if (endNames.length > 0) {
      const unit = document.createElement("div");
      unit.className = "play-token-unit";

      const chordBox = document.createElement("div");
      chordBox.className = "play-token-chord";

      endNames.forEach(name => {
        chordBox.appendChild(createChordNode(name));
      });

      const charBox = document.createElement("div");
      charBox.className = "play-token-char is-space";
      charBox.textContent = "end";

      unit.append(chordBox, charBox);
      wrapper.appendChild(unit);
    }

    return wrapper;
  }

  function groupConsecutiveLines(rawLines) {
    const groups = [];

    rawLines.forEach(rawLine => {
      const section = normalizeSection(rawLine.section);
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.section === section) {
        lastGroup.lines.push(rawLine);
      } else {
        groups.push({
          section,
          lines: [rawLine]
        });
      }
    });

    return groups;
  }

  function createSectionGroup(group) {
    const card = document.createElement("article");
    card.className = "play-lyric-line play-section-group";
    if (group.lines.length >= 2) {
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

    group.lines.forEach(rawLine => {
      const parsed = parseLine(rawLine.content || "");
      const scroll = document.createElement("div");
      scroll.className = "play-line-scroll";

      const content = createAlignedSheet(parsed);
      scroll.appendChild(content);
      sheet.appendChild(scroll);
    });

    card.append(heading, sheet);
    return card;
  }

  function getSpeed() {
    return Number(speedRange?.value) || 40;
  }

  function updateSpeedDisplay() {
    if (speedValue) {
      speedValue.textContent = `${getSpeed()} px/s`;
    }
  }

  function setSpeed(nextSpeed) {
    if (!speedRange) return;
    const clamped = Math.min(MAX_SPEED, Math.max(MIN_SPEED, nextSpeed));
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
    autoScrollToggle.textContent = isScrolling ? "❚❚ 停止" : "▶ 自動スクロール";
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
  speedDownButton?.addEventListener("click", () => setSpeed(getSpeed() - SPEED_STEP));
  speedUpButton?.addEventListener("click", () => setSpeed(getSpeed() + SPEED_STEP));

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

  window.addEventListener("pagehide", stopAutoScroll);
  updateSpeedDisplay();
  updateToggleButton();

  function renderSong(song) {
    stopAutoScroll();
    titleElement.textContent = song.title || "曲名未設定";
    artistElement.textContent = song.artist || "アーティスト未設定";
    capoElement.textContent = formatCapoLabel(song.capo ?? 0);
    if (myCapoElement) {
      myCapoElement.textContent = formatCapoLabel(song.my_capo ?? song.capo ?? 0);
    }

    if (strokeElement) {
      const strokeRow = Array.isArray(song.strokes) ? song.strokes[0] : null;
      const strokeText = strokeRow?.pattern || strokeRow?.stroke || "";
      strokeElement.textContent = strokeText || "—";
    }

    document.title = `${song.title || "曲"} | My Guitar`;
    editButton.disabled = false;
    if (autoScrollToggle) autoScrollToggle.disabled = false;

    shapes.clear();
    (song.chords || []).forEach(row => {
      const shape = ChordDiagram.normalizeShape(row);
      shapes.set(shape.chord_name, shape);
    });

    const lines = song.lines || [];
    lineList.replaceChildren();

    if (lines.length === 0) {
      const empty = document.createElement("p");
      empty.className = "play-empty-message";
      empty.textContent = "歌詞・コードがまだ登録されていません。「編集」から追加できます。";
      lineList.appendChild(empty);
      status.textContent = "";
      return;
    }

    const groups = groupConsecutiveLines(lines);
    groups.forEach(group => {
      lineList.appendChild(createSectionGroup(group));
    });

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
      if (strokeElement) strokeElement.textContent = "—";
      editButton.disabled = true;
      if (autoScrollToggle) autoScrollToggle.disabled = true;
      showError(error.message || "曲を読み込めませんでした。サーバーを確認してください。");
    }
  }

  loadSong();
});