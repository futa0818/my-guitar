/* ==============================
   My Guitar - Common App
============================== */

(function (global) {
  "use strict";

  let toastTimer = null;

  function showToast(message, type = "success") {
    let toast = document.getElementById("toast");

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

  function sortSongs(songList, sortType = "newest") {
    const list = [...songList];
    const collator = new Intl.Collator("ja", { sensitivity: "base" });

    switch (sortType) {
      case "oldest":
        return list.sort((a, b) => Number(a.id ?? 0) - Number(b.id ?? 0));

      case "title-asc":
        return list.sort((a, b) => collator.compare(a.title || "", b.title || ""));

      case "title-desc":
        return list.sort((a, b) => collator.compare(b.title || "", a.title || ""));

      case "newest":
      default:
        return list.sort((a, b) => Number(b.id ?? 0) - Number(a.id ?? 0));
    }
  }

  function initTabs({ defaultTab = "home", onTabChange } = {}) {
    const navItems = Array.from(document.querySelectorAll(".sidebar-nav .nav-item[data-tab]"));
    const views = Array.from(document.querySelectorAll(".tab-view[data-view]"));
    const breadcrumb = document.getElementById("pageBreadcrumb");
    const pageTitle = document.getElementById("pageTitle");

    const metaMap = {
      home: { breadcrumb: "MY LIBRARY / HOME", title: "ホーム" },
      songs: { breadcrumb: "MY LIBRARY / MY SONGS", title: "マイソング" },
      settings: { breadcrumb: "MY LIBRARY / SETTINGS", title: "設定" }
    };

    const validTabs = navItems.map(item => item.dataset.tab);

    function activateTab(tabName, { updateHash = true } = {}) {
      const nextTab = validTabs.includes(tabName) ? tabName : defaultTab;

      navItems.forEach(item => {
        const isActive = item.dataset.tab === nextTab;
        item.classList.toggle("active", isActive);
        if (isActive) {
          item.setAttribute("aria-current", "page");
        } else {
          item.removeAttribute("aria-current");
        }
      });

      views.forEach(view => {
        view.hidden = view.dataset.view !== nextTab;
      });

      const meta = metaMap[nextTab] || metaMap[defaultTab];
      if (breadcrumb && meta) breadcrumb.textContent = meta.breadcrumb;
      if (pageTitle && meta) pageTitle.textContent = meta.title;

      if (updateHash && window.location.hash !== `#${nextTab}`) {
        history.replaceState(null, "", `#${nextTab}`);
      }

      if (typeof onTabChange === "function") {
        onTabChange(nextTab);
      }
    }

    navItems.forEach(item => {
      item.addEventListener("click", (event) => {
        event.preventDefault();
        activateTab(item.dataset.tab);
      });
    });

    window.addEventListener("hashchange", () => {
      const hashTab = window.location.hash.replace(/^#/, "");
      activateTab(hashTab, { updateHash: false });
    });

    const initialHash = window.location.hash.replace(/^#/, "");
    activateTab(initialHash || defaultTab, { updateHash: false });

    return { activateTab };
  }

  global.MyGuitarApp = {
    showToast,
    sortSongs,
    initTabs
  };

  document.addEventListener("DOMContentLoaded", () => {
    console.log("My Guitar application initialized.");
  });
})(window);