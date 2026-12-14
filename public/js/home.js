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

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("画像ファイルを読み込めませんでした。"));
      reader.readAsDataURL(file);
    });
  }

  async function uploadCoverImage(songId, songTitle, file, artworkEl) {
    if (!file) return;

    const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
    if (!allowedTypes.has(file.type)) {
      showToast("JPEG・PNG・WebP・GIF の画像を選択してください。", "error");
      return;
    }

    const maxBytes = 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      showToast("画像は5MB以下のファイルを選択してください。", "error");
      return;
    }

    artworkEl?.classList.add("is-uploading");

    try {
      const imageData = await readFileAsDataUrl(file);
      const response = await fetch(`/api/songs/${songId}/cover`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ image_data: imageData })
      });

      const contentType = response.headers.get("content-type") || "";
      const result = contentType.includes("application/json")
        ? await response.json()
        : { error: await response.text() };

      if (!response.ok) {
        throw new Error(result.error || "カバー画像を保存できませんでした。");
      }

      await loadSongs();
      showToast(`「${songTitle}」のカバー画像を更新しました`);
    } catch (error) {
      console.error("カバー画像保存エラー:", error);
      showToast(formatFetchError(error, "カバー画像を保存できませんでした。"), "error");
    } finally {
      artworkEl?.classList.remove("is-uploading");
    }
  }

  async function removeCoverImage(songId, songTitle, artworkEl) {
    artworkEl?.classList.add("is-uploading");

    try {
      const response = await fetch(`/api/songs/${songId}/cover`, {
        method: "DELETE"
      });

      const contentType = response.headers.get("content-type") || "";
      const result = contentType.includes("application/json")
        ? await response.json()
        : { error: await response.text() };

      if (!response.ok) {
        throw new Error(result.error || "カバー画像を取り消せませんでした。");
      }

      await loadSongs();
      showToast(`「${songTitle}」のカバー画像を取り消しました`);
    } catch (error) {
      console.error("カバー画像取り消しエラー:", error);
      showToast(formatFetchError(error, "カバー画像を取り消せませんでした。"), "error");
    } finally {
      artworkEl?.classList.remove("is-uploading");
    }
  }

  function createSongArtwork(song) {
    const wrapper = document.createElement("div");
    wrapper.className = "song-artwork-wrapper";

    const artwork = document.createElement("div");
    artwork.className = "song-artwork";

    if (song.cover_image) {
      wrapper.classList.add("has-cover");
      artwork.classList.add("has-cover");
      const img = document.createElement("img");
      img.className = "song-cover-image";
      img.src = song.cover_image;
      img.alt = `${song.title} のカバー画像`;
      img.loading = "lazy";
      artwork.appendChild(img);
    }

    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "image/jpeg,image/png,image/webp,image/gif";
    fileInput.className = "cover-file-input";
    fileInput.tabIndex = -1;
    fileInput.setAttribute("aria-hidden", "true");

    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.className = "cover-edit-overlay";
    editButton.title = `「${song.title}」のカバー画像を変更`;
    editButton.setAttribute("aria-label", `${song.title} のカバー画像を変更`);

    const icon = document.createElement("span");
    icon.className = "cover-edit-icon";
    icon.textContent = "✎";

    const label = document.createElement("span");
    label.className = "cover-edit-label";
    label.textContent = "画像";

    editButton.append(icon, label);

    editButton.addEventListener("click", (event) => {
      event.stopPropagation();
      if (!isDeleteMode) return;
      fileInput.click();
    });

    editButton.addEventListener("keydown", (event) => {
      event.stopPropagation();
    });

    fileInput.addEventListener("click", (event) => {
      event.stopPropagation();
    });

    fileInput.addEventListener("change", async () => {
      const selectedFile = fileInput.files?.[0];
      fileInput.value = "";
      if (!selectedFile) return;
      await uploadCoverImage(song.id, song.title, selectedFile, artwork);
    });

    artwork.append(fileInput, editButton);
    wrapper.appendChild(artwork);

    if (song.cover_image) {
      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "cover-remove-btn";
      removeButton.textContent = "×";
      removeButton.title = `「${song.title}」のカバー画像を取り消す`;
      removeButton.setAttribute("aria-label", `${song.title} のカバー画像を取り消す`);

      removeButton.addEventListener("click", async (event) => {
        event.stopPropagation();
        if (!isDeleteMode) return;
        await removeCoverImage(song.id, song.title, artwork);
      });

      removeButton.addEventListener("keydown", (event) => {
        event.stopPropagation();
      });

      wrapper.appendChild(removeButton);
    }

    return wrapper;
  }

  function createSongCard(song) {
    const card = document.createElement("article");
    card.className = "song-card";
    card.tabIndex = 0;
    card.setAttribute("role", "link");
    card.setAttribute("aria-label", `${song.title} を開く`);

    const left = document.createElement("div");
    left.className = "song-card-left";

    const artwork = createSongArtwork(song);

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

    sortedSongs.forEach((song) => {
      songGrid.appendChild(createSongCard(song));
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