/* ==============================
   My Guitar - Common App
============================== */

(function (global) {
  "use strict";

  let toastTimer = null;
  let drawerController = null;
  let drawerInitialized = false;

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

  function initDrawer() {
    if (drawerInitialized && drawerController) {
      return drawerController;
    }

    const hamburgerButton = document.getElementById("hamburgerButton");
    const sidebar = document.getElementById("sidebar");
    const overlay = document.getElementById("sidebarOverlay");

    if (!hamburgerButton || !sidebar) {
      console.warn("Drawer elements not found:", { hamburgerButton, sidebar });
      return {
        open: () => {},
        close: () => {},
        toggle: () => {},
        isOpen: () => false
      };
    }

    drawerInitialized = true;
    const mobileQuery = window.matchMedia("(max-width: 900px)");
    let isOpen = false;

    function syncState(nextOpen) {
      const shouldOpen = Boolean(nextOpen && mobileQuery.matches);
      isOpen = shouldOpen;

      sidebar.classList.toggle("is-open", isOpen);
      if (overlay) {
        overlay.classList.toggle("is-open", isOpen);
        overlay.setAttribute("aria-hidden", String(!isOpen));
      }

      document.body.classList.toggle("drawer-open", isOpen);
      hamburgerButton.setAttribute("aria-expanded", String(isOpen));
      hamburgerButton.setAttribute(
        "aria-label",
        isOpen ? "メニューを閉じる" : "メニューを開く"
      );
    }

    function open() {
      syncState(true);
    }

    function close() {
      syncState(false);
    }

    function toggle() {
      syncState(!isOpen);
    }

    hamburgerButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggle();
    });

    if (overlay) {
      overlay.addEventListener("click", () => {
        close();
      });
    }

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && isOpen) {
        close();
        hamburgerButton.focus();
      }
    });

    const handleMediaChange = () => {
      if (!mobileQuery.matches) {
        syncState(false);
      }
    };

    if (typeof mobileQuery.addEventListener === "function") {
      mobileQuery.addEventListener("change", handleMediaChange);
    } else if (typeof mobileQuery.addListener === "function") {
      mobileQuery.addListener(handleMediaChange);
    }

    syncState(false);

    drawerController = {
      open,
      close,
      toggle,
      isOpen: () => isOpen
    };

    return drawerController;
  }

  function initTabs({ defaultTab = "home", onTabChange } = {}) {
    const navItems = Array.from(document.querySelectorAll(".sidebar-nav .nav-item[data-tab]"));
    const views = Array.from(document.querySelectorAll(".tab-view[data-view]"));
    const breadcrumb = document.getElementById("pageBreadcrumb");
    const pageTitle = document.getElementById("pageTitle");

    const metaMap = {
      home: { breadcrumb: "MY LIBRARY / HOME", title: "ホーム" },
      songs: { breadcrumb: "", title: "" },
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

      if (drawerController && drawerController.isOpen()) {
        drawerController.close();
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
    initTabs,
    getDrawer: () => drawerController
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      drawerController = initDrawer();
      console.log("My Guitar application initialized.");
    });
  } else {
    drawerController = initDrawer();
    console.log("My Guitar application initialized.");
  }
})(window);