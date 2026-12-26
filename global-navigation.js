/* Shared navigation for all Study Tracer app routes. */
(() => {
  "use strict";
  // Enforce dark mode exclusively across all Study Tracer routes.
  document.documentElement.dataset.theme = "dark";
  document.documentElement.style.colorScheme = "dark";
  if (document.body.classList.contains("at-has-global-navigation")) return;
  const initialFile = location.pathname.split("/").pop() || "dashboard.html";
  if (["index.html","login.html","register.html","admin-login.html","reset-password.html"].includes(initialFile)) return;
  document.body.classList.add("at-has-global-navigation");

  const routes = [
    ["Dashboard","dashboard.html","home"],
    ["Subjects","dashboard.html?view=subjects","subjects"],
    ["Scores","dashboard.html?view=scores","scores"],
    ["Reports","dashboard.html?view=reports","reports"],
    ["Focus Shield","dashboard.html?view=focus","focus"],
    ["AI Learning","ai-learning.html","learn"],
    ["AI Tutor","ai-tutor.html","tutor"],
    ["AI Quiz","ai-quiz-setup.html","quiz"],
    ["Exam Simulator","exam-simulator.html","quiz"],
    ["English Studio","english-studio.html","learn"],
    ["Memory Mastery","memory-mastery.html","memory"],
    ["Educational Videos","educational-videos.html","videos"],
    ["Study Planner","study-plan.html","planner"],
    ["My Notes","notes.html","notes"],
    ["Notes Summary","notes-summary.html","notes"],
    ["Level Up","level-up.html","more"],
    ["University Dashboard","university-dashboard.html","university"],
    ["Notifications","notifications.html?source=tracker","notifications"],
    ["Support & Messages","support.html","support"]
  ];
  const account = (() => { try { return JSON.parse(localStorage.getItem("academic-tracker-user") || "{}"); } catch { return {}; } })();
  const isHigherTrack = account.educationTrack === "HIGHER";
  if (isHigherTrack) {
    const dashboardIndex = routes.findIndex(route => route[1] === "dashboard.html");
    if (dashboardIndex >= 0) routes.splice(dashboardIndex, 1, ["University Dashboard", "university-dashboard.html", "university"]);
    for (let i = routes.length - 1; i >= 0; i--) {
      if (["Subjects", "Scores", "Reports"].includes(routes[i][0]) || (routes[i][0] === "University Dashboard" && i !== dashboardIndex)) routes.splice(i, 1);
    }
  } else {
    for (let i = routes.length - 1; i >= 0; i--) if (routes[i][0] === "University Dashboard") routes.splice(i, 1);
  }

  const icons = {
    home:'<path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/>',
    focus:'<path d="M12 3v3M12 18v3M3 12h3M18 12h3"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
    user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    learn:'<path d="M12 18V5"/><path d="M15 13a4 4 0 0 1-3-4 4 4 0 0 1-3 4"/><path d="M18 7a3 3 0 0 0-6-2 3 3 0 0 0-6 2 3 3 0 0 0-1 5 3 3 0 0 0 2 5 3 3 0 0 0 5 2 3 3 0 0 0 5-2 3 3 0 0 0 2-5 3 3 0 0 0-1-5Z"/>',
    quiz:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h5M8 16h3"/>',
    subjects:'<path d="M4 5h16M4 12h16M4 19h16"/><circle cx="7" cy="5" r="1"/><circle cx="7" cy="12" r="1"/><circle cx="7" cy="19" r="1"/>',
    scores:'<path d="M4 19V5M4 19h16"/><path d="m7 15 3-4 3 2 5-7"/>',
    reports:'<path d="M5 3h14v18H5z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    tutor:'<path d="M12 3 2.5 8 12 13l9.5-5L12 3Z"/><path d="M6 11v5c4 3 8 3 12 0v-5M22 8v7"/>',
    videos:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
    memory:'<path d="M12 3a4 4 0 0 0-7 3 4 4 0 0 0-1 7 4 4 0 0 0 4 7h4V3Z"/><path d="M12 3a4 4 0 0 1 7 3 4 4 0 0 1 1 7 4 4 0 0 1-4 7h-4M8 9h.01M16 9h.01M8 14h.01M16 14h.01"/>',
    planner:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    notes:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7"/>',
    university:'<path d="m2 9 10-6 10 6-10 6L2 9Z"/><path d="M6 11v6c4 3 8 3 12 0v-6M22 9v7"/>',
    notifications:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
    support:'<path d="M4 5h16v12H8l-4 4z"/><path d="M8 9h8M8 13h5"/>',
    settings:'<circle cx="12" cy="12" r="3"/><path d="m19 13 2 1-2 4-2-1-2 1v2H9v-2l-2-1-2 1-2-4 2-1v-2l-2-1 2-4 2 1 2-1V4h6v2l2 1 2-1 2 4-2 1v2Z"/>',
    install:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M12 7v8m-3-3 3 3 3-3M8 17h8"/>',
    more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'
  };
  const icon = (name) => '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (icons[name] || icons.more) + '</svg>';
  const file = location.pathname.split("/").pop() || "dashboard.html";
  if (file.startsWith("admin-")) routes.push(["Admin AI","admin-ai.html","more"],["Admin setup","admin-setup.html","more"],["Admin support","admin-support.html","more"]);
  const authPage = file === "login.html" || file === "register.html";
  const brandMarkSvg = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 16 9.5 10.5 13.5 13 20 6.5"/><circle cx="20" cy="6.5" r="1.4" fill="currentColor" stroke="none"/></svg>';
  const currentTitle = (document.title || "Study Tracer").replace(/^(?:Study Tracer|Academic Tracker)\s*[·|—-]\s*/i, "").replace(/\s*[·|—-]\s*(?:Study Tracer|Academic Tracker).*$/i, "").trim() || "Workspace";
  const header = document.createElement("header");
  header.className = "at-global-header";
  header.setAttribute("aria-label","Study Tracer navigation");
  header.innerHTML = `
    <a class="at-nav-brand" href="${isHigherTrack ? "university-dashboard.html" : "dashboard.html"}" aria-label="Study Tracer home">
      <span class="at-nav-brand-mark" aria-hidden="true">${brandMarkSvg}</span><span class="at-nav-brand-name">Study <span>Tracer</span></span>
    </a>
    <p class="at-nav-page-title" aria-current="page"></p>
    <div class="at-nav-actions">
      <button class="at-nav-icon-button at-nav-notification-button" id="at-nav-notifications" type="button" aria-label="Notifications" title="Notifications"><span class="at-nav-notification-icon">${icon("notifications")}</span><span class="at-nav-notification-dot" id="at-nav-notification-dot" hidden></span></button>
      <button class="at-nav-icon-button" id="at-nav-menu-toggle" type="button" aria-label="Open page menu" aria-expanded="false" aria-controls="at-nav-menu">${icon("menu")}</button>
      <button class="at-nav-icon-button" id="at-nav-profile-toggle" type="button" aria-label="Open account menu" aria-expanded="false" aria-controls="at-nav-profile-menu">${icon("user")}</button>
    </div>
    <div class="at-nav-popover at-nav-menu" id="at-nav-menu" hidden>
      <div class="at-nav-menu-heading">Your workspace</div>
      ${routes.map(([label,href,key]) => `<a href="${href}" data-at-route="${href}">${icon(key)}<span>${label}</span></a>`).join("")}
      <div class="at-nav-menu-separator"></div>
      <div class="at-nav-menu-heading">App</div>
      <button type="button" id="at-nav-install-app" data-at-install-app>${icon("install")}<span>Install as App</span></button>
      <div class="at-nav-menu-separator"></div>
      <a href="index.html">Website home</a>
      ${authPage ? '<a href="login.html">Log in</a><a href="register.html">Create account</a>' : ""}
    </div>
    <div class="at-nav-popover at-nav-menu" id="at-nav-profile-menu" hidden>
      <div class="at-nav-menu-heading">Account</div>
      <a href="profile.html">Profile & settings</a>
      <a href="support.html">Help & support</a>
      ${authPage ? '<a href="login.html">Log in</a><a href="register.html">Create account</a>' : '<button type="button" id="at-nav-signout" class="at-nav-danger">Sign out</button>'}
    </div>`;
  const titleNode = header.querySelector(".at-nav-page-title");
  titleNode.textContent = currentTitle;
  document.body.insertBefore(header, document.body.firstChild);

  // Keep legacy handlers in the DOM, but prevent duplicate headers and navigation.
  document.querySelectorAll("header:not(.at-global-header)").forEach(el => {
    el.classList.add("at-legacy-header");
    el.setAttribute("aria-hidden","true");
  });
  document.querySelectorAll(".mobile-nav, .ai-mobile-menu, .ai-global-nav").forEach(el => {
    el.classList.add("at-legacy-sidebar");
    el.setAttribute("aria-hidden","true");
  });

  const bottom = document.createElement("nav");
  bottom.className = "at-mobile-nav";
  bottom.setAttribute("aria-label","Primary mobile navigation");
  bottom.innerHTML = `
    <a href="${isHigherTrack ? "university-dashboard.html" : "dashboard.html"}" data-at-bottom="home">${icon("home")}<span class="at-nav-label">Home</span></a>
    <a href="study-plan.html" data-at-bottom="planner">${icon("planner")}<span class="at-nav-label">Planner</span></a>
    <a href="ai-learning.html" data-at-bottom="learn">${icon("learn")}<span class="at-nav-label">AI Learn</span></a>
    <a href="ai-quiz-setup.html" data-at-bottom="quiz">${icon("quiz")}<span class="at-nav-label">Quiz</span></a>
    <button type="button" id="at-nav-more-toggle" data-at-bottom="more" aria-label="Open more pages" aria-expanded="false" aria-controls="at-nav-menu">${icon("more")}<span class="at-nav-label">More</span></button>`;
  document.body.appendChild(bottom);

  // Universal notes access is available on every authenticated app page.
  const notesScript = document.createElement("script");
  notesScript.src = "universal-notes.js";
  notesScript.defer = true;
  document.body.appendChild(notesScript);

  const menuToggle = header.querySelector("#at-nav-menu-toggle");
  const profileToggle = header.querySelector("#at-nav-profile-toggle");
  const menu = header.querySelector("#at-nav-menu");
  const profileMenu = header.querySelector("#at-nav-profile-menu");
  const moreToggle = bottom.querySelector("#at-nav-more-toggle");
  const notificationToggle = header.querySelector("#at-nav-notifications");
  if (!localStorage.getItem("academic-tracker-token")) notificationToggle.hidden = true;
  notificationToggle.addEventListener("click", () => { window.location.href = "notifications.html?source=tracker"; });
  const installButton = menu.querySelector("#at-nav-install-app");

  // In-app notification badge + lightweight live polling. No browser/OS notifications are used.
  const notificationDot = header.querySelector("#at-nav-notification-dot");
  const notificationApiBase = (window.AT_API_BASE || "https://academic-tracker-0b2q.onrender.com").replace(/\/$/, "");
  const notificationToken = () => localStorage.getItem("academic-tracker-token") || "";
  let notificationBootstrapped = false;
  let latestNotificationId = null;
  let notificationPollBusy = false;
  let notificationToastTimer = null;
  const toast = document.createElement("aside");
  toast.className = "at-notification-toast";
  toast.hidden = true;
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  toast.innerHTML = '<span class="at-notification-toast-mark" aria-hidden="true">✦</span><span class="at-notification-toast-copy"><strong></strong><small></small></span><button type="button" aria-label="Dismiss notification">×</button>';
  document.body.appendChild(toast);
  const showNotificationToast = item => {
    if (!item || file === "notifications.html" || document.visibilityState !== "visible") return;
    toast.querySelector("strong").textContent = item.title || "New notification";
    toast.querySelector("small").textContent = item.body || "Open your notification center to read this update.";
    toast.hidden = false;
    toast.onclick = event => {
      if (event.target.closest("button")) { toast.hidden = true; return; }
      window.location.href = "notifications.html?source=tracker&id=" + encodeURIComponent(item.id);
    };
    clearTimeout(notificationToastTimer);
    notificationToastTimer = setTimeout(() => { toast.hidden = true; }, 9000);
  };
  const pollNotifications = async () => {
    const token = notificationToken();
    if (!token || notificationPollBusy) { if (!token) notificationDot.hidden = true; return; }
    notificationPollBusy = true;
    try {
      const response = await fetch(notificationApiBase + "/api/notifications?limit=5&unread=true&context=tracker", {
        headers: { Authorization: "Bearer " + token, "Cache-Control": "no-store" },
        cache: "no-store"
      });
      if (response.status === 401) { notificationDot.hidden = true; return; }
      if (!response.ok) return;
      const data = await response.json();
      const unreadTotal = Number(data.unreadCount) || 0;
      notificationDot.hidden = unreadTotal === 0;
      notificationToggle.setAttribute("aria-label", unreadTotal ? "Notifications, " + unreadTotal + " unread" : "Notifications");
      notificationToggle.title = unreadTotal ? unreadTotal + " unread notification" + (unreadTotal === 1 ? "" : "s") : "Notifications";
      const newest = Array.isArray(data.notifications) ? data.notifications[0] : null;
      if (!notificationBootstrapped) {
        latestNotificationId = newest?.id || null;
        notificationBootstrapped = true;
      } else if (newest && newest.id !== latestNotificationId) {
        latestNotificationId = newest.id;
      }
      const ageMs = newest?.createdAt ? Date.now() - new Date(newest.createdAt).getTime() : Infinity;
      let alreadyToasted = "";
      try { alreadyToasted = sessionStorage.getItem("at-last-notification-toast") || ""; } catch (_) {}
      if (newest && !newest.readAt && ageMs >= 0 && ageMs < 180000 && alreadyToasted !== newest.id && document.visibilityState === "visible") {
        try { sessionStorage.setItem("at-last-notification-toast", newest.id); } catch (_) {}
        showNotificationToast(newest);
      }
    } catch (_) {
      // Keep the app usable when temporarily offline; the next poll retries.
    } finally {
      notificationPollBusy = false;
    }
  };
  toast.querySelector("button").addEventListener("click", event => { event.stopPropagation(); toast.hidden = true; });
  pollNotifications();
  window.setInterval(pollNotifications, 20000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") pollNotifications(); });
  window.addEventListener("focus", pollNotifications);
  window.addEventListener("at-notifications-updated", pollNotifications);

  let lastMenuTrigger = null;
  const setOpen = (target, trigger, open) => {
    target.hidden = !open;
    trigger.setAttribute("aria-expanded", String(open));
    if (target === menu) document.body.classList.toggle("at-nav-menu-open", open);
  };
  const closeAll = () => {
    document.body.classList.remove("at-nav-menu-open");
    setOpen(menu,menuToggle,false);
    setOpen(profileMenu,profileToggle,false);
    moreToggle.setAttribute("aria-expanded","false");
    lastMenuTrigger = null;
  };
  menuToggle.addEventListener("click", () => {
    const open = menu.hidden;
    closeAll();
    setOpen(menu,menuToggle,open);
    moreToggle.setAttribute("aria-expanded",String(open));
    if (open) lastMenuTrigger = menuToggle;
  });
  moreToggle.addEventListener("click", () => {
    const open = menu.hidden;
    closeAll();
    setOpen(menu,menuToggle,open);
    moreToggle.setAttribute("aria-expanded",String(open));
    if (open) {
      lastMenuTrigger = moreToggle;
      menu.scrollTop = 0;
    }
  });
  profileToggle.addEventListener("click", () => {
    const open = profileMenu.hidden;
    closeAll();
    setOpen(profileMenu,profileToggle,open);
    if (open) lastMenuTrigger = profileToggle;
  });
  installButton.addEventListener("click", () => {
    closeAll();
    if (typeof window.ATInstallApp === "function") {
      window.ATInstallApp();
      return;
    }
    const installScript = document.querySelector('script[data-pwa-install]');
    if (installScript) installScript.addEventListener("load", () => window.ATInstallApp?.(), { once: true });
  });
  window.addEventListener("at-pwa-install-ready", () => window.ATRefreshInstallUI?.());
  document.addEventListener("click", event => {
    if (!header.contains(event.target) && !bottom.contains(event.target)) closeAll();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && (!menu.hidden || !profileMenu.hidden)) {
      const trigger = lastMenuTrigger;
      closeAll();
      if (trigger && trigger.isConnected) trigger.focus();
    }
  });
  menu.querySelectorAll("a").forEach(a => a.addEventListener("click", closeAll));
  profileMenu.querySelectorAll("a").forEach(a => a.addEventListener("click", closeAll));

  const currentView = new URLSearchParams(location.search).get("view");
  const normalizedFile = file === "ai-tutor.html" ? "ai-learning.html" : file === "quiz.html" ? "ai-quiz-setup.html" : file;
  const bottomTarget = (normalizedFile === "dashboard.html" || (isHigherTrack && normalizedFile === "university-dashboard.html")) ? "home" :
    normalizedFile === "study-plan.html" ? "planner" :
    normalizedFile === "ai-learning.html" ? "learn" :
    normalizedFile === "ai-quiz-setup.html" ? "quiz" : "more";
  bottom.querySelectorAll("[data-at-bottom]").forEach(el => {
    const active = el.dataset.atBottom === bottomTarget;
    if (active) { el.classList.add("at-nav-active"); el.setAttribute("aria-current","page"); }
  });
  menu.querySelectorAll("[data-at-route]").forEach(a => {
    const target = a.getAttribute("data-at-route");
    const active = target.split("?")[0] === file && (!target.includes("?") || target.endsWith("view=" + currentView));
    if (active) a.setAttribute("aria-current","page");
  });

  // Dashboard section shortcuts use the existing view handlers; preserve their behaviour.
  if (file === "dashboard.html" && currentView) {
    const selectView = () => {
      const control = document.querySelector('[data-view="' + CSS.escape(currentView) + '"]');
      if (control) control.click();
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",selectView,{once:true});
    else selectView();
  }

  // Reuse the existing sign-out implementation rather than duplicating auth logic.
  const signOut = header.querySelector("#at-nav-signout");
  if (signOut) {
    const existingSignOut = document.querySelector("#signout, #mobile-signout, #quiz-signout, #profile-signout, #uni-signout, #signout-button, #logout-button, [data-action='signout']");
    if (!existingSignOut) signOut.hidden = true;
    else signOut.addEventListener("click", () => existingSignOut.click());
  }
  // Ensure theme controller is available on all application pages.
  if (!document.querySelector('script[data-global-theme], script[src$="global-theme.js"]')) {
    const themeScript = document.createElement("script");
    themeScript.src = "global-theme.js";
    themeScript.defer = true;
    themeScript.dataset.globalTheme = "true";
    document.head.appendChild(themeScript);
  }

  // Mobile/tablet-only triple-tap navigation visibility control.
  // Gestures are accepted on non-interactive navbar space so normal links and buttons remain reliable.
  const navVisibilityKey = "academic-tracker-nav-hidden";
  const navRestore = document.createElement("button");
  navRestore.type = "button";
  navRestore.id = "at-nav-restore";
  navRestore.className = "at-nav-restore";
  navRestore.setAttribute("aria-label", "Triple-tap to restore navigation");
  navRestore.setAttribute("title", "Triple-tap to restore navigation");
  navRestore.innerHTML = '<span aria-hidden="true">' + icon("menu") + '</span><span class="at-nav-restore-label">Tap 3× to show menu</span>';
  document.body.appendChild(navRestore);

  const compactNavigation = window.matchMedia("(max-width: 1024px)");
  let navHidden = false;
  const applyNavigationVisibility = () => {
    const enabled = compactNavigation.matches;
    let storedHidden = false;
    try { storedHidden = localStorage.getItem(navVisibilityKey) === "true"; } catch (_) {}
    navHidden = enabled && storedHidden;
    document.body.classList.toggle("at-nav-collapsed", navHidden);
    navRestore.hidden = !navHidden;
    if (!enabled) {
      document.body.classList.remove("at-nav-collapsed");
      navRestore.hidden = true;
    }
  };
  const setNavigationHidden = hidden => {
    if (!compactNavigation.matches) return;
    navHidden = Boolean(hidden);
    try { localStorage.setItem(navVisibilityKey, String(navHidden)); } catch (_) {}
    document.body.classList.toggle("at-nav-collapsed", navHidden);
    navRestore.hidden = !navHidden;
    navRestore.setAttribute("aria-label", navHidden ? "Triple-tap to restore navigation" : "Navigation is visible");
  };
  applyNavigationVisibility();
  if (compactNavigation.addEventListener) compactNavigation.addEventListener("change", applyNavigationVisibility);
  else compactNavigation.addListener(applyNavigationVisibility);

  const bindTripleTap = (surface, onTripleTap, isAllowedTarget) => {
    let taps = 0;
    let resetHandle = null;
    surface.addEventListener("click", event => {
      if (!compactNavigation.matches || !isAllowedTarget(event)) return;
      taps += 1;
      if (resetHandle) clearTimeout(resetHandle);
      if (taps >= 3) {
        taps = 0;
        clearTimeout(resetHandle);
        onTripleTap();
        return;
      }
      resetHandle = setTimeout(() => { taps = 0; }, 850);
    });
  };
  const isNavbarBlankSpace = event => !event.target.closest("a, button, input, select, textarea, [role='button']");
  bindTripleTap(header, () => setNavigationHidden(true), isNavbarBlankSpace);
  bindTripleTap(bottom, () => setNavigationHidden(true), event => event.target === bottom);
  bindTripleTap(navRestore, () => setNavigationHidden(false), () => true);

  // Revoke the server-side session before existing page handlers clear local credentials.
  document.addEventListener("click", event => {
    const button = event.target.closest("#signout, #mobile-signout, #quiz-signout, #profile-signout, #uni-signout, #signout-button, #logout-button, [data-action='signout']");
    if (!button) return;
    let token = "";
    try { token = localStorage.getItem("academic-tracker-token") || ""; } catch (_) {}
    if (!token) return;
    const apiBase = (window.AT_API_BASE || "https://academic-tracker-0b2q.onrender.com").replace(/\/$/, "");
    fetch(apiBase + "/api/auth/logout", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      keepalive: true
    }).catch(error => console.warn("Server-side sign-out could not be confirmed", error));
  }, true);
  // Shared sidebar system: reuse the native dashboard sidebars and provide the same
  // navigation shell on every other authenticated app page.
  const sidebarNative = document.querySelector('#student-sidebar, #uni-sidebar');
  const sidebarToggle = header.querySelector('#at-nav-menu-toggle');
  const sidebarDesktop = window.matchMedia('(min-width: 1200px)');
  let appSidebar = sidebarNative;
  let appScrim = sidebarNative ? document.querySelector('#dashboard-sidebar-scrim, #uni-sidebar-scrim') : null;
  if (!appSidebar) {
    appSidebar = document.createElement('aside');
    appSidebar.id = 'at-app-sidebar';
    appSidebar.className = 'at-app-sidebar';
    appSidebar.setAttribute('aria-label', file.startsWith('admin-') ? 'Administrator navigation' : 'Study Tracer navigation');
    const links = [...menu.querySelectorAll('a[data-at-route]')].filter(a => !file.startsWith('admin-') || a.getAttribute('href').startsWith('admin-'));
    const nav = document.createElement('nav');
    nav.className = 'at-app-sidebar-nav';
    nav.setAttribute('aria-label', 'Workspace pages');
    links.forEach(link => {
      const item = link.cloneNode(true);
      item.className = 'at-app-sidebar-link';
      item.removeAttribute('data-at-route');
      const label = item.querySelector('span');
      if (!label) { const text = document.createElement('span'); text.textContent = link.textContent.trim(); item.append(text); }
      const itemLabel = item.querySelector('span')?.textContent.trim() || link.textContent.trim();
      item.title = itemLabel;
      item.setAttribute('aria-label', itemLabel);
      if (link.getAttribute('href').split('?')[0] === file) { item.classList.add('is-active'); item.setAttribute('aria-current', 'page'); }
      nav.append(item);
    });
    const brand = document.createElement('a');
    brand.className = 'at-app-sidebar-brand';
    brand.href = file.startsWith('admin-') ? 'admin-dashboard.html' : (isHigherTrack ? 'university-dashboard.html' : 'dashboard.html');
    brand.innerHTML = '<span class="at-nav-brand-mark">S</span><span>Study <b>Tracer</b></span>';
    const footer = document.createElement('div');
    footer.className = 'at-app-sidebar-footer';
    footer.innerHTML = '<a href="profile.html">' + icon('user') + '<span>Profile &amp; settings</span></a><a href="index.html">' + icon('home') + '<span>Website home</span></a>';
    appSidebar.append(brand, nav, footer);
    document.body.insertBefore(appSidebar, document.body.firstChild);
    document.body.classList.add('at-has-generated-sidebar');
    appScrim = document.createElement('button');
    appScrim.type = 'button';
    appScrim.className = 'at-app-sidebar-scrim';
    appScrim.setAttribute('aria-label', 'Close navigation');
    appScrim.tabIndex = -1;
    document.body.append(appScrim);
  } else {
    appSidebar.classList.add('at-app-sidebar-native');
    document.body.classList.add('at-has-native-sidebar');
  }
  const closeAppSidebar = (restore) => {
    if (sidebarDesktop.matches) return;
    appSidebar.classList.remove('is-drawer-open');
    appScrim && appScrim.classList.remove('is-visible');
    appSidebar.setAttribute('aria-hidden', 'true');
    appSidebar.inert = true;
    document.body.classList.remove('at-app-sidebar-open', 'dashboard-drawer-open');
    sidebarToggle.setAttribute('aria-expanded', 'false');
    sidebarToggle.setAttribute('aria-label', 'Open navigation');
    if (restore) sidebarToggle.focus();
  };
  const syncAppSidebar = () => {
    sidebarToggle.innerHTML = sidebarDesktop.matches
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M13 9h4M13 13h4"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
    if (sidebarDesktop.matches) {
      appSidebar.classList.remove('is-drawer-open');
      appScrim && appScrim.classList.remove('is-visible');
      appSidebar.setAttribute('aria-hidden', 'false');
      appSidebar.inert = false;
      document.body.classList.remove('at-app-sidebar-open', 'dashboard-drawer-open');
      sidebarToggle.setAttribute('aria-expanded', String(sidebarNative ? !sidebarNative.closest('.app-shell, .uni-shell')?.classList.contains('is-sidebar-collapsed') : !appSidebar.classList.contains('is-collapsed')));
      sidebarToggle.setAttribute('aria-label', 'Collapse or expand sidebar');
    } else {
      if (!appSidebar.classList.contains('is-drawer-open')) { appSidebar.setAttribute('aria-hidden', 'true'); appSidebar.inert = true; }
      sidebarToggle.setAttribute('aria-expanded', String(appSidebar.classList.contains('is-drawer-open')));
      sidebarToggle.setAttribute('aria-label', appSidebar.classList.contains('is-drawer-open') ? 'Close navigation' : 'Open navigation');
    }
  };
  sidebarToggle.addEventListener('click', event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (sidebarDesktop.matches) {
      if (sidebarNative) sidebarNative.closest('.app-shell, .uni-shell')?.classList.toggle('is-sidebar-collapsed');
      else appSidebar.classList.toggle('is-collapsed');
      syncAppSidebar();
    } else if (appSidebar.classList.contains('is-drawer-open')) closeAppSidebar(false);
    else {
      appSidebar.classList.add('is-drawer-open');
      appScrim && appScrim.classList.add('is-visible');
      appSidebar.setAttribute('aria-hidden', 'false');
      appSidebar.inert = false;
      document.body.classList.add('at-app-sidebar-open', 'dashboard-drawer-open');
      sidebarToggle.setAttribute('aria-expanded', 'true');
      sidebarToggle.setAttribute('aria-label', 'Close navigation');
      appSidebar.querySelector('a[href],button:not([disabled])')?.focus();
    }
  }, true);
  if (!sidebarNative) {
    appScrim && appScrim.addEventListener('click', () => closeAppSidebar(true));
    appSidebar.addEventListener('click', event => { if (!sidebarDesktop.matches && event.target.closest('a[href],button')) closeAppSidebar(false); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && appSidebar.classList.contains('is-drawer-open')) closeAppSidebar(true); });
  }
  sidebarDesktop.addEventListener?.('change', syncAppSidebar);
  window.addEventListener('resize', syncAppSidebar, { passive: true });
  syncAppSidebar();
  const activeInstall = appSidebar.querySelector('#at-nav-install-app');
  if (activeInstall) activeInstall.addEventListener('click', () => window.ATInstallApp?.());
  sidebarToggle.classList.add('at-sidebar-toggle');
  sidebarToggle.setAttribute('aria-controls', appSidebar.id);
  if (file === 'index.html' || file === 'login.html' || file === 'register.html') document.body.classList.remove('at-has-global-navigation');
})();
