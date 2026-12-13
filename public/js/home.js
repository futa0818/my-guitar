document.addEventListener("DOMContentLoaded", () => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const app = window.MyGuitarApp;

  const songGrid = $("songGrid");
  const searchInput = $("searchInput");
  const sortSelect = $("sortSelect");
  const toggleDeleteModeButton = $("toggleDeleteModeButton");

  const modal = $("addModal");
  const openButton = $("openAddModal");
  const homeAddButton = $("homeAddSongButton");
  const emptyAddButton = $("emptyAddButton");
  const closeButton = $("closeAddModal");
  const cancelButton = $("cancelAdd");

  const form = $("addSongForm");
  const titleInput = $("songTitle");
  const artistInput = $("songArtist");
  const capoInput = $("songCapo");

  const songCount = $("songCount");
  const artistCount = $("artistCount");
  const resultCount = $("resultCount");

  const emptyState = $("emptyState");
  const emptyTitle = $("emptyTitle");
  const emptyMessage = $("emptyMessage");

  let songs = [];
  let isDeleteMode = false;

  const requiredElements = {
    songGrid,
    searchInput,
    modal,
    openButton,
    form,
    titleInput,
    artistInput,
    capoInput
  };

  const missingElements = Object.entries(requiredElements)
    .filter(([, element]) => !element)
    .map(([name]) => name);

  if (missingElements.length > 0) {
    console.error("HTML要素が見つかりません:", missingElements);
  }

  function showToast(message, type = "success") {
    if (app?.showToast) {
      app.showToast(message, type);
    }
  }

  function syncDeleteMode() {
    songGrid?.classList.toggle("is-delete-mode", isDeleteMode);
    if (toggleDeleteModeButton) {
      toggleDeleteModeButton.classList.toggle("is-active", isDeleteMode);
      toggleDeleteModeButton.setAttribute("aria-pressed", String(isDeleteMode));
      toggleDeleteModeButton.textContent = isDeleteMode ? "完了" : "曲を編集";
    }
  }

  function toggleDeleteMode() {
    isDeleteMode = !isDeleteMode;
    syncDeleteMode();
  }

  function formatFetchError(error, fallbackMessage) {
    const rawMessage = error instanceof Error ? error.message : String(error || "");
    if (rawMessage === "Failed to fetch" || /NetworkError|Load failed/i.test(rawMessage)) {
      return `サーバーに接続できませんでした（${location.origin}/api/songs）。node server.js が起動しているか、正しいURLで開いているか確認してください。`;
    }
    return rawMessage || fallbackMessage;
  }

  // 追加フォームの中に出すエラー表示
  const formError = document.createElement("p");
  formError.className = "form-error";
  formError.setAttribute("role", "alert");
  formError.hidden = true;

  form?.querySelector(".modal-actions")?.before(formError);

  function showFormError(message, focusTarget) {
    formError.textContent = message;
    formError.hidden = false;
    focusTarget?.focus();
  }

  function clearFormError() {
    formError.textContent = "";
    formError.hidden = true;
  }

  // モーダル
  function openModal() {
    if (!modal || !form) return;

    form.reset();
    clearFormError();
    if (capoInput) capoInput.value = "0";

    modal.hidden = false;
    modal.classList.add("active");

    titleInput?.focus();
  }

  function closeModal() {
    if (!modal) return;

    modal.hidden = true;
    modal.classList.remove("active");
  }

  // 曲一覧取得
  async function loadSongs() {
    try {
      const response = await fetch("/api/songs");

      if (!response.ok) {
        throw new Error("曲一覧を取得できませんでした。");
      }

      songs = await response.json();

      renderSongs();
      updateStats();
    } catch (error) {
      console.error("曲一覧取得エラー:", error);

      if (songGrid) {
        songGrid.textContent = formatFetchError(
          error,
          "曲を読み込めませんでした。サーバーを確認してください。"
        );
      }

      showToast("曲を読み込めませんでした。", "error");
    }
  }

  function createSongCard(song, number) {
    const card = document.createElement("article");
    card.className = "song-card";
    card.tabIndex = 0;
    card.setAttribute("role", "link");
    card.setAttribute("aria-label", `${song.title} を開く`);

    const left = document.createElement("div");
    left.className = "song-card-left";

    const artwork = document.createElement("div");
    artwork.className = "song-artwork";

    const numberLabel = document.createElement("span");
    numberLabel.className = "song-number";
    numberLabel.textContent = `No.${String(number).padStart(2, "0")}`;

    artwork.appendChild(numberLabel);

    const content = document.createElement("div");
    content.className = "song-card-content";

    const title = document.createElement("h3");
    title.textContent = song.title;

    const artist = document.createElement("p");
    artist.className = "song-artist";
    artist.textContent = song.artist || "アーティスト未設定";

    content.append(title, artist);
    left.append(artwork, content);

    const meta = document.createElement("div");
    meta.className = "song-meta";

    const capo = document.createElement("span");
    capo.className = "song-key";
    capo.textContent = Number(song.capo) === 0
      ? "カポなし"
      : `カポ ${song.capo}`;

    const label = document.createElement("span");
    label.className = "song-label";
    label.textContent = "VIEW ›";

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "delete-song-btn";
    deleteButton.textContent = "削除";
    deleteButton.title = `「${song.title}」を削除`;
    deleteButton.setAttribute("aria-label", `${song.title} を削除`);

    deleteButton.addEventListener("click", async (event) => {
      event.stopPropagation();
      await deleteSong(song.id, song.title);
    });

    deleteButton.addEventListener("keydown", (event) => {
      event.stopPropagation();
    });

    meta.append(capo, label, deleteButton);
    card.append(left, meta);

    const openSong = () => {
      location.href = `play.html?id=${song.id}`;
    };

    card.addEventListener("click", openSong);

    card.addEventListener("keydown", (event) => {
      if (event.target !== card) return;

      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openSong();
      }
    });

    return card;
  }

  function renderSongs() {
    if (!songGrid) return;

    const keyword = searchInput
      ? searchInput.value.trim().toLowerCase()
      : "";
    const sortType = sortSelect ? sortSelect.value : "newest";

    const filteredSongs = songs.filter(song =>
      (song.title || "").toLowerCase().includes(keyword) ||
      (song.artist || "").toLowerCase().includes(keyword)
    );

    const sortedSongs = app?.sortSongs
      ? app.sortSongs(filteredSongs, sortType)
      : filteredSongs;

    songGrid.replaceChildren();

    if (resultCount) {
      resultCount.textContent = `${sortedSongs.length}曲`;
    }

    if (sortedSongs.length === 0) {
      if (emptyState) emptyState.hidden = false;

      if (emptyTitle) {
        emptyTitle.textContent = keyword
          ? "曲が見つかりません"
          : "まだ曲が登録されていません";
      }

      if (emptyMessage) {
        emptyMessage.textContent = keyword
          ? "検索条件を変更してください。"
          : "最初の曲を登録してみましょう！";
      }

      if (emptyAddButton) emptyAddButton.hidden = Boolean(keyword);

      return;
    }

    if (emptyState) emptyState.hidden = true;

    sortedSongs.forEach((song, index) => {
      songGrid.appendChild(createSongCard(song, index + 1));
    });
  }

  function setStat(element, value, unit) {
    if (!element) return;

    const unitLabel = document.createElement("span");
    unitLabel.textContent = unit;

    element.replaceChildren(`${value} `, unitLabel);
  }

  function updateStats() {
    setStat(songCount, songs.length, "曲");

    const artists = new Set(
      songs.map(song => song.artist).filter(Boolean)
    );
    setStat(artistCount, artists.size, "組");
  }

  // 曲を追加
  async function addSong(event) {
    event.preventDefault();
    clearFormError();

    const title = titleInput.value.trim();
    const artist = artistInput.value.trim();
    const capoText = capoInput.value.trim();
    const capo = Number(capoText);

    if (!title || !artist || capoText === "") {
      showFormError(
        "曲名・アーティスト名・カポをすべて入力してください。",
        !title ? titleInput : !artist ? artistInput : capoInput
      );
      return;
    }

    if (!Number.isInteger(capo) || capo < 0 || capo > 12) {
      showFormError("カポは0〜12の整数で入力してください。", capoInput);
      return;
    }

    const submitButton = form.querySelector('button[type="submit"]');
    if (submitButton) submitButton.disabled = true;

    try {
      const response = await fetch("/api/songs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          title,
          artist,
          capo
        })
      });

      const contentType = response.headers.get("content-type") || "";
      const result = contentType.includes("application/json")
        ? await response.json()
        : { error: await response.text() };

      if (!response.ok) {
        throw new Error(result.error || "曲を登録できませんでした。");
      }

      closeModal();
      await loadSongs();

      showToast(`「${title}」を登録しました`);
    } catch (error) {
      console.error("曲登録エラー:", error);
      showFormError(formatFetchError(error, "曲を登録できませんでした。"));
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  }

  // 曲を削除
  async function deleteSong(id, title) {
    if (!confirm(`「${title}」を削除しますか？\nコード譜や歌詞も一緒に消えます。`)) {
      return;
    }

    try {
      const response = await fetch(`/api/songs/${id}`, {
        method: "DELETE"
      });

      const contentType = response.headers.get("content-type") || "";
      const result = contentType.includes("application/json")
        ? await response.json()
        : { error: await response.text() };

      if (!response.ok) {
        throw new Error(result.error || "削除できませんでした。");
      }

      await loadSongs();

      showToast(`「${title}」を削除しました`);
    } catch (error) {
      console.error("曲削除エラー:", error);
      showToast(formatFetchError(error, "削除できませんでした。"), "error");
    }
  }

  app?.initTabs?.({ defaultTab: "home" });

  toggleDeleteModeButton?.addEventListener("click", toggleDeleteMode);
  syncDeleteMode();

  openButton?.addEventListener("click", openModal);
  homeAddButton?.addEventListener("click", openModal);
  emptyAddButton?.addEventListener("click", openModal);

  closeButton?.addEventListener("click", closeModal);
  cancelButton?.addEventListener("click", closeModal);

  form?.addEventListener("submit", addSong);

  searchInput?.addEventListener("input", renderSongs);
  sortSelect?.addEventListener("change", renderSongs);

  modal?.addEventListener("click", event => {
    if (event.target === modal) {
      closeModal();
    }
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeModal();
    }
  });

  loadSongs();
});