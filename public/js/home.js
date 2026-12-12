
/* ==============================
   My Guitar - Home
============================== */

"use strict";

// 仮のサンプルデータ
// STEP 3でSQLiteから取得するように変更する
let songs = [
    {
        id: 1,
        title: "ドライフラワー",
        artist: "優里",
        key: "A"
    },
    {
        id: 2,
        title: "怪獣の花唄",
        artist: "Vaundy",
        key: "C"
    },
    {
        id: 3,
        title: "晩餐歌",
        artist: "tuki.",
        key: "F"
    },
    {
        id: 4,
        title: "ライラック",
        artist: "Mrs. GREEN APPLE",
        key: "D"
    },
    {
        id: 5,
        title: "水平線",
        artist: "back number",
        key: "G"
    }
];

document.addEventListener("DOMContentLoaded", () => {

    // HTML要素を取得
    const songGrid = document.getElementById("songGrid");
    const searchInput = document.getElementById("searchInput");

    const songCount = document.getElementById("songCount");
    const artistCount = document.getElementById("artistCount");
    const resultCount = document.getElementById("resultCount");

    const emptyState = document.getElementById("emptyState");
    const emptyTitle = document.getElementById("emptyTitle");
    const emptyMessage = document.getElementById("emptyMessage");

    const addModal = document.getElementById("addModal");
    const addSongForm = document.getElementById("addSongForm");

    const openAddModal = document.getElementById("openAddModal");
    const emptyAddButton = document.getElementById("emptyAddButton");
    const closeAddModal = document.getElementById("closeAddModal");
    const cancelAdd = document.getElementById("cancelAdd");

    // 曲一覧の描画
    function renderSongs(keyword = "") {

        const normalizedKeyword = keyword
            .trim()
            .toLocaleLowerCase("ja");

        const filteredSongs = songs.filter(song => {

            const title = song.title.toLocaleLowerCase("ja");
            const artist = song.artist.toLocaleLowerCase("ja");

            return title.includes(normalizedKeyword) ||
                   artist.includes(normalizedKeyword);
        });

        // 統計情報の更新
        const uniqueArtists = new Set(
            songs
                .map(song => song.artist.trim())
                .filter(Boolean)
        );

        songCount.innerHTML =
            `${songs.length} <span>曲</span>`;

        artistCount.innerHTML =
            `${uniqueArtists.size} <span>組</span>`;

        resultCount.textContent =
            `${filteredSongs.length}曲`;

        // 一覧を初期化
        songGrid.innerHTML = "";

        // 検索結果がない場合
        if (filteredSongs.length === 0) {

            songGrid.hidden = true;
            emptyState.hidden = false;

            if (songs.length === 0) {
                emptyTitle.textContent =
                    "まだ曲が登録されていません";

                emptyMessage.textContent =
                    "最初の1曲を登録して、自分だけのライブラリを作りましょう。";

                emptyAddButton.hidden = false;

            } else {
                emptyTitle.textContent =
                    "曲が見つかりませんでした";

                emptyMessage.textContent =
                    "別の曲名やアーティスト名で検索してみてください。";

                emptyAddButton.hidden = true;
            }

            return;
        }

        songGrid.hidden = false;
        emptyState.hidden = true;

        // 曲カードを生成
        filteredSongs.forEach((song, index) => {

            const card = document.createElement("article");
            card.className = "song-card";

            const artwork = document.createElement("div");
            artwork.className = "song-artwork";

            const number = document.createElement("span");
            number.className = "song-number";
            number.textContent =
                `SONG ${String(index + 1).padStart(2, "0")}`;

            artwork.appendChild(number);

            const content = document.createElement("div");
            content.className = "song-card-content";

            const title = document.createElement("h3");
            title.textContent = song.title;

            const artist = document.createElement("p");
            artist.className = "song-artist";
            artist.textContent = song.artist || "アーティスト未設定";

            const meta = document.createElement("div");
            meta.className = "song-meta";

            const key = document.createElement("span");
            key.className = "song-key";
            key.textContent = song.key
                ? `KEY : ${song.key}`
                : "KEY : 未設定";

            const label = document.createElement("span");
            label.className = "song-label";
            label.textContent = "MY SONG";

            meta.append(key, label);
            content.append(title, artist, meta);

            card.append(artwork, content);

            // 現段階では選択時の機能は未実装
            card.addEventListener("click", () => {
                alert(
                    "弾き語り画面はSTEP 6で実装します。\n\n" +
                    `選択した曲：${song.title}`
                );
            });

            songGrid.appendChild(card);
        });
    }

    // モーダルを開く
    function showModal() {
        addModal.hidden = false;
        document.getElementById("songTitle").focus();
    }

    // モーダルを閉じる
    function hideModal() {
        addModal.hidden = true;
        addSongForm.reset();
    }

    // 新規登録ボタン
    openAddModal.addEventListener("click", showModal);
    emptyAddButton.addEventListener("click", showModal);

    // 閉じるボタン
    closeAddModal.addEventListener("click", hideModal);
    cancelAdd.addEventListener("click", hideModal);

    // 背景をクリックして閉じる
    addModal.addEventListener("click", (event) => {
        if (event.target === addModal) {
            hideModal();
        }
    });

    // ESCキーで閉じる
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !addModal.hidden) {
            hideModal();
        }
    });

    // 検索
    searchInput.addEventListener("input", () => {
        renderSongs(searchInput.value);
    });

    // 曲の追加
    addSongForm.addEventListener("submit", (event) => {

        event.preventDefault();

        const title = document
            .getElementById("songTitle")
            .value.trim();

        const artist = document
            .getElementById("songArtist")
            .value.trim();

        const key = document
            .getElementById("songKey")
            .value;

        if (!title) {
            alert("曲名を入力してください。");
            return;
        }

        const newSong = {
            id: Date.now(),
            title,
            artist,
            key
        };

        songs.unshift(newSong);

        // 検索を解除して新しい曲を表示
        searchInput.value = "";

        renderSongs();

        hideModal();

        alert(
            "曲を追加しました！\n" +
            "※現在は仮登録のため、ページを再読み込みすると消えます。"
        );
    });

    // 初回表示
    renderSongs();

});
