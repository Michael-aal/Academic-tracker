(() => {
  "use strict";
  const configs = [
    { shell: ".app-shell", sidebar: "#student-sidebar", toggle: "#dashboard-sidebar-toggle", scrim: "#dashboard-sidebar-scrim" },
    { shell: ".uni-shell", sidebar: "#uni-sidebar", toggle: "#uni-sidebar-toggle", scrim: "#uni-sidebar-scrim" }
  ];
  const desktop = window.matchMedia("(min-width: 1200px)");
  configs.forEach(config => {
    const shell = document.querySelector(config.shell);
    const sidebar = document.querySelector(config.sidebar);
    const toggle = document.querySelector(config.toggle);
    const scrim = document.querySelector(config.scrim);
    if (!shell || !sidebar || !toggle || !scrim) return;
    let previousFocus = null;
    const setExpanded = value => {
      toggle.setAttribute("aria-expanded", String(value));
      toggle.setAttribute("aria-label", desktop.matches
        ? (value ? "Collapse sidebar to icons" : "Expand sidebar")
        : (value ? "Close navigation" : "Open navigation"));
    };
    const closeDrawer = () => {
      sidebar.classList.remove("is-drawer-open");
      scrim.classList.remove("is-visible");
      sidebar.setAttribute("aria-hidden", "true");
      sidebar.inert = true;
      document.body.classList.remove("dashboard-drawer-open");
      setExpanded(false);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
    const openDrawer = () => {
      previousFocus = document.activeElement;
      sidebar.classList.add("is-drawer-open");
      scrim.classList.add("is-visible");
      sidebar.setAttribute("aria-hidden", "false");
      sidebar.inert = false;
      document.body.classList.add("dashboard-drawer-open");
      setExpanded(true);
      sidebar.querySelector("a[href],button:not([disabled])")?.focus();
    };
    const sync = () => {
      if (desktop.matches) {
        sidebar.classList.remove("is-drawer-open");
        scrim.classList.remove("is-visible");
        sidebar.setAttribute("aria-hidden", "false");
        sidebar.inert = false;
        document.body.classList.remove("dashboard-drawer-open");
        setExpanded(!shell.classList.contains("is-sidebar-collapsed"));
      } else {
        shell.classList.remove("is-sidebar-collapsed");
        closeDrawer();
      }
    };
    toggle.addEventListener("click", () => {
      if (desktop.matches) {
        const collapsed = shell.classList.toggle("is-sidebar-collapsed");
        setExpanded(!collapsed);
      } else if (sidebar.classList.contains("is-drawer-open")) closeDrawer();
      else openDrawer();
    });
    scrim.addEventListener("click", closeDrawer);
    sidebar.addEventListener("click", event => {
      if (!desktop.matches && event.target.closest("a[href],button")) closeDrawer();
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !desktop.matches && sidebar.classList.contains("is-drawer-open")) {
        closeDrawer();
        toggle.focus();
      }
      if (event.key === "Tab" && !desktop.matches && sidebar.classList.contains("is-drawer-open")) {
        const items = [...sidebar.querySelectorAll('a[href],button:not([disabled])')].filter(el => !el.hidden);
        if (!items.length) return;
        if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1).focus(); }
        else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0].focus(); }
      }
    });
    desktop.addEventListener?.("change", sync);
    window.addEventListener("resize", sync, { passive: true });
    sync();
  });
  const style = document.createElement("style");
  style.textContent = "body.dashboard-drawer-open{overflow:hidden}";
  document.head.append(style);
})();