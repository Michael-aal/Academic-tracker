/* Study Tracer — Admin Console Controller (XSS-safe DOM rendering, real API data only) */
(() => {
  "use strict";

  const API_BASE = (window.AT_API_BASE || (["localhost", "127.0.0.1"].includes(window.location.hostname)
    ? window.location.origin
    : "https://academic-tracker-0b2q.onrender.com")).replace(/\/$/, "");
  const TOKEN_KEY = "academic-tracker-token";
  const USER_KEY = "academic-tracker-user";
    const ADMIN_ROLES = new Set(["ADMIN", "DEVELOPER", "DEV"]);

  const ROUTES = {
    overview: { title: "Overview", subtitle: "Real-time platform metrics and recent activity" },
    users: { title: "User Management", subtitle: "Search accounts, inspect records, and manage access" },
    recovery: { title: "Password Recovery", subtitle: "Review requests and issue verified single-use reset links" },
    academics: { title: "Academic Management", subtitle: "Default grading settings, sessions, and academic records" },
    analytics: { title: "Reports & Analytics", subtitle: "Database-backed trends across registrations and activity" },
    notifications: { title: "Notifications", subtitle: "Create, edit, publish, and unpublish announcements" },
    audit: { title: "Audit Logs", subtitle: "Append-only record of administrative actions" },
    settings: { title: "Settings", subtitle: "Profile, password, session details, and preferences" }
  };

  const state = {
    route: "overview",
    adminUser: null,
    prefs: { defaultRangeDays: 30, defaultPageSize: 20, compactTables: false },
    overviewDays: 14,
    analyticsDays: 30,
    users: { q: "", status: "ALL", track: "ALL", role: "ALL", sort: "createdAt_desc", page: 1 },
    recovery: { status: "ALL", page: 1 },
    academics: { q: "", page: 1, tab: "subjects" },
    audit: { q: "", action: "ALL", targetType: "ALL", page: 1 },
    announcements: []
  };

  const $ = id => document.getElementById(id);
  const content = $("ad-content");
  const modalBackdrop = $("ad-modal-backdrop");
  const modalEl = $("ad-modal");
  const modalTitle = $("ad-modal-title");
  const modalBody = $("ad-modal-body");
  const modalFoot = $("ad-modal-foot");
  const toastEl = $("ad-toast");
  let toastTimer = null;
  let lastFocusedEl = null;

  /* ---------------------------------------------------------------------- */
  /* DOM Helper (never interpolates untrusted strings into innerHTML)        */
  /* ---------------------------------------------------------------------- */
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, val] of Object.entries(attrs || {})) {
      if (val === null || val === undefined || val === false) continue;
      if (key === "class") node.className = String(val);
      else if (key === "text") node.textContent = String(val);
      else if (key.startsWith("on") && typeof val === "function") node.addEventListener(key.slice(2).toLowerCase(), val);
      else if (key === "style" && typeof val === "object") Object.assign(node.style, val);
      else if (val === true) node.setAttribute(key, "");
      else node.setAttribute(key, String(val));
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function svgEl(tag, attrs = {}, ...children) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, val] of Object.entries(attrs || {})) {
      if (val !== null && val !== undefined) node.setAttribute(key, String(val));
    }
    for (const child of children.flat()) {
      if (child) node.append(child);
    }
    return node;
  }

  function clearAndAppend(parent, ...nodes) {
    parent.replaceChildren(...nodes.flat().filter(Boolean));
  }

  function fmtDate(value, withTime = true) {
    if (!value) return "—";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    try {
      return new Intl.DateTimeFormat(undefined, withTime
        ? { dateStyle: "medium", timeStyle: "short" }
        : { dateStyle: "medium" }).format(d);
    } catch {
      return d.toISOString().slice(0, 10);
    }
  }

  function fmtShortDay(isoDate) {
    const d = new Date(isoDate + "T00:00:00Z");
    if (Number.isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  }

  function fmtNum(n) {
    const v = Number(n);
    return Number.isFinite(v) ? v.toLocaleString() : "—";
  }

  function toast(message, isError = false) {
    toastEl.textContent = message;
    toastEl.classList.toggle("is-error", Boolean(isError));
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 4500);
  }

  function badge(text, variant = "") {
    const cls = "ad-badge" + (variant ? " is-" + variant.toLowerCase() : "");
    return el("span", { class: cls, text: String(text || "—") });
  }

  function emptyState(title, message) {
    return el("div", { class: "ad-empty" },
      el("strong", { text: title }),
      el("p", { text: message })
    );
  }

  function errorBanner(message, retryFn) {
    return el("div", { class: "ad-banner", role: "alert" },
      el("span", { text: message }),
      retryFn ? el("button", { class: "ad-btn ad-btn-sm", type: "button", onClick: retryFn }, "Retry") : null
    );
  }

  function kpiCard(label, value, meta = "") {
    return el("article", { class: "ad-kpi" },
      el("div", { class: "ad-kpi-label" }, el("span", { text: label })),
      el("div", { class: "ad-kpi-value", text: fmtNum(value) }),
      meta ? el("div", { class: "ad-kpi-meta", text: meta }) : null
    );
  }

  function makePagination(pag, onPage) {
    if (!pag) return null;
    const prev = el("button", {
      class: "ad-btn ad-btn-sm",
      type: "button",
      disabled: pag.page <= 1,
      onClick: () => onPage(pag.page - 1)
    }, "Previous");
    const next = el("button", {
      class: "ad-btn ad-btn-sm",
      type: "button",
      disabled: pag.page >= pag.totalPages,
      onClick: () => onPage(pag.page + 1)
    }, "Next");
    return el("div", { class: "ad-pagination" },
      el("span", { text: `Page ${pag.page} of ${pag.totalPages} · ${fmtNum(pag.total)} total` }),
      el("div", { class: "ad-pagination-controls" }, prev, next)
    );
  }

  function renderBarChart(series, labelText = "Count") {
    if (!Array.isArray(series) || !series.length) {
      return emptyState("No data in range", "Records will appear here once activity occurs.");
    }
    const maxVal = Math.max(1, ...series.map(p => Number(p.count) || 0));
    const total = series.reduce((sum, p) => sum + (Number(p.count) || 0), 0);
    const width = 640;
    const height = 190;
    const padTop = 16;
    const padBottom = 8;
    const plotH = height - padTop - padBottom;
    const gap = series.length > 40 ? 2 : 4;
    const barW = Math.max(2, (width - gap * (series.length - 1)) / series.length);

    const defs = svgEl("defs", {},
      svgEl("linearGradient", { id: "adBarGrad-" + Math.random().toString(36).slice(2, 7), x1: "0", y1: "0", x2: "0", y2: "1" })
    );
    const grad = defs.firstChild;
    const gradId = grad.getAttribute("id");
    grad.append(
      svgEl("stop", { offset: "0%", "stop-color": "#a78bfa", "stop-opacity": "0.95" }),
      svgEl("stop", { offset: "100%", "stop-color": "#6d28d9", "stop-opacity": "0.45" })
    );

    const gridLines = [0, 0.5, 1].map(ratio => {
      const y = padTop + plotH * (1 - ratio);
      return svgEl("line", { x1: 0, y1: y, x2: width, y2: y, stroke: "rgba(167,139,250,0.12)", "stroke-width": 1 });
    });

    const bars = series.map((pt, idx) => {
      const val = Number(pt.count) || 0;
      const h = val === 0 ? 2 : Math.max(4, (val / maxVal) * plotH);
      const x = idx * (barW + gap);
      const y = padTop + plotH - h;
      const rect = svgEl("rect", {
        x, y, width: barW, height: h, rx: Math.min(4, barW / 2),
        fill: val === 0 ? "rgba(167,139,250,0.14)" : `url(#${gradId})`
      });
      rect.append(svgEl("title", {}, document.createTextNode(`${fmtShortDay(pt.date)}: ${val} ${labelText}`)));
      return rect;
    });

    const svg = svgEl("svg", {
      class: "ad-chart-svg",
      viewBox: `0 0 ${width} ${height}`,
      preserveAspectRatio: "none",
      role: "img",
      "aria-label": `${labelText} chart showing ${total} total across ${series.length} days`
    }, defs, ...gridLines, ...bars);

    return el("div", { class: "ad-chart-box" },
      svg,
      el("div", { class: "ad-chart-axis" },
        el("span", { text: fmtShortDay(series[0].date) }),
        el("span", { text: `Total: ${fmtNum(total)} · Peak: ${fmtNum(Math.max(...series.map(p => Number(p.count) || 0)))}/day` }),
        el("span", { text: fmtShortDay(series[series.length - 1].date) })
      )
    );
  }

  function renderDistBars(items) {
    const total = Math.max(1, items.reduce((s, i) => s + (Number(i.count) || 0), 0));
    return el("div", { class: "ad-dist-list" }, items.map(item => {
      const count = Number(item.count) || 0;
      const pct = Math.round((count / total) * 100);
      return el("div", { class: "ad-dist-row" },
        el("div", { class: "ad-dist-label" },
          el("span", { text: item.label }),
          el("strong", { text: `${fmtNum(count)} (${pct}%)` })
        ),
        el("div", { class: "ad-bar-track" },
          el("div", { class: "ad-bar-fill" + (item.variant ? " is-" + item.variant : ""), style: { width: `${count > 0 ? Math.max(3, pct) : 0}%` } })
        )
      );
    }));
  }

  /* ---------------------------------------------------------------------- */
  /* Modal Dialog                                                            */
  /* ---------------------------------------------------------------------- */
  function openModal({ title, bodyNodes = [], footNodes = [], wide = false }) {
    lastFocusedEl = document.activeElement;
    modalTitle.textContent = title;
    modalEl.classList.toggle("is-wide", Boolean(wide));
    clearAndAppend(modalBody, bodyNodes);
    clearAndAppend(modalFoot, footNodes);
    modalBackdrop.hidden = false;
    const focusTarget = modalEl.querySelector("input, select, textarea, button:not(#ad-modal-close)") || $("ad-modal-close");
    if (focusTarget) focusTarget.focus();
  }

  function closeModal() {
    modalBackdrop.hidden = true;
    modalBody.replaceChildren();
    modalFoot.replaceChildren();
    if (lastFocusedEl && typeof lastFocusedEl.focus === "function") lastFocusedEl.focus();
  }

  $("ad-modal-close").addEventListener("click", closeModal);
  modalBackdrop.addEventListener("click", e => { if (e.target === modalBackdrop) closeModal(); });

  /* ---------------------------------------------------------------------- */
  /* Auth & API                                                              */
  /* ---------------------------------------------------------------------- */
  function getToken() {
    return localStorage.getItem(TOKEN_KEY) || "";
  }

  function clearSessionAndRedirect() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    window.location.replace("admin-login.html");
  }

  async function api(path, options = {}) {
    const token = getToken();
    if (!token) { clearSessionAndRedirect(); throw new Error("Not signed in."); }
    const response = await fetch(API_BASE + path, {
      ...options,
      cache: "no-store",
      headers: {
        Authorization: "Bearer " + token,
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      clearSessionAndRedirect();
      throw new Error(data.error || "Session expired.");
    }
    if (!response.ok) {
      const err = new Error(data.error || `Request failed (${response.status}).`);
      err.status = response.status;
      throw err;
    }
    return data;
  }

  async function logout() {
    const token = getToken();
    if (token) {
      await fetch(API_BASE + "/api/auth/logout", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        keepalive: true
      }).catch(() => {});
    }
    clearSessionAndRedirect();
  }

  function updateAdminChrome(user) {
    const name = user.name || user.email || "Administrator";
    $("ad-admin-name").textContent = name;
    $("ad-admin-email").textContent = user.email || "";
    $("ad-admin-avatar").textContent = name.trim().slice(0, 1).toUpperCase() || "A";
    $("ad-role-pill").textContent = String(user.role || "ADMIN").toUpperCase();
  }

  function setRecoveryBadge(count) {
    const badgeEl = $("nav-recovery-badge");
    const n = Number(count) || 0;
    badgeEl.textContent = n > 99 ? "99+" : String(n);
    badgeEl.hidden = n <= 0;
  }

  /* ---------------------------------------------------------------------- */
  /* Sidebar & Navigation                                                    */
  /* ---------------------------------------------------------------------- */
  const shell = $("ad-shell");
  const sidebar = $("ad-sidebar");
  const scrim = $("ad-scrim");
  const mobileMenuBtn = $("ad-mobile-menu-btn");
  const desktopSidebarMedia = window.matchMedia("(min-width: 1200px)");
  let previousBodyOverflow = "";
  let drawerWasOpened = false;

  function setMobileDrawer(open, options = {}) {
    const desktop = desktopSidebarMedia.matches;
    const val = !desktop && Boolean(open);
    const wasOpen = sidebar.classList.contains("is-open");
    sidebar.classList.toggle("is-open", val);
    scrim.classList.toggle("is-open", val);
    sidebar.setAttribute("aria-hidden", String(!desktop && !val));
    // aria-hidden alone does not remove off-canvas controls from keyboard navigation.
    sidebar.inert = !desktop && !val;
    scrim.setAttribute("aria-hidden", String(!val));
    mobileMenuBtn.setAttribute("aria-expanded", String(val));
    mobileMenuBtn.setAttribute("aria-label", val ? "Close navigation menu" : "Open navigation menu");

    if (val && !wasOpen) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      drawerWasOpened = true;
      if (!options.skipFocus) {
        const firstLink = sidebar.querySelector("button:not([disabled]), a[href]");
        if (firstLink) firstLink.focus();
      }
    } else if (!val && wasOpen) {
      document.body.style.overflow = previousBodyOverflow;
      if (drawerWasOpened && !desktop && !options.skipFocus) mobileMenuBtn.focus();
      drawerWasOpened = false;
    }
  }

  function syncSidebarMode() {
    if (desktopSidebarMedia.matches) {
      setMobileDrawer(false, { skipFocus: true });
      sidebar.classList.remove("is-open");
      scrim.classList.remove("is-open");
      sidebar.setAttribute("aria-hidden", "false");
      sidebar.inert = false;
      mobileMenuBtn.setAttribute("aria-expanded", String(!shell.classList.contains("is-collapsed")));
      mobileMenuBtn.setAttribute("aria-label", shell.classList.contains("is-collapsed")
        ? "Expand navigation" : "Collapse navigation");
      document.body.style.overflow = previousBodyOverflow;
    } else {
      shell.classList.remove("is-collapsed");
      if (!sidebar.classList.contains("is-open")) {
        sidebar.setAttribute("aria-hidden", "true");
        sidebar.inert = true;
      }
      mobileMenuBtn.setAttribute("aria-expanded", String(sidebar.classList.contains("is-open")));
      mobileMenuBtn.setAttribute("aria-label", sidebar.classList.contains("is-open")
        ? "Close navigation menu" : "Open navigation menu");
    }
  }

  mobileMenuBtn.addEventListener("click", () => {
    if (desktopSidebarMedia.matches) {
      const collapsed = shell.classList.toggle("is-collapsed");
      mobileMenuBtn.setAttribute("aria-expanded", String(!collapsed));
      mobileMenuBtn.setAttribute("aria-label", collapsed ? "Expand navigation" : "Collapse navigation");
      return;
    }
    setMobileDrawer(!sidebar.classList.contains("is-open"));
  });
  scrim.addEventListener("click", () => setMobileDrawer(false));
  syncSidebarMode();
  if (typeof desktopSidebarMedia.addEventListener === "function") {
    desktopSidebarMedia.addEventListener("change", syncSidebarMode);
  } else if (typeof desktopSidebarMedia.addListener === "function") {
    desktopSidebarMedia.addListener(syncSidebarMode);
  }
  $("ad-logout-btn").addEventListener("click", logout);
  $("ad-refresh-btn").addEventListener("click", () => renderCurrentRoute());

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      if (!modalBackdrop.hidden) closeModal();
      else if (sidebar.classList.contains("is-open")) setMobileDrawer(false);
    }
    if (e.key === "Tab" && sidebar.classList.contains("is-open") && !desktopSidebarMedia.matches) {
      const focusable = [...sidebar.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
        .filter(node => node.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  // Keep destinations discoverable when the desktop rail is icon-only.
  sidebar.querySelectorAll(".ad-nav-item, .ad-ext-link, .ad-logout-btn").forEach(item => {
    const label = item.querySelector(".ad-nav-label, .ad-ext-label, .ad-profile-meta strong");
    if (label && label.textContent.trim()) item.setAttribute("title", label.textContent.trim());
  });

  document.querySelectorAll("[data-route]").forEach(btn => {
    btn.addEventListener("click", e => {
      const route = btn.getAttribute("data-route");
      if (!ROUTES[route]) return;
      e.preventDefault();
      navigate(route);
    });
  });

  function navigate(route, updateHash = true) {
    if (!ROUTES[route]) route = "overview";
    state.route = route;
    if (updateHash && window.location.hash !== "#" + route) {
      history.replaceState(null, "", "#" + route);
    }
    setMobileDrawer(false);
    $("ad-page-title").textContent = ROUTES[route].title;
    $("ad-page-subtitle").textContent = ROUTES[route].subtitle;
    document.querySelectorAll(".ad-nav-item[data-route]").forEach(item => {
      const active = item.getAttribute("data-route") === route;
      item.classList.toggle("is-active", active);
      if (active) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    });
    renderCurrentRoute();
  }

  window.addEventListener("hashchange", () => {
    const next = (window.location.hash || "#overview").slice(1);
    if (ROUTES[next] && next !== state.route) navigate(next, false);
  });

  async function renderCurrentRoute() {
    clearAndAppend(content, el("div", { class: "ad-loading", text: `Loading ${ROUTES[state.route].title.toLowerCase()}…` }));
    try {
      switch (state.route) {
        case "overview": return await renderOverview();
        case "users": return await renderUsers();
        case "recovery": return await renderRecovery();
        case "academics": return await renderAcademics();
        case "analytics": return await renderAnalytics();
        case "notifications": return await renderNotifications();
        case "audit": return await renderAuditLogs();
        case "settings": return await renderSettings();
      }
    } catch (error) {
      clearAndAppend(content, errorBanner(error.message || "Could not load this view.", renderCurrentRoute));
    }
  }

  /* ---------------------------------------------------------------------- */
  /* 1. OVERVIEW                                                             */
  /* ---------------------------------------------------------------------- */
  async function renderOverview() {
    const data = await api(`/api/admin/overview?days=${state.overviewDays}`);
    const s = data.stats || {};
    setRecoveryBadge(s.pendingRecoveries);

    const rangeButtons = [7, 14, 30, 90].map(days =>
      el("button", {
        type: "button",
        class: "ad-segment" + (state.overviewDays === days ? " is-active" : ""),
        onClick: () => { state.overviewDays = days; renderOverview(); }
      }, `${days}d`)
    );

    const kpis = el("section", { class: "ad-kpi-grid", "aria-label": "Platform metrics" },
      kpiCard("Total users", s.totalUsers, `${fmtNum(data.trackDistribution?.SECONDARY || 0)} secondary · ${fmtNum(data.trackDistribution?.HIGHER || 0)} higher`),
      kpiCard("Active accounts", s.activeUsers, `${fmtNum(s.activeLast7d)} seen in last 7 days`),
      kpiCard("Suspended accounts", s.suspendedUsers, s.suspendedUsers ? "Access revoked" : "No suspended accounts"),
      kpiCard("New registrations (30d)", s.newRegistrations30d, `${fmtNum(s.newRegistrations7d)} in last 7 days`)
    );

    const trendPanel = el("section", { class: "ad-panel" },
      el("div", { class: "ad-panel-head" },
        el("div", {},
          el("h2", { text: "Registration trend" }),
          el("p", { text: `New accounts created per day over the last ${data.days} days` })
        ),
        el("div", { class: "ad-segments", role: "group", "aria-label": "Trend range" }, rangeButtons)
      ),
      el("div", { class: "ad-panel-body" }, renderBarChart(data.registrationTrend, "registrations"))
    );

    const queuePanel = el("section", { class: "ad-panel" },
      el("div", { class: "ad-panel-head" },
        el("h2", { text: "Operational summary" }),
        el("p", { text: "Items requiring administrator awareness" })
      ),
      el("div", { class: "ad-panel-body" },
        renderDistBars([
          { label: "Active accounts", count: s.activeUsers || 0 },
          { label: "Suspended accounts", count: s.suspendedUsers || 0, variant: "danger" },
          { label: "Pending recovery requests", count: s.pendingRecoveries || 0, variant: "muted" }
        ]),
        el("div", { class: "ad-detail-kv", style: { marginTop: "18px", marginBottom: "0" } },
          el("div", { class: "ad-kv" }, el("span", { text: "Unread support" }), el("strong", { text: fmtNum(s.unreadSupportMessages) })),
          el("div", { class: "ad-kv" }, el("span", { text: "Published announcements" }), el("strong", { text: fmtNum(s.publishedAnnouncements) }))
        ),
        s.pendingRecoveries > 0
          ? el("button", { class: "ad-btn ad-btn-primary ad-btn-sm", type: "button", style: { marginTop: "14px", width: "100%" }, onClick: () => navigate("recovery") },
              `Review ${fmtNum(s.pendingRecoveries)} pending recovery request(s)`)
          : null
      )
    );

    const recentUsersPanel = el("section", { class: "ad-panel" },
      el("div", { class: "ad-panel-head" },
        el("div", {}, el("h2", { text: "Recent registrations" }), el("p", { text: "Latest accounts added to Study Tracer" })),
        el("button", { class: "ad-btn ad-btn-sm", type: "button", onClick: () => navigate("users") }, "Manage users")
      ),
      el("div", { class: "ad-panel-body is-flush" },
        !data.recentUsers?.length
          ? emptyState("No users yet", "Registered accounts will appear here automatically.")
          : el("div", { class: "ad-table-wrap" },
              el("table", { class: "ad-table" + (state.prefs.compactTables ? " is-compact" : "") },
                el("thead", {}, el("tr", {}, el("th", { text: "User" }), el("th", { text: "Track" }), el("th", { text: "Status" }), el("th", { text: "Joined" }))),
                el("tbody", {}, data.recentUsers.map(u =>
                  el("tr", {},
                    el("td", {}, el("div", { class: "ad-cell-main" }, el("strong", { text: u.name }), el("small", { text: u.email }))),
                    el("td", {}, badge(u.educationTrack === "HIGHER" ? "Higher" : "Secondary")),
                    el("td", {}, badge(u.status || "ACTIVE", u.status || "ACTIVE")),
                    el("td", { text: fmtDate(u.createdAt, false) })
                  )
                ))
              )
            )
      )
    );

    const auditPanel = el("section", { class: "ad-panel" },
      el("div", { class: "ad-panel-head" },
        el("div", {}, el("h2", { text: "Recent audit activity" }), el("p", { text: "Latest immutable administrative events" })),
        el("button", { class: "ad-btn ad-btn-sm", type: "button", onClick: () => navigate("audit") }, "View all")
      ),
      el("div", { class: "ad-panel-body is-flush" },
        !data.recentAuditLogs?.length
          ? emptyState("No audit events yet", "Administrative actions like suspensions, approvals, and announcements will be recorded here.")
          : el("div", { class: "ad-feed" }, data.recentAuditLogs.map(log =>
              el("div", { class: "ad-feed-item" },
                el("span", { class: "ad-feed-dot", "aria-hidden": "true" }),
                el("div", {},
                  el("p", { text: log.summary }),
                  el("small", { text: `${log.actorEmail} · ${log.action}` })
                ),
                el("span", { class: "ad-feed-time", text: fmtDate(log.createdAt) })
              )
            ))
      )
    );

    clearAndAppend(content, kpis, el("div", { class: "ad-grid-2" }, trendPanel, queuePanel), el("div", { class: "ad-grid-equal" }, recentUsersPanel, auditPanel));
  }

  /* ---------------------------------------------------------------------- */
  /* 2. USER MANAGEMENT                                                      */
  /* ---------------------------------------------------------------------- */
  async function renderUsers() {
    const params = new URLSearchParams({
      page: String(state.users.page),
      pageSize: String(state.prefs.defaultPageSize || 20),
      status: state.users.status,
      track: state.users.track,
      role: state.users.role,
      sort: state.users.sort
    });
    if (state.users.q) params.set("q", state.users.q);
    const data = await api("/api/admin/manage/users?" + params.toString());

    const searchInput = el("input", {
      class: "ad-input ad-search-input",
      type: "search",
      placeholder: "Search name, email, institution, or programme…",
      value: state.users.q,
      "aria-label": "Search users"
    });
    const statusSel = el("select", {
      class: "ad-select",
      "aria-label": "Filter by status",
      onChange: e => { state.users.status = e.target.value; state.users.page = 1; renderUsers(); }
    }, ["ALL", "ACTIVE", "SUSPENDED"].map(v => el("option", { value: v, selected: state.users.status === v, text: v === "ALL" ? "All statuses" : v[0] + v.slice(1).toLowerCase() })));
    const trackSel = el("select", {
      class: "ad-select",
      "aria-label": "Filter by track",
      onChange: e => { state.users.track = e.target.value; state.users.page = 1; renderUsers(); }
    }, [["ALL", "All tracks"], ["SECONDARY", "Secondary"], ["HIGHER", "Higher institution"]].map(([v, label]) => el("option", { value: v, selected: state.users.track === v, text: label })));
    const roleSel = el("select", {
      class: "ad-select",
      "aria-label": "Filter by role",
      onChange: e => { state.users.role = e.target.value; state.users.page = 1; renderUsers(); }
    }, [["ALL", "All roles"], ["USER", "Students"], ["ADMIN", "Administrators"]].map(([v, label]) => el("option", { value: v, selected: state.users.role === v, text: label })));
    const sortSel = el("select", {
      class: "ad-select",
      "aria-label": "Sort users",
      onChange: e => { state.users.sort = e.target.value; state.users.page = 1; renderUsers(); }
    }, [["createdAt_desc", "Newest first"], ["createdAt_asc", "Oldest first"], ["name_asc", "Name A–Z"], ["lastActiveAt_desc", "Recently active"]].map(([v, label]) => el("option", { value: v, selected: state.users.sort === v, text: label })));

    const toolbar = el("form", {
      class: "ad-toolbar",
      onSubmit: e => { e.preventDefault(); state.users.q = searchInput.value.trim(); state.users.page = 1; renderUsers(); }
    },
      searchInput,
      el("button", { class: "ad-btn ad-btn-primary", type: "submit" }, "Search"),
      statusSel, trackSel, roleSel, sortSel
    );

    const tableContent = !data.users?.length
      ? emptyState("No matching accounts", "Try clearing your search or adjusting the filters.")
      : el("div", { class: "ad-table-wrap" },
          el("table", { class: "ad-table" + (state.prefs.compactTables ? " is-compact" : "") },
            el("thead", {}, el("tr", {},
              el("th", { text: "Account" }),
              el("th", { text: "Role" }),
              el("th", { text: "Track" }),
              el("th", { text: "Status" }),
              el("th", { text: "Records" }),
              el("th", { text: "Last active" }),
              el("th", { style: { textAlign: "right" }, text: "Actions" })
            )),
            el("tbody", {}, data.users.map(user => {
              const isSelf = user.id === state.adminUser?.id;
              const isSuspended = user.status === "SUSPENDED";
              return el("tr", {},
                el("td", {}, el("div", { class: "ad-cell-main" }, el("strong", { text: user.name }), el("small", { text: user.email }))),
                el("td", {}, badge(user.role, ADMIN_ROLES.has(String(user.role).toUpperCase()) ? "published" : "")),
                el("td", {}, badge(user.educationTrack === "HIGHER" ? "Higher" : "Secondary")),
                el("td", {}, badge(user.status || "ACTIVE", user.status || "ACTIVE")),
                el("td", { text: user.educationTrack === "HIGHER" ? `${user._count?.universityCourses || 0} courses` : `${user._count?.subjects || 0} subjects` }),
                el("td", { text: user.lastActiveAt ? fmtDate(user.lastActiveAt, false) : "Not recorded" }),
                el("td", {},
                  el("div", { class: "ad-actions-cell" },
                    el("button", { class: "ad-btn ad-btn-sm", type: "button", onClick: () => openUserDetails(user.id) }, "Details"),
                    isSuspended
                      ? el("button", { class: "ad-btn ad-btn-primary ad-btn-sm", type: "button", onClick: () => confirmUserStatus(user, "ACTIVE") }, "Activate")
                      : el("button", { class: "ad-btn ad-btn-danger ad-btn-sm", type: "button", disabled: isSelf, title: isSelf ? "You cannot suspend your own account" : "", onClick: () => confirmUserStatus(user, "SUSPENDED") }, "Suspend")
                  )
                )
              );
            }))
          )
        );

    clearAndAppend(content,
      toolbar,
      el("section", { class: "ad-panel" },
        el("div", { class: "ad-panel-body is-flush" }, tableContent),
        makePagination(data.pagination, page => { state.users.page = page; renderUsers(); })
      )
    );
  }

  async function openUserDetails(userId) {
    openModal({ title: "Loading account details…", bodyNodes: [el("div", { class: "ad-loading", text: "Fetching account record…" })], footNodes: [] });
    try {
      const data = await api("/api/admin/manage/users/" + encodeURIComponent(userId));
      const u = data.user;
      const isSelf = u.id === state.adminUser?.id;
      const nextStatus = u.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED";
      const body = [
        el("div", { class: "ad-detail-kv" },
          el("div", { class: "ad-kv" }, el("span", { text: "Full name" }), el("strong", { text: u.name })),
          el("div", { class: "ad-kv" }, el("span", { text: "Email" }), el("strong", { text: u.email })),
          el("div", { class: "ad-kv" }, el("span", { text: "Status" }), badge(u.status, u.status)),
          el("div", { class: "ad-kv" }, el("span", { text: "Role" }), badge(u.role)),
          el("div", { class: "ad-kv" }, el("span", { text: "Academic track" }), el("strong", { text: u.educationTrack === "HIGHER" ? "Higher institution" : "Secondary school" })),
          el("div", { class: "ad-kv" }, el("span", { text: "Joined" }), el("strong", { text: fmtDate(u.createdAt) })),
          el("div", { class: "ad-kv" }, el("span", { text: "Last sign-in" }), el("strong", { text: u.lastLoginAt ? fmtDate(u.lastLoginAt) : "Not recorded" })),
          el("div", { class: "ad-kv" }, el("span", { text: "Last active" }), el("strong", { text: u.lastActiveAt ? fmtDate(u.lastActiveAt) : "Not recorded" }))
        ),
        u.institutionName ? el("p", { class: "ad-field-help", text: `Institution: ${u.institutionName}${u.programme ? " · " + u.programme : ""}${u.studyLevel ? " (" + u.studyLevel + ")" : ""}` }) : null,
        u.suspensionReason ? el("div", { class: "ad-banner" }, el("span", { text: `Suspended (${fmtDate(u.suspendedAt)}): ${u.suspensionReason}` })) : null,
        el("h3", { style: { fontSize: "13px", margin: "14px 0 10px", color: "var(--st-text-secondary)" }, text: "Academic & activity counts" }),
        el("div", { class: "ad-detail-kv" },
          el("div", { class: "ad-kv" }, el("span", { text: "Subjects" }), el("strong", { text: fmtNum(u._count?.subjects || 0) })),
          el("div", { class: "ad-kv" }, el("span", { text: "Assessment scores" }), el("strong", { text: fmtNum(u._count?.assessmentScores || 0) })),
          el("div", { class: "ad-kv" }, el("span", { text: "University courses" }), el("strong", { text: fmtNum(u._count?.universityCourses || 0) })),
          el("div", { class: "ad-kv" }, el("span", { text: "Course results" }), el("strong", { text: fmtNum(u._count?.universityResults || 0) })),
          el("div", { class: "ad-kv" }, el("span", { text: "AI quiz attempts" }), el("strong", { text: fmtNum(u._count?.aiQuizAttempts || 0) })),
          el("div", { class: "ad-kv" }, el("span", { text: "Support thread" }), el("strong", { text: u.supportConversation?.status || "None" }))
        ),
        data.auditHistory?.length
          ? el("div", {},
              el("h3", { style: { fontSize: "13px", margin: "14px 0 8px", color: "var(--st-text-secondary)" }, text: "Recent audit history" }),
              el("div", { class: "ad-feed", style: { border: "1px solid var(--st-border-hairline)", borderRadius: "10px" } },
                data.auditHistory.slice(0, 5).map(log =>
                  el("div", { class: "ad-feed-item" },
                    el("span", { class: "ad-feed-dot" }),
                    el("div", {}, el("p", { text: log.summary }), el("small", { text: log.actorEmail })),
                    el("span", { class: "ad-feed-time", text: fmtDate(log.createdAt) })
                  )
                )
              )
            )
          : null
      ];
      openModal({
        title: u.name,
        wide: true,
        bodyNodes: body,
        footNodes: [
          el("button", { class: "ad-btn", type: "button", onClick: closeModal }, "Close"),
          el("button", {
            class: "ad-btn " + (nextStatus === "SUSPENDED" ? "ad-btn-danger" : "ad-btn-primary"),
            type: "button",
            disabled: nextStatus === "SUSPENDED" && isSelf,
            onClick: () => confirmUserStatus(u, nextStatus)
          }, nextStatus === "SUSPENDED" ? "Suspend account" : "Reactivate account")
        ]
      });
    } catch (error) {
      openModal({ title: "Error", bodyNodes: [errorBanner(error.message)], footNodes: [el("button", { class: "ad-btn", type: "button", onClick: closeModal }, "Close")] });
    }
  }

  function confirmUserStatus(user, nextStatus) {
    const isSuspend = nextStatus === "SUSPENDED";
    const reasonInput = el("textarea", {
      class: "ad-textarea",
      id: "ad-status-reason",
      maxlength: "500",
      placeholder: isSuspend ? "Document why this account is being suspended (recorded in audit logs)…" : "Optional note for reactivating this account…"
    });
    const confirmBtn = el("button", {
      class: "ad-btn " + (isSuspend ? "ad-btn-danger" : "ad-btn-primary"),
      type: "button",
      onClick: async () => {
        confirmBtn.disabled = true;
        try {
          await api(`/api/admin/manage/users/${encodeURIComponent(user.id)}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status: nextStatus, reason: reasonInput.value.trim() || undefined })
          });
          closeModal();
          toast(isSuspend ? `Suspended ${user.email}. All active sessions were revoked.` : `Reactivated ${user.email}.`);
          renderCurrentRoute();
        } catch (err) {
          confirmBtn.disabled = false;
          toast(err.message, true);
        }
      }
    }, isSuspend ? "Confirm suspension" : "Confirm activation");

    openModal({
      title: isSuspend ? "Suspend account" : "Reactivate account",
      bodyNodes: [
        el("p", { style: { marginTop: "0", fontSize: "13.5px", color: "var(--st-text-secondary)" },
          text: isSuspend
            ? `Suspending ${user.name} (${user.email}) will immediately sign out all active sessions and block future logins until reactivated.`
            : `Reactivating ${user.name} (${user.email}) restores normal sign-in access.` }),
        el("div", { class: "ad-field" },
          el("label", { for: "ad-status-reason", text: isSuspend ? "Suspension reason (optional, audited)" : "Reactivation note (optional, audited)" }),
          reasonInput
        )
      ],
      footNodes: [el("button", { class: "ad-btn", type: "button", onClick: closeModal }, "Cancel"), confirmBtn]
    });
  }

  /* ---------------------------------------------------------------------- */
  /* 3. PASSWORD RECOVERY                                                    */
  /* ---------------------------------------------------------------------- */
  async function renderRecovery() {
    const params = new URLSearchParams({
      page: String(state.recovery.page),
      pageSize: String(state.prefs.defaultPageSize || 20),
      status: state.recovery.status
    });
    const data = await api("/api/admin/recovery-requests?" + params.toString());
    setRecoveryBadge(data.pendingCount);

    const statusSel = el("select", {
      class: "ad-select",
      "aria-label": "Filter recovery requests by status",
      onChange: e => { state.recovery.status = e.target.value; state.recovery.page = 1; renderRecovery(); }
    }, ["ALL", "PENDING", "APPROVED", "REJECTED", "USED", "EXPIRED"].map(s => el("option", { value: s, selected: state.recovery.status === s, text: s === "ALL" ? "All statuses" : s[0] + s.slice(1).toLowerCase() })));

    const notice = el("div", { class: "ad-banner is-success" },
      el("span", { text: "Admin-assisted workflow (no external email API): verify the requester's identity before approving. Approved requests generate a single-use reset link valid for 30 minutes. Admins never view or set passwords directly." })
    );

    const tableBody = !data.requests?.length
      ? emptyState("No recovery requests", "When users submit a request at reset-password.html, it will appear here for review.")
      : el("div", { class: "ad-table-wrap" },
          el("table", { class: "ad-table" + (state.prefs.compactTables ? " is-compact" : "") },
            el("thead", {}, el("tr", {},
              el("th", { text: "Requested email" }),
              el("th", { text: "Matched account" }),
              el("th", { text: "Status" }),
              el("th", { text: "Submitted" }),
              el("th", { text: "Review note" }),
              el("th", { style: { textAlign: "right" }, text: "Actions" })
            )),
            el("tbody", {}, data.requests.map(req =>
              el("tr", {},
                el("td", {}, el("div", { class: "ad-cell-main" }, el("strong", { text: req.requestedEmail }), req.requesterNote ? el("small", { text: `Note: ${req.requesterNote}` }) : el("small", { text: "No note supplied" }))),
                el("td", {}, req.user
                  ? el("div", { class: "ad-cell-main" }, el("strong", { text: req.user.name }), el("small", { text: `${req.user.educationTrack} · ${req.user.status}` }))
                  : badge("No matching account", "expired")),
                el("td", {}, badge(req.status, req.status)),
                el("td", { text: fmtDate(req.createdAt) }),
                el("td", { text: req.verificationMethod || req.adminNote || "—" }),
                el("td", {},
                  el("div", { class: "ad-actions-cell" },
                    req.status === "PENDING" ? el("button", {
                      class: "ad-btn ad-btn-primary ad-btn-sm",
                      type: "button",
                      disabled: !req.user || req.user.status === "SUSPENDED",
                      title: !req.user ? "No registered account matches this email" : req.user.status === "SUSPENDED" ? "Reactivate account first" : "",
                      onClick: () => openApproveRecoveryModal(req)
                    }, "Approve") : null,
                    req.status === "PENDING" ? el("button", {
                      class: "ad-btn ad-btn-danger ad-btn-sm",
                      type: "button",
                      onClick: () => openRejectRecoveryModal(req)
                    }, "Reject") : null,
                    req.status !== "PENDING" ? el("span", { class: "ad-field-help", text: req.reviewedBy ? `By ${req.reviewedBy.name}` : "Processed" }) : null
                  )
                )
              )
            ))
          )
        );

    clearAndAppend(content,
      notice,
      el("div", { class: "ad-toolbar" }, statusSel, el("span", { class: "ad-field-help", text: `${fmtNum(data.pendingCount)} pending request(s)` })),
      el("section", { class: "ad-panel" },
        el("div", { class: "ad-panel-body is-flush" }, tableBody),
        makePagination(data.pagination, page => { state.recovery.page = page; renderRecovery(); })
      )
    );
  }

  function openApproveRecoveryModal(req) {
    const methodInput = el("input", { class: "ad-input", id: "rec-method", maxlength: "80", placeholder: "e.g. In-person ID check, verified school phone" });
    const noteInput = el("textarea", { class: "ad-textarea", id: "rec-admin-note", maxlength: "500", placeholder: "Optional verification details (never include passwords)" });
    const verifyCheck = el("input", { type: "checkbox", id: "rec-verify-confirm" });
    const submitBtn = el("button", {
      class: "ad-btn ad-btn-primary",
      type: "button",
      onClick: async () => {
        if (!verifyCheck.checked) return toast("Confirm identity verification first.", true);
        if (methodInput.value.trim().length < 3) return toast("Describe how identity was verified.", true);
        submitBtn.disabled = true;
        try {
          const result = await api(`/api/admin/recovery-requests/${encodeURIComponent(req.id)}/approve`, {
            method: "POST",
            body: JSON.stringify({
              verificationConfirmed: true,
              verificationMethod: methodInput.value.trim(),
              adminNote: noteInput.value.trim() || undefined
            })
          });
          const fullLink = `${window.location.origin}/${result.resetPath}`;
          showOneTimeResetLinkModal(req.requestedEmail, fullLink, result.expiresAt);
          renderRecovery();
        } catch (err) {
          submitBtn.disabled = false;
          toast(err.message, true);
        }
      }
    }, "Issue single-use reset link");

    openModal({
      title: "Approve password recovery",
      bodyNodes: [
        el("p", { style: { marginTop: "0", fontSize: "13.5px", color: "var(--st-text-secondary)" },
          text: `Issue a 30-minute, single-use reset link for ${req.user.name} (${req.requestedEmail}). Only its SHA-256 hash is stored on the server.` }),
        el("div", { class: "ad-field" }, el("label", { for: "rec-method", text: "Identity verification method *" }), methodInput),
        el("div", { class: "ad-field" }, el("label", { for: "rec-admin-note", text: "Admin note (optional)" }), noteInput),
        el("label", { class: "ad-checkbox-row", for: "rec-verify-confirm" }, verifyCheck, el("span", { text: "I confirm I independently verified the identity of the account owner." }))
      ],
      footNodes: [el("button", { class: "ad-btn", type: "button", onClick: closeModal }, "Cancel"), submitBtn]
    });
  }

  function showOneTimeResetLinkModal(email, fullLink, expiresAt) {
    const copyBtn = el("button", {
      class: "ad-btn ad-btn-primary",
      type: "button",
      onClick: async () => {
        try {
          await navigator.clipboard.writeText(fullLink);
          toast("Reset link copied. Share it securely with the verified owner.");
        } catch {
          toast("Select and copy the link manually.", true);
        }
      }
    }, "Copy reset link");
    openModal({
      title: "Single-use reset link ready",
      wide: true,
      bodyNodes: [
        el("div", { class: "ad-banner" }, el("span", { text: "Displayed once only. The raw token is not saved in PostgreSQL and cannot be retrieved after you close this dialog." })),
        el("p", { style: { fontSize: "13.5px", color: "var(--st-text-secondary)" }, text: `Share this link privately with ${email} over your verified channel. Expires at ${fmtDate(expiresAt)}.` }),
        el("div", { class: "ad-token-box" }, el("div", { class: "ad-mono", text: fullLink }))
      ],
      footNodes: [copyBtn, el("button", { class: "ad-btn", type: "button", onClick: closeModal }, "Done")]
    });
  }

  function openRejectRecoveryModal(req) {
    const noteInput = el("textarea", { class: "ad-textarea", id: "rec-reject-note", maxlength: "500", placeholder: "Reason for rejecting this request (recorded in audit logs)…" });
    const btn = el("button", {
      class: "ad-btn ad-btn-danger",
      type: "button",
      onClick: async () => {
        btn.disabled = true;
        try {
          await api(`/api/admin/recovery-requests/${encodeURIComponent(req.id)}/reject`, {
            method: "POST",
            body: JSON.stringify({ adminNote: noteInput.value.trim() || undefined })
          });
          closeModal();
          toast("Recovery request rejected.");
          renderRecovery();
        } catch (err) {
          btn.disabled = false;
          toast(err.message, true);
        }
      }
    }, "Reject request");
    openModal({
      title: "Reject recovery request",
      bodyNodes: [
        el("p", { style: { marginTop: "0", fontSize: "13.5px", color: "var(--st-text-secondary)" }, text: `Reject the password recovery request submitted for ${req.requestedEmail}?` }),
        el("div", { class: "ad-field" }, el("label", { for: "rec-reject-note", text: "Reason (optional, audited)" }), noteInput)
      ],
      footNodes: [el("button", { class: "ad-btn", type: "button", onClick: closeModal }, "Cancel"), btn]
    });
  }

  /* ---------------------------------------------------------------------- */
  /* 4. ACADEMIC MANAGEMENT                                                  */
  /* ---------------------------------------------------------------------- */
  async function renderAcademics() {
    const params = new URLSearchParams({ page: String(state.academics.page), pageSize: "15" });
    if (state.academics.q) params.set("q", state.academics.q);
    const data = await api("/api/admin/academics?" + params.toString());
    const cfg = data.config;
    const sum = data.summary || {};

    const kpis = el("section", { class: "ad-kpi-grid" },
      kpiCard("Subjects", sum.totalSubjects, sum.averageSubjectTarget !== null ? `Avg target: ${sum.averageSubjectTarget}%` : "No targets yet"),
      kpiCard("Secondary scores", sum.totalScores, "Recorded term rows"),
      kpiCard("University courses", sum.totalCourses, `${fmtNum(sum.totalUniversityResults)} course results`),
      kpiCard("AI quiz attempts", sum.totalQuizAttempts, "Across student accounts")
    );

    const yearIn = el("input", { class: "ad-input", value: cfg.defaultAcademicYear, maxlength: "30", required: true });
    const termSel = el("select", { class: "ad-select" }, ["Term 1", "Term 2", "Term 3"].map(t => el("option", { value: t, selected: cfg.defaultTerm === t, text: t })));
    const semSel = el("select", { class: "ad-select" }, ["Semester 1", "Semester 2"].map(s => el("option", { value: s, selected: cfg.defaultSemester === s, text: s })));
    const ca1In = el("input", { class: "ad-input", type: "number", min: "1", max: "100", value: cfg.secondaryDefaults.ca1Max });
    const ca2In = el("input", { class: "ad-input", type: "number", min: "1", max: "100", value: cfg.secondaryDefaults.ca2Max });
    const ca3In = el("input", { class: "ad-input", type: "number", min: "1", max: "100", value: cfg.secondaryDefaults.ca3Max });
    const sExamIn = el("input", { class: "ad-input", type: "number", min: "1", max: "100", value: cfg.secondaryDefaults.examMax });
    const uCaIn = el("input", { class: "ad-input", type: "number", min: "1", max: "100", value: cfg.universityDefaults.caMax });
    const uExamIn = el("input", { class: "ad-input", type: "number", min: "1", max: "100", value: cfg.universityDefaults.examMax });

    const saveCfgBtn = el("button", { class: "ad-btn ad-btn-primary", type: "submit" }, "Save academic defaults");
    const cfgForm = el("form", {
      onSubmit: async e => {
        e.preventDefault();
        saveCfgBtn.disabled = true;
        try {
          await api("/api/admin/academics/config", {
            method: "PATCH",
            body: JSON.stringify({
              defaultAcademicYear: yearIn.value.trim(),
              defaultTerm: termSel.value,
              defaultSemester: semSel.value,
              secondaryDefaults: { ca1Max: Number(ca1In.value), ca2Max: Number(ca2In.value), ca3Max: Number(ca3In.value), examMax: Number(sExamIn.value) },
              universityDefaults: { caMax: Number(uCaIn.value), examMax: Number(uExamIn.value) }
            })
          });
          toast("Academic defaults saved and audited.");
          renderAcademics();
        } catch (err) {
          toast(err.message, true);
        } finally {
          saveCfgBtn.disabled = false;
        }
      }
    },
      el("div", { class: "ad-form-grid-3" },
        el("div", { class: "ad-field" }, el("label", { text: "Default academic year" }), yearIn),
        el("div", { class: "ad-field" }, el("label", { text: "Default secondary term" }), termSel),
        el("div", { class: "ad-field" }, el("label", { text: "Default university semester" }), semSel)
      ),
      el("div", { class: "ad-form-grid-3" },
        el("div", { class: "ad-field" }, el("label", { text: "Secondary CA1 / CA2 / CA3 max" }), el("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px" } }, ca1In, ca2In, ca3In)),
        el("div", { class: "ad-field" }, el("label", { text: "Secondary exam max" }), sExamIn),
        el("div", { class: "ad-field" }, el("label", { text: "University CA / exam max" }), el("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" } }, uCaIn, uExamIn))
      ),
      el("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" } },
        el("span", { class: "ad-field-help", text: cfg.updatedAt ? `Last updated: ${fmtDate(cfg.updatedAt)}. Existing student scores and formulas are never modified.` : "Using baseline defaults. Existing student scores and formulas are never modified." }),
        saveCfgBtn
      )
    );

    const tabBtns = [["subjects", "Subjects"], ["sessions", "Academic sessions"], ["records", "User records"]].map(([id, label]) =>
      el("button", {
        type: "button",
        class: "ad-segment" + (state.academics.tab === id ? " is-active" : ""),
        onClick: () => { state.academics.tab = id; renderAcademics(); }
      }, label)
    );

    let tabBody;
    if (state.academics.tab === "subjects") {
      const searchIn = el("input", { class: "ad-input ad-search-input", type: "search", placeholder: "Search subject, owner name, or email…", value: state.academics.q });
      tabBody = el("div", {},
        el("form", { class: "ad-toolbar", style: { padding: "14px 16px 0" }, onSubmit: e => { e.preventDefault(); state.academics.q = searchIn.value.trim(); state.academics.page = 1; renderAcademics(); } },
          searchIn, el("button", { class: "ad-btn ad-btn-sm", type: "submit" }, "Filter")
        ),
        !data.subjects?.length
          ? emptyState("No subjects found", "Student subjects will appear here as learners set up their trackers.")
          : el("div", { class: "ad-table-wrap" },
              el("table", { class: "ad-table" + (state.prefs.compactTables ? " is-compact" : "") },
                el("thead", {}, el("tr", {}, el("th", { text: "Subject" }), el("th", { text: "Student" }), el("th", { text: "Target" }), el("th", { text: "Saved terms" }), el("th", { text: "Updated" }))),
                el("tbody", {}, data.subjects.map(sub =>
                  el("tr", {},
                    el("td", {}, el("strong", { text: sub.name })),
                    el("td", {}, el("div", { class: "ad-cell-main" }, el("strong", { text: sub.user?.name || "—" }), el("small", { text: sub.user?.email || "" }))),
                    el("td", { text: `${sub.targetPercentage}%` }),
                    el("td", { text: fmtNum(sub._count?.assessmentScores || 0) }),
                    el("td", { text: fmtDate(sub.updatedAt, false) })
                  )
                ))
              )
            ),
        makePagination(data.subjectsPagination, page => { state.academics.page = page; renderAcademics(); })
      );
    } else if (state.academics.tab === "sessions") {
      const secRows = data.sessions?.secondary || [];
      const hiRows = data.sessions?.higher || [];
      tabBody = el("div", { class: "ad-panel-body" },
        el("div", { class: "ad-grid-equal" },
          el("div", {},
            el("h3", { style: { fontSize: "13px", margin: "0 0 10px", color: "var(--st-text-secondary)" }, text: "Secondary school terms" }),
            !secRows.length ? emptyState("No term records", "No secondary assessment records exist yet.")
              : el("table", { class: "ad-table" }, el("thead", {}, el("tr", {}, el("th", { text: "Year" }), el("th", { text: "Term" }), el("th", { text: "Score rows" }))),
                  el("tbody", {}, secRows.map(r => el("tr", {}, el("td", { text: r.academicYear }), el("td", { text: r.period }), el("td", { text: fmtNum(r.records) })))))
          ),
          el("div", {},
            el("h3", { style: { fontSize: "13px", margin: "0 0 10px", color: "var(--st-text-secondary)" }, text: "University semesters" }),
            !hiRows.length ? emptyState("No semester records", "No university course results exist yet.")
              : el("table", { class: "ad-table" }, el("thead", {}, el("tr", {}, el("th", { text: "Year" }), el("th", { text: "Semester" }), el("th", { text: "Result rows" }))),
                  el("tbody", {}, hiRows.map(r => el("tr", {}, el("td", { text: r.academicYear }), el("td", { text: r.period }), el("td", { text: fmtNum(r.records) })))))
          )
        )
      );
    } else {
      tabBody = !data.userRecords?.length
        ? emptyState("No student records", "Registered student accounts will appear here.")
        : el("div", { class: "ad-table-wrap" },
            el("table", { class: "ad-table" + (state.prefs.compactTables ? " is-compact" : "") },
              el("thead", {}, el("tr", {}, el("th", { text: "Student" }), el("th", { text: "Track" }), el("th", { text: "Current session" }), el("th", { text: "Subjects / Courses" }), el("th", { text: "Scores / Results" }), el("th", { text: "Quizzes" }))),
              el("tbody", {}, data.userRecords.map(u =>
                el("tr", {},
                  el("td", {}, el("div", { class: "ad-cell-main" }, el("strong", { text: u.name }), el("small", { text: u.email }))),
                  el("td", {}, badge(u.educationTrack === "HIGHER" ? "Higher" : "Secondary")),
                  el("td", { text: `${u.currentAcademicYear} · ${u.educationTrack === "HIGHER" ? u.currentSemester : u.currentTerm}` }),
                  el("td", { text: u.educationTrack === "HIGHER" ? fmtNum(u._count?.universityCourses || 0) : fmtNum(u._count?.subjects || 0) }),
                  el("td", { text: u.educationTrack === "HIGHER" ? fmtNum(u._count?.universityResults || 0) : fmtNum(u._count?.assessmentScores || 0) }),
                  el("td", { text: fmtNum(u._count?.aiQuizAttempts || 0) })
                )
              ))
            )
          );
    }

    clearAndAppend(content,
      kpis,
      el("section", { class: "ad-panel" },
        el("div", { class: "ad-panel-head" }, el("div", {}, el("h2", { text: "Academic defaults configuration" }), el("p", { text: "Stored safely in platform_settings without altering historical student calculations" }))),
        el("div", { class: "ad-panel-body" }, cfgForm)
      ),
      el("section", { class: "ad-panel" },
        el("div", { class: "ad-panel-head" }, el("h2", { text: "Academic records overview" }), el("div", { class: "ad-segments" }, tabBtns)),
        el("div", { class: "ad-panel-body is-flush" }, tabBody)
      )
    );
  }

  /* ---------------------------------------------------------------------- */
  /* 5. REPORTS & ANALYTICS                                                  */
  /* ---------------------------------------------------------------------- */
  async function renderAnalytics() {
    const data = await api(`/api/admin/analytics?days=${state.analyticsDays}`);
    const aa = data.academicActivity || {};

    const rangeSel = el("div", { class: "ad-segments", role: "group", "aria-label": "Analytics period" },
      [7, 30, 90].map(d => el("button", {
        type: "button",
        class: "ad-segment" + (state.analyticsDays === d ? " is-active" : ""),
        onClick: () => { state.analyticsDays = d; renderAnalytics(); }
      }, `Last ${d} days`))
    );

    const kpis = el("section", { class: "ad-kpi-grid" },
      kpiCard(`Scores updated (${data.days}d)`, aa.assessmentScoresUpdated, "Secondary assessments"),
      kpiCard(`Results updated (${data.days}d)`, aa.universityResultsUpdated, "University courses"),
      kpiCard(`Quizzes created (${data.days}d)`, aa.quizAttemptsCreated, "AI quiz attempts"),
      kpiCard(`AI requests (${data.days}d)`, aa.aiRequestsRecorded, "Logged provider calls")
    );

    const statusItems = (data.statusDistribution || []).map(s => ({
      label: s.status === "SUSPENDED" ? "Suspended" : "Active",
      count: s.count,
      variant: s.status === "SUSPENDED" ? "danger" : ""
    }));
    const trackItems = (data.trackDistribution || []).map(t => ({
      label: t.track === "HIGHER" ? "Higher institution" : "Secondary school",
      count: t.count
    }));

    clearAndAppend(content,
      el("div", { class: "ad-toolbar", style: { justifyContent: "space-between" } },
        rangeSel,
        el("span", { class: "ad-field-help", text: "All metrics come directly from PostgreSQL. Active-user timestamps began tracking when the admin schema migration was applied." })
      ),
      kpis,
      el("div", { class: "ad-grid-equal" },
        el("section", { class: "ad-panel" },
          el("div", { class: "ad-panel-head" }, el("h2", { text: "New registrations" }), el("p", { text: `Daily sign-ups (${data.days}d)` })),
          el("div", { class: "ad-panel-body" }, renderBarChart(data.registrationsSeries, "registrations"))
        ),
        el("section", { class: "ad-panel" },
          el("div", { class: "ad-panel-head" }, el("h2", { text: "Active accounts" }), el("p", { text: `Accounts with lastActiveAt in each day (${data.days}d)` })),
          el("div", { class: "ad-panel-body" }, renderBarChart(data.activeUsersSeries, "active users"))
        )
      ),
      el("div", { class: "ad-grid-equal", style: { marginTop: "16px" } },
        el("section", { class: "ad-panel" },
          el("div", { class: "ad-panel-head" }, el("h2", { text: "Account status distribution" })),
          el("div", { class: "ad-panel-body" }, statusItems.length ? renderDistBars(statusItems) : emptyState("No accounts", "Account status bars appear once users exist."))
        ),
        el("section", { class: "ad-panel" },
          el("div", { class: "ad-panel-head" }, el("h2", { text: "Education track distribution" })),
          el("div", { class: "ad-panel-body" }, trackItems.length ? renderDistBars(trackItems) : emptyState("No accounts", "Education track bars appear once users exist."))
        )
      ),
      el("div", { class: "ad-grid-equal", style: { marginTop: "16px" } },
        el("section", { class: "ad-panel" },
          el("div", { class: "ad-panel-head" }, el("h2", { text: `AI tool usage (${data.days}d)` })),
          el("div", { class: "ad-panel-body" },
            data.aiActions?.length
              ? renderDistBars(data.aiActions.map(a => ({ label: a.action, count: a.count })))
              : emptyState("No AI usage in range", "AI provider requests recorded in this window will appear here.")
          )
        ),
        el("section", { class: "ad-panel" },
          el("div", { class: "ad-panel-head" }, el("h2", { text: "Support conversation statuses" })),
          el("div", { class: "ad-panel-body" },
            data.supportBreakdown?.length
              ? renderDistBars(data.supportBreakdown.map(s => ({ label: s.status.replace(/_/g, " "), count: s.count })))
              : emptyState("No support conversations", "Student support threads will be summarized here.")
          )
        )
      )
    );
  }

  /* ---------------------------------------------------------------------- */
  /* 6. NOTIFICATIONS (Announcements)                                        */
  /* ---------------------------------------------------------------------- */
  async function renderNotifications() {
    const data = await api("/api/admin/announcements");
    state.announcements = data.announcements || [];

    const createBtn = el("button", { class: "ad-btn ad-btn-primary", type: "button", onClick: () => openAnnouncementModal(null) }, "+ New announcement");

    const tableBody = !state.announcements.length
      ? emptyState("No announcements yet", "Create a draft announcement, choose an audience, and publish when ready.")
      : el("div", { class: "ad-table-wrap" },
          el("table", { class: "ad-table" + (state.prefs.compactTables ? " is-compact" : "") },
            el("thead", {}, el("tr", {},
              el("th", { text: "Announcement" }),
              el("th", { text: "Category" }),
              el("th", { text: "Audience" }),
              el("th", { text: "Status" }),
              el("th", { text: "Recipients" }),
              el("th", { style: { textAlign: "right" }, text: "Actions" })
            )),
            el("tbody", {}, state.announcements.map(item =>
              el("tr", {},
                el("td", {}, el("div", { class: "ad-cell-main" }, el("strong", { text: item.title }), el("small", { text: item.body.slice(0, 90) + (item.body.length > 90 ? "…" : "") }))),
                el("td", {}, badge(item.category, item.category)),
                el("td", { text: item.audience }),
                el("td", {}, badge(item.status, item.status)),
                el("td", { text: fmtNum(item.recipientCount || 0) }),
                el("td", {},
                  el("div", { class: "ad-actions-cell" },
                    el("button", { class: "ad-btn ad-btn-sm", type: "button", onClick: () => openAnnouncementModal(item) }, "Edit"),
                    item.status !== "PUBLISHED"
                      ? el("button", { class: "ad-btn ad-btn-primary ad-btn-sm", type: "button", onClick: () => toggleAnnouncementPublish(item, true) }, "Publish")
                      : el("button", { class: "ad-btn ad-btn-danger ad-btn-sm", type: "button", onClick: () => toggleAnnouncementPublish(item, false) }, "Unpublish")
                  )
                )
              )
            ))
          )
        );

    clearAndAppend(content,
      el("div", { class: "ad-toolbar", style: { justifyContent: "space-between" } },
        el("span", { class: "ad-field-help", text: "Published announcements deliver in-app notifications backed by the existing Notification table. Unpublishing hides them from students without deleting records." }),
        createBtn
      ),
      el("section", { class: "ad-panel" }, el("div", { class: "ad-panel-body is-flush" }, tableBody))
    );
  }

  function openAnnouncementModal(existing) {
    const titleIn = el("input", { class: "ad-input", id: "ann-title", maxlength: "120", value: existing?.title || "", required: true, placeholder: "e.g. Scheduled maintenance notice" });
    const bodyIn = el("textarea", { class: "ad-textarea", id: "ann-body", maxlength: "4000", rows: "5", required: true, placeholder: "Write a clear message for students…" }, existing?.body || "");
    const catSel = el("select", { class: "ad-select", id: "ann-cat" },
      ["ANNOUNCEMENT", "UPDATE", "MAINTENANCE"].map(c => el("option", { value: c, selected: (existing?.category || "ANNOUNCEMENT") === c, text: c[0] + c.slice(1).toLowerCase() }))
    );
    const audSel = el("select", { class: "ad-select", id: "ann-aud" },
      [["ALL", "All active students"], ["SECONDARY", "Secondary school only"], ["HIGHER", "Higher institution only"]].map(([v, label]) => el("option", { value: v, selected: (existing?.audience || "ALL") === v, text: label }))
    );
    const saveBtn = el("button", {
      class: "ad-btn ad-btn-primary",
      type: "button",
      onClick: async () => {
        const payload = { title: titleIn.value.trim(), body: bodyIn.value.trim(), category: catSel.value, audience: audSel.value };
        if (payload.title.length < 3 || payload.body.length < 3) return toast("Title and message must be at least 3 characters.", true);
        saveBtn.disabled = true;
        try {
          if (existing) {
            await api(`/api/admin/announcements/${encodeURIComponent(existing.id)}`, { method: "PATCH", body: JSON.stringify(payload) });
            toast("Announcement updated.");
          } else {
            await api("/api/admin/announcements", { method: "POST", body: JSON.stringify(payload) });
            toast("Draft announcement created.");
          }
          closeModal();
          renderNotifications();
        } catch (err) {
          saveBtn.disabled = false;
          toast(err.message, true);
        }
      }
    }, existing ? "Save changes" : "Create draft");

    openModal({
      title: existing ? "Edit announcement" : "New announcement",
      bodyNodes: [
        el("div", { class: "ad-field" }, el("label", { for: "ann-title", text: "Title" }), titleIn),
        el("div", { class: "ad-form-grid" },
          el("div", { class: "ad-field" }, el("label", { for: "ann-cat", text: "Category" }), catSel),
          el("div", { class: "ad-field" }, el("label", { for: "ann-aud", text: "Audience" }), audSel)
        ),
        el("div", { class: "ad-field" }, el("label", { for: "ann-body", text: "Message" }), bodyIn)
      ],
      footNodes: [el("button", { class: "ad-btn", type: "button", onClick: closeModal }, "Cancel"), saveBtn]
    });
  }

  function toggleAnnouncementPublish(item, publish) {
    const btn = el("button", {
      class: "ad-btn " + (publish ? "ad-btn-primary" : "ad-btn-danger"),
      type: "button",
      onClick: async () => {
        btn.disabled = true;
        try {
          await api(`/api/admin/announcements/${encodeURIComponent(item.id)}/${publish ? "publish" : "unpublish"}`, { method: "POST" });
          closeModal();
          toast(publish ? "Announcement published." : "Announcement unpublished.");
          renderNotifications();
        } catch (err) {
          btn.disabled = false;
          toast(err.message, true);
        }
      }
    }, publish ? "Confirm publish" : "Confirm unpublish");

    openModal({
      title: publish ? "Publish announcement" : "Unpublish announcement",
      bodyNodes: [
        el("p", { style: { marginTop: "0", fontSize: "13.5px", color: "var(--st-text-secondary)" },
          text: publish
            ? `Publish "${item.title}" to audience: ${item.audience}? Eligible active students will receive it in their notification center.`
            : `Unpublish "${item.title}"? Students will no longer see it in their notification feed, while database history stays preserved.` })
      ],
      footNodes: [el("button", { class: "ad-btn", type: "button", onClick: closeModal }, "Cancel"), btn]
    });
  }

  /* ---------------------------------------------------------------------- */
  /* 7. AUDIT LOGS (Read-only, append-only)                                  */
  /* ---------------------------------------------------------------------- */
  async function renderAuditLogs() {
    const params = new URLSearchParams({
      page: String(state.audit.page),
      pageSize: "30",
      action: state.audit.action,
      targetType: state.audit.targetType
    });
    if (state.audit.q) params.set("q", state.audit.q);
    const data = await api("/api/admin/audit-logs?" + params.toString());

    const searchIn = el("input", { class: "ad-input ad-search-input", type: "search", placeholder: "Search summary, actor email, or target ID…", value: state.audit.q });
    const actionSel = el("select", {
      class: "ad-select",
      "aria-label": "Filter by action",
      onChange: e => { state.audit.action = e.target.value; state.audit.page = 1; renderAuditLogs(); }
    }, [el("option", { value: "ALL", selected: state.audit.action === "ALL", text: "All actions" }),
        ...(data.availableActions || []).map(a => el("option", { value: a, selected: state.audit.action === a, text: a }))]);
    const targetSel = el("select", {
      class: "ad-select",
      "aria-label": "Filter by target type",
      onChange: e => { state.audit.targetType = e.target.value; state.audit.page = 1; renderAuditLogs(); }
    }, ["ALL", "USER", "RECOVERY_REQUEST", "ANNOUNCEMENT", "SETTING"].map(t => el("option", { value: t, selected: state.audit.targetType === t, text: t === "ALL" ? "All targets" : t })));

    const toolbar = el("form", {
      class: "ad-toolbar",
      onSubmit: e => { e.preventDefault(); state.audit.q = searchIn.value.trim(); state.audit.page = 1; renderAuditLogs(); }
    }, searchIn, el("button", { class: "ad-btn ad-btn-primary", type: "submit" }, "Filter"), actionSel, targetSel);

    const tableBody = !data.logs?.length
      ? emptyState("No audit logs found", "Administrative actions are recorded automatically and cannot be edited or deleted through this console.")
      : el("div", { class: "ad-table-wrap" },
          el("table", { class: "ad-table" + (state.prefs.compactTables ? " is-compact" : "") },
            el("thead", {}, el("tr", {},
              el("th", { text: "Timestamp" }),
              el("th", { text: "Actor" }),
              el("th", { text: "Action" }),
              el("th", { text: "Target" }),
              el("th", { text: "Summary" }),
              el("th", { style: { textAlign: "right" }, text: "Details" })
            )),
            el("tbody", {}, data.logs.map(log =>
              el("tr", {},
                el("td", { style: { whiteSpace: "nowrap" }, text: fmtDate(log.createdAt) }),
                el("td", {}, el("div", { class: "ad-cell-main" }, el("strong", { text: log.actorEmail }), el("small", { text: log.actorRole }))),
                el("td", {}, badge(log.action, log.action.includes("SUSPEND") || log.action.includes("REJECT") ? "rejected" : "published")),
                el("td", {}, el("div", { class: "ad-cell-main" }, el("strong", { text: log.targetType }), el("small", { class: "ad-mono", text: log.targetId || "—" }))),
                el("td", { text: log.summary }),
                el("td", { style: { textAlign: "right" } },
                  log.metadata
                    ? el("button", { class: "ad-btn ad-btn-sm", type: "button", onClick: () => openModal({
                        title: log.action,
                        bodyNodes: [
                          el("p", { style: { marginTop: "0", fontSize: "13px", color: "var(--st-text-secondary)" }, text: log.summary }),
                          el("pre", { class: "ad-token-box ad-mono", style: { whiteSpace: "pre-wrap", margin: "0" }, text: JSON.stringify(log.metadata, null, 2) })
                        ],
                        footNodes: [el("button", { class: "ad-btn", type: "button", onClick: closeModal }, "Close")]
                      }) }, "Metadata")
                    : el("span", { class: "ad-field-help", text: "—" })
                )
              )
            ))
          )
        );

    clearAndAppend(content,
      el("div", { class: "ad-banner is-success" }, el("span", { text: "Audit records are strictly append-only. No edit or delete endpoints exist for administrators." })),
      toolbar,
      el("section", { class: "ad-panel" },
        el("div", { class: "ad-panel-body is-flush" }, tableBody),
        makePagination(data.pagination, page => { state.audit.page = page; renderAuditLogs(); })
      )
    );
  }

  /* ---------------------------------------------------------------------- */
  /* 8. SETTINGS                                                             */
  /* ---------------------------------------------------------------------- */
  async function renderSettings() {
    const data = await api("/api/admin/settings");
    const p = data.profile;
    const pref = data.preferences || state.prefs;
    state.prefs = { ...state.prefs, ...pref };

    const nameIn = el("input", { class: "ad-input", value: p.name || "", minlength: "2", maxlength: "80", required: true });
    const profileBtn = el("button", { class: "ad-btn ad-btn-primary", type: "submit" }, "Save profile");
    const profileForm = el("form", {
      onSubmit: async e => {
        e.preventDefault();
        profileBtn.disabled = true;
        try {
          const res = await api("/api/admin/settings/profile", { method: "PATCH", body: JSON.stringify({ name: nameIn.value.trim() }) });
          state.adminUser = { ...state.adminUser, ...res.profile };
          localStorage.setItem(USER_KEY, JSON.stringify(state.adminUser));
          updateAdminChrome(state.adminUser);
          toast("Administrator profile updated.");
        } catch (err) {
          toast(err.message, true);
        } finally {
          profileBtn.disabled = false;
        }
      }
    },
      el("div", { class: "ad-field" }, el("label", { text: "Display name" }), nameIn),
      el("div", { class: "ad-field" }, el("label", { text: "Email address (read-only)" }), el("input", { class: "ad-input", value: p.email || "", readonly: true })),
      profileBtn
    );

    const curPwd = el("input", { class: "ad-input", type: "password", autocomplete: "current-password", required: true });
    const newPwd = el("input", { class: "ad-input", type: "password", autocomplete: "new-password", minlength: "10", maxlength: "72", required: true });
    const cfmPwd = el("input", { class: "ad-input", type: "password", autocomplete: "new-password", minlength: "10", maxlength: "72", required: true });
    const pwdBtn = el("button", { class: "ad-btn ad-btn-primary", type: "submit" }, "Update password");
    const pwdForm = el("form", {
      onSubmit: async e => {
        e.preventDefault();
        if (newPwd.value.length < 10) return toast("New password must be at least 10 characters.", true);
        if (newPwd.value !== cfmPwd.value) return toast("New passwords do not match.", true);
        pwdBtn.disabled = true;
        try {
          const res = await api("/api/admin/settings/password", {
            method: "POST",
            body: JSON.stringify({ currentPassword: curPwd.value, newPassword: newPwd.value })
          });
          if (res.token) localStorage.setItem(TOKEN_KEY, res.token);
          pwdForm.reset();
          toast("Password updated. All other sessions have been signed out.");
        } catch (err) {
          toast(err.message, true);
        } finally {
          pwdBtn.disabled = false;
        }
      }
    },
      el("div", { class: "ad-field" }, el("label", { text: "Current password" }), curPwd),
      el("div", { class: "ad-field" }, el("label", { text: "New password (min 10 characters)" }), newPwd),
      el("div", { class: "ad-field" }, el("label", { text: "Confirm new password" }), cfmPwd),
      pwdBtn
    );

    const rangeSel = el("select", { class: "ad-select" }, [7, 14, 30, 90].map(d => el("option", { value: d, selected: Number(pref.defaultRangeDays) === d, text: `${d} days` })));
    const pageSel = el("select", { class: "ad-select" }, [10, 20, 50, 100].map(s => el("option", { value: s, selected: Number(pref.defaultPageSize) === s, text: `${s} rows per page` })));
    const compactChk = el("input", { type: "checkbox", checked: Boolean(pref.compactTables) });
    const prefBtn = el("button", { class: "ad-btn ad-btn-primary", type: "submit" }, "Save preferences");
    const prefForm = el("form", {
      onSubmit: async e => {
        e.preventDefault();
        prefBtn.disabled = true;
        try {
          const res = await api("/api/admin/settings/preferences", {
            method: "PATCH",
            body: JSON.stringify({
              defaultRangeDays: Number(rangeSel.value),
              defaultPageSize: Number(pageSel.value),
              compactTables: compactChk.checked,
            })
          });
          state.prefs = res.preferences;
          state.analyticsDays = res.preferences.defaultRangeDays === 14 ? 30 : res.preferences.defaultRangeDays;
          toast("Dashboard preferences saved.");
        } catch (err) {
          toast(err.message, true);
        } finally {
          prefBtn.disabled = false;
        }
      }
    },
      el("div", { class: "ad-form-grid" },
        el("div", { class: "ad-field" }, el("label", { text: "Default analytics window" }), rangeSel),
        el("div", { class: "ad-field" }, el("label", { text: "Default table page size" }), pageSel)
      ),
      el("label", { class: "ad-checkbox-row" }, compactChk, el("span", { text: "Use compact table density" })),
      prefBtn
    );

    clearAndAppend(content,
      el("div", { class: "ad-grid-equal" },
        el("section", { class: "ad-panel" }, el("div", { class: "ad-panel-head" }, el("h2", { text: "Administrator profile" })), el("div", { class: "ad-panel-body" }, profileForm)),
        el("section", { class: "ad-panel" }, el("div", { class: "ad-panel-head" }, el("h2", { text: "Change password" }), el("p", { text: "Revokes all other active sessions" })), el("div", { class: "ad-panel-body" }, pwdForm))
      ),
      el("div", { class: "ad-grid-equal", style: { marginTop: "16px" } },
        el("section", { class: "ad-panel" }, el("div", { class: "ad-panel-head" }, el("h2", { text: "Dashboard preferences" })), el("div", { class: "ad-panel-body" }, prefForm)),
        el("section", { class: "ad-panel" },
          el("div", { class: "ad-panel-head" }, el("h2", { text: "Session & runtime information" }), el("p", { text: "Non-sensitive status only — secrets are never returned" })),
          el("div", { class: "ad-panel-body" },
            el("div", { class: "ad-detail-kv", style: { marginBottom: "0" } },
              el("div", { class: "ad-kv" }, el("span", { text: "Role" }), el("strong", { text: p.role })),
              el("div", { class: "ad-kv" }, el("span", { text: "Session version" }), el("strong", { text: String(data.session?.sessionVersion ?? "—") })),
              el("div", { class: "ad-kv" }, el("span", { text: "Token expires" }), el("strong", { text: fmtDate(data.session?.tokenExpiresAt) })),
              el("div", { class: "ad-kv" }, el("span", { text: "Last login" }), el("strong", { text: fmtDate(p.lastLoginAt) })),
              el("div", { class: "ad-kv" }, el("span", { text: "Environment" }), el("strong", { text: data.runtime?.environment || "—" })),
              el("div", { class: "ad-kv" }, el("span", { text: "AI provider" }), el("strong", { text: data.runtime?.aiProviderConfigured ? "Configured" : "Not configured" }))
            )
          )
        )
      )
    );
  }

  /* ---------------------------------------------------------------------- */
  /* Bootstrap                                                               */
  /* ---------------------------------------------------------------------- */
  async function boot() {
    if (!getToken()) { clearSessionAndRedirect(); return; }
    try {
      const me = await api("/api/auth/me");
      const user = me.user;
      if (!user) { clearSessionAndRedirect(); return; }
      localStorage.setItem(USER_KEY, JSON.stringify(user));
      if (!ADMIN_ROLES.has(String(user.role || "").toUpperCase())) {
        const dest = user.educationTrack === "HIGHER" ? "university-dashboard.html" : "dashboard.html";
        window.location.replace(dest);
        return;
      }
      state.adminUser = user;
      updateAdminChrome(user);

      // Load saved admin preferences silently before rendering the initial route.
      try {
        const settings = await api("/api/admin/settings");
        if (settings.preferences) {
          state.prefs = { ...state.prefs, ...settings.preferences };
          if (settings.preferences.defaultRangeDays) {
            state.overviewDays = settings.preferences.defaultRangeDays;
            state.analyticsDays = settings.preferences.defaultRangeDays === 14 ? 30 : settings.preferences.defaultRangeDays;
          }
        }
      } catch {}

      const initialHash = (window.location.hash || "#overview").slice(1);
      navigate(ROUTES[initialHash] ? initialHash : "overview", true);
    } catch (error) {
      clearAndAppend(content, errorBanner(error.message || "Unable to verify administrator access.", boot));
    }
  }

  boot();
})();
