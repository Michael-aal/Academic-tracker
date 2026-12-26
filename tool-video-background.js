/* Lazy, accessible video atmospheres for Study Tracer tool pages.
   Decorative only: no audio, controls, or interaction with learning workflows. */
(() => {
  "use strict";
  const clips = {
    "ai-learning": { selector: ".ai-hub-hero", id: "15864645", poster: "assets/hero-study-tracer.jpg" },
    "ai-quiz-setup": { selector: ".ai-tool-page-hero", id: "6550419", poster: "assets/focused-study.jpg" },
    "ai-tutor": { selector: ".tutor-heading", id: "9489684", poster: "assets/hero-study-tracer.jpg" },
    "educational-videos": { selector: ".ev-hero", id: "8199397", poster: "assets/focused-study.jpg" },
    "english-studio": { selector: ".english-hero", id: "6929073", poster: "assets/tracking-progress.jpg" },
    "exam-simulator": { selector: ".hero", id: "7778499", poster: "assets/focused-study.jpg" },
    "level-up": { selector: ".level-hero", id: "9569684", poster: "assets/tracking-progress.jpg" },
    "memory-mastery": { selector: ".mm-hero", id: "8499702", poster: "assets/focused-study.jpg" },
    "notes-summary": { selector: ".study-tool-intro", id: "9489689", poster: "assets/hero-study-tracer.jpg" },
    "notes": { selector: ".notes-hero", id: "6929085", poster: "assets/focused-study.jpg" },
    "quiz": { selector: ".quiz-page-heading", id: "9570403", poster: "assets/tracking-progress.jpg" },
    "study-plan": { selector: ".study-tool-intro", id: "6549659", poster: "assets/hero-study-tracer.jpg" }
  };

  const pageKey = document.body && document.body.dataset.toolVideo;
  const clip = clips[pageKey];
  if (!clip) return;

  const hero = document.querySelector(clip.selector);
  if (!hero) return;

  const poster = new URL(clip.poster, document.baseURI).href;
  hero.classList.add("tool-video-hero");
  hero.style.backgroundImage = `linear-gradient(90deg,rgba(11,8,18,.76),rgba(11,8,18,.36)),url("${poster}")`;

  const media = document.createElement("div");
  media.className = "tool-video-media";
  media.setAttribute("aria-hidden", "true");

  const video = document.createElement("video");
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.autoplay = true;
  video.playsInline = true;
  video.preload = "none";
  video.tabIndex = -1;
  video.poster = poster;
  video.setAttribute("disablepictureinpicture", "");
  video.setAttribute("controlslist", "nodownload noplaybackrate");
  video.src = `https://www.pexels.com/download/video/${clip.id}/`;

  const scrim = document.createElement("div");
  scrim.className = "tool-video-scrim";
  media.append(video, scrim);
  hero.prepend(media);

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const saveData = Boolean(navigator.connection && navigator.connection.saveData);
  if (reduceMotion || saveData) return;

  const startVideo = () => {
    if (video.dataset.started) return;
    video.dataset.started = "true";
    video.addEventListener("playing", () => hero.classList.add("tool-video-playing"), { once: true });
    video.addEventListener("error", () => hero.classList.add("tool-video-fallback"), { once: true });
    video.load();
    const playAttempt = video.play();
    if (playAttempt && typeof playAttempt.catch === "function") {
      playAttempt.catch(() => hero.classList.add("tool-video-fallback"));
    }
  };

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        startVideo();
        observer.disconnect();
      }
    }, { rootMargin: "160px 0px", threshold: 0.01 });
    observer.observe(hero);
  } else {
    startVideo();
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) video.pause();
    else if (video.dataset.started) video.play().catch(() => {});
  });
})();
