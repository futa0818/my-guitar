document.addEventListener("DOMContentLoaded", () => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(window.location.search);
  const songId = params.get("id");

  const titleElement = $("songTitle");
  const artistElement = $("songArtist");
  const capoElement = $("songCapo");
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
  const LINE_FONT = "16px monospace";
  const END_SLOT_WIDTH = 24;
  const measureContext = document.createElement("canvas").getContext("2d");
  const widthCache = new Map();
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
    window.location.href = "/";
  });

  editButton.addEventListener("click", () => {
    window.location.href = `editor.html?id=${encodeURIComponent(songId)}`;
  });

  if (measureContext) measureContext.font = LINE_FONT;

  function showError(message) {
    status.textContent = message;
    status.classList.add("is-error");
    lineList.replaceChildren();
  }

  function characterWidth(character) {
    if (!widthCache.has(character)) {
      const width = measureContext
        ? measureContext.measureText(character).width
        : 16;
      widthCache.set(character, width);
    }
    return widthCache.get(character);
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

  function getUniqueChordNames(chords) {
    const names = [];
    [...chords]
      .sort((a, b) => a.position - b.position)
      .forEach(({ name }) => {
        if (!names.includes(name)) names.push(name);
      });
    return names;
  }

  function createDiagramItem(name) {
    const item = document.createElement("div");
    item.className = "play-diagram-item";

    const shape = shapes.get(name);
    if (shape) {
      item.appendChild(ChordDiagram.render(shape));
    } else {
      item.classList.add("is-unregistered");

      const chordName = document.createElement("strong");
      chordName.textContent = name;

      const note = document.createElement("span");
      note.textContent = "押さえ方未登録";
      item.append(chordName, note);
    }

    return item;
  }

  function createDiagramStrip(chords) {
    const strip = document.createElement("div");
    strip.className = "play-diagram-strip";

    const names = getUniqueChordNames(chords);
    if (names.length === 0) {
      strip.hidden = true;
      return strip;
    }

    names.forEach(name => strip.appendChild(createDiagramItem(name)));
    return strip;
  }

  // 歌詞と同じ monospace フォント・文字幅でコード名の位置を合わせる。
  function createChordTrack(line) {
    if (line.chords.length === 0) return null;

    const track = document.createElement("div");
    track.className = "play-chord-track";
    track.setAttribute("aria-label", "歌詞上のコード名");

    const chars = Array.from(line.text);
    const chordsByPosition = new Map();
    line.chords.forEach(chord => {
      if (!chordsByPosition.has(chord.position)) {
        chordsByPosition.set(chord.position, []);
      }
      chordsByPosition.get(chord.position).push(chord.name);
    });

    for (let index = 0; index <= chars.length; index++) {
      const slot = document.createElement("div");
      slot.className = "play-chord-slot";
      slot.style.width = `${index < chars.length
        ? characterWidth(chars[index])
        : END_SLOT_WIDTH}px`;

      const names = chordsByPosition.get(index) || [];
      if (names.length > 0) {
        const label = document.createElement("span");
        label.className = "play-chord-name";
        label.textContent = names.join(" / ");
        slot.appendChild(label);
      }

      track.appendChild(slot);
    }

    return track;
  }

  function createLyricLine(rawLine, index) {
    const line = parseLine(rawLine.content || "");
    const card = document.createElement("article");
    card.className = "play-lyric-line";

    const heading = document.createElement("div");
    heading.className = "play-line-heading";

    const number = document.createElement("span");
    number.className = "play-line-number";
    number.textContent = `LINE ${String(index + 1).padStart(2, "0")}`;

    const section = document.createElement("span");
    section.className = "play-line-section";
    section.textContent = rawLine.section || "歌詞";
    heading.append(number, section);

    const diagramStrip = createDiagramStrip(line.chords);

    const scroll = document.createElement("div");
    scroll.className = "play-line-scroll";

    const content = document.createElement("div");
    content.className = "play-line-content";

    const textWidth = Array.from(line.text)
      .reduce((sum, character) => sum + characterWidth(character), 0);
    const contentWidth = Math.ceil(Math.max(textWidth + 26 + END_SLOT_WIDTH, 280));
    content.style.width = `${contentWidth}px`;

    const chordTrack = createChordTrack(line);
    if (chordTrack) content.appendChild(chordTrack);

    const lyric = document.createElement("pre");
    lyric.className = "play-lyric-text";
    lyric.textContent = line.text || " ";
    content.appendChild(lyric);

    scroll.appendChild(content);
    card.append(heading, diagramStrip, scroll);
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
    capoElement.textContent = Number(song.capo) === 0
      ? "なし"
      : `${song.capo} フレット`;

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
      status.textContent = "曲を表示しました。";
      return;
    }

    lines.forEach((line, index) => {
      lineList.appendChild(createLyricLine(line, index));
    });

    status.textContent = "曲を表示しました。コード譜は閲覧専用です。";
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
      if (strokeElement) strokeElement.textContent = "—";
      editButton.disabled = true;
      if (autoScrollToggle) autoScrollToggle.disabled = true;
      showError(error.message || "曲を読み込めませんでした。サーバーを確認してください。");
    }
  }

  loadSong();
});