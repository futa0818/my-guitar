document.addEventListener("DOMContentLoaded", () => {
  "use strict";

  // HTML要素を取得
  const $ = (id) => document.getElementById(id);

  const songGrid = $("songGrid");
  const searchInput = $("searchInput");

  const modal = $("addModal");
  const openButton = $("openAddModal");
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

  // 必要なHTML要素を確認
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

  // ==============================
  // 通知（alert の代わり）
  // ==============================

  // 画面の下に数秒だけ出すメッセージ。type は "success" か "error"
  let toastTimer = null;

  function showToast(message, type = "success") {
    let toast = $("toast");

    if (!toast) {
      toast = document.createElement("div");
      toast.id = "toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      document.body.appendChild(toast);
    }

    toast.textContent = message;
    toast.className = `toast toast-${type} show`;

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove("show");
    }, type === "error" ? 4500 : 2500);
  }

  // 追加フォームの中に出すエラー表示（index.html は変えずに JS で用意する）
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

  // ==============================
  // モーダル
  // ==============================

  // モーダルを開く
  function openModal() {
    if (!modal || !form) return;

    form.reset();
    clearFormError();
    if (capoInput) capoInput.value = "0";

    modal.hidden = false;
    modal.classList.add("active");

    titleInput?.focus();
  }

  // モーダルを閉じる
  function closeModal() {
    if (!modal) return;

    modal.hidden = true;
    modal.classList.remove("active");
  }

  // ==============================
  // 曲一覧
  // ==============================

  // 曲一覧を取得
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
        songGrid.textContent =
          "曲を読み込めませんでした。サーバーを確認してください。";
      }

      showToast("曲を読み込めませんでした。", "error");
    }
  }

  // 曲カード1枚を作る
  // 構造は home.css に合わせる:
  //   .song-card > .song-artwork(+ .song-number) と .song-card-content
  function createSongCard(song, number) {
    const card = document.createElement("article");
    card.className = "song-card";
    card.tabIndex = 0;
    card.setAttribute("role", "link");
    card.setAttribute("aria-label", `${song.title} を開く`);

    // アートワーク（♫ は CSS の ::before で描かれる）
    const artwork = document.createElement("div");
    artwork.className = "song-artwork";

    const numberLabel = document.createElement("span");
    numberLabel.className = "song-number";
    numberLabel.textContent = `No.${String(number).padStart(2, "0")}`;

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

    // Enter / Space でカードを開く操作と混ざらないようにする
    deleteButton.addEventListener("keydown", (event) => {
      event.stopPropagation();
    });

    artwork.append(numberLabel, deleteButton);

    // 本文
    const content = document.createElement("div");
    content.className = "song-card-content";

    const title = document.createElement("h3");
    title.textContent = song.title;

    const artist = document.createElement("p");
    artist.className = "song-artist";
    artist.textContent = song.artist || "アーティスト未設定";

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

    meta.append(capo, label);
    content.append(title, artist, meta);
    card.append(artwork, content);

    // クリック / キーボードで演奏（閲覧）画面へ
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

  // 曲一覧を表示
  function renderSongs() {
    if (!songGrid) return;

    const keyword = searchInput
      ? searchInput.value.trim().toLowerCase()
      : "";

    const filteredSongs = songs.filter(song =>
      (song.title || "").toLowerCase().includes(keyword) ||
      (song.artist || "").toLowerCase().includes(keyword)
    );

    songGrid.replaceChildren();

    if (resultCount) {
      resultCount.textContent = `${filteredSongs.length}曲`;
    }

    if (filteredSongs.length === 0) {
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

      // 検索で0件のときは「最初の曲を追加」ボタンは出さない
      if (emptyAddButton) emptyAddButton.hidden = Boolean(keyword);

      return;
    }

    if (emptyState) emptyState.hidden = true;

    filteredSongs.forEach(song => {
      // 番号は検索しても変わらないよう、全曲の中での順番にする
      const number = songs.indexOf(song) + 1;
      songGrid.appendChild(createSongCard(song, number));
    });
  }

  // 統計を更新（単位の <span> を消さないよう、数字だけ差し替える）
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

  // ==============================
  // 追加・削除
  // ==============================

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

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "曲を登録できませんでした。");
      }

      closeModal();
      await loadSongs();

      showToast(`「${title}」を登録しました`);

    } catch (error) {
      console.error("曲登録エラー:", error);
      // モーダルは開いたままにして、入力内容を残す
      showFormError(error.message);
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  }

  // 曲を削除（取り消せない操作なので、確認だけは残す）
  async function deleteSong(id, title) {
    if (!confirm(`「${title}」を削除しますか？\nコード譜や歌詞も一緒に消えます。`)) {
      return;
    }

    try {
      const response = await fetch(`/api/songs/${id}`, {
        method: "DELETE"
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "削除できませんでした。");
      }

      await loadSongs();

      showToast(`「${title}」を削除しました`);

    } catch (error) {
      console.error("曲削除エラー:", error);
      showToast(error.message, "error");
    }
  }

  // ボタンのイベント登録
  openButton?.addEventListener("click", openModal);
  emptyAddButton?.addEventListener("click", openModal);

  closeButton?.addEventListener("click", closeModal);
  cancelButton?.addEventListener("click", closeModal);

  // フォームのイベント登録
  form?.addEventListener("submit", addSong);

  // 検索
  searchInput?.addEventListener("input", renderSongs);

  // 背景クリックで閉じる
  modal?.addEventListener("click", event => {
    if (event.target === modal) {
      closeModal();
    }
  });

  // ESCキーで閉じる
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeModal();
    }
  });

  loadSongs();
});