/* Study Tracer — dark-mode-only theme & PWA bootstrap. */
(() => {
  "use strict";
  const root = document.documentElement;
  root.dataset.theme = "dark";
  root.style.colorScheme = "dark";

  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) {
    themeColor.setAttribute("content", "#0b0812");
  } else {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = "#0b0812";
    document.head.appendChild(meta);
  }

  // Ensure the centralized Study Tracer dark design layers load on every page.
  const ensureStylesheet = (href, attr, value = "true") => {
    if (!document.querySelector(`link[${attr}]`) && !document.querySelector(`link[href="${href}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      link.setAttribute(attr, value);
      document.head.appendChild(link);
    }
  };
  ensureStylesheet("dark-mode-guard.css", "data-dark-mode-guard");
  ensureStylesheet("vibrant-refresh.css", "data-vibrant-refresh");
  ensureStylesheet("theme-page-overrides.css", "data-page-theme-overrides");
  ensureStylesheet("study-track-dark-overhaul.css", "data-study-track-dark-overhaul");
  ensureStylesheet("futuristic-theme.css", "data-futuristic-theme");

  // Remove any stale theme toggle buttons from cached markup.
  const removeStaleToggles = () => {
    document.querySelectorAll("#at-theme-toggle, .at-theme-toggle").forEach(el => el.remove());
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", removeStaleToggles, { once: true });
  } else {
    removeStaleToggles();
  }

  // Keep persisted preference aligned with dark-only mode without throwing if storage is blocked.
  try { localStorage.setItem("academic-tracker-theme", "dark"); } catch (_) {}

  // Capture the browser install event early, before the install UI script loads.
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    window.__AT_DEFERRED_INSTALL_PROMPT = event;
  });

  // Ensure web manifest and PWA install prompt are available on every page.
  if (!document.querySelector('link[rel="manifest"]')) {
    const manifestLink = document.createElement("link");
    manifestLink.rel = "manifest";
    manifestLink.href = "./manifest.webmanifest";
    document.head.appendChild(manifestLink);
  }
  if (!document.querySelector('link[rel="icon"]')) {
    const iconLink = document.createElement("link");
    iconLink.rel = "icon";
    iconLink.type = "image/svg+xml";
    iconLink.href = "./assets/icon.svg";
    document.head.appendChild(iconLink);
  }
  if (!document.querySelector('link[data-pwa-install-styles]')) {
    const installStyles = document.createElement("link");
    installStyles.rel = "stylesheet";
    installStyles.href = "./pwa-install.css";
    installStyles.dataset.pwaInstallStyles = "true";
    document.head.appendChild(installStyles);
  }
  if (!document.querySelector('script[data-pwa-install]')) {
    const installScript = document.createElement("script");
    installScript.src = "./pwa-install.js";
    installScript.dataset.pwaInstall = "true";
    document.head.appendChild(installScript);
  }
})();
