/* Purpose-led video backgrounds for Study Tracer tools.
   Each clip demonstrates the activity the tool is designed to support. */
(() => {
  "use strict";
  const clips = {
    "ai-learning": {
      selector: ".ai-hub-hero", id: "8342754",
      purpose: "Explore focused learning tools and study with guidance",
      poster: "assets/hero-study-tracer.jpg"
    },
    "ai-quiz-setup": {
      selector: ".ai-tool-page-hero", id: "6672301",
      purpose: "Create practice questions and test what you understand",
      poster: "assets/focused-study.jpg"
    },
    "ai-tutor": {
      selector: ".tutor-heading", id: "6985427",
      purpose: "Get a lesson explained with clear teaching and examples",
      poster: "assets/hero-study-tracer.jpg"
    },
    "educational-videos": {
      selector: ".ev-hero", id: "7189797",
      purpose: "Watch a lesson and learn directly from educational videos",
      poster: "assets/focused-study.jpg"
    },
    "english-studio": {
      selector: ".english-hero", id: "6929053",
      purpose: "Practise English, grammar and communication skills",
      poster: "assets/tracking-progress.jpg"
    },
    "exam-simulator": {
      selector: ".hero", id: "6672302",
      purpose: "Practise answering questions in an exam-style session",
      poster: "assets/focused-study.jpg"
    },
    "level-up": {
      selector: ".level-hero", id: "8199326",
      purpose: "Track your learning milestones and celebrate progress",
      poster: "assets/tracking-progress.jpg"
    },
    "memory-mastery": {
      selector: ".mm-hero", id: "8655758",
      purpose: "Use flashcards to recall and review what you have learned",
      poster: "assets/focused-study.jpg"
    },
    "notes-summary": {
      selector: ".study-tool-intro", id: "9198204",
      purpose: "Turn long study material into shorter, clearer summaries",
      poster: "assets/hero-study-tracer.jpg"
    },
    "notes": {
      selector: ".notes-hero", id: "3957959",
      purpose: "Write, organise and keep your personal study notes",
      poster: "assets/focused-study.jpg"
    },
    "quiz": {
      selector: ".quiz-page-heading", id: "7014807",
      purpose: "Answer practice questions and check your understanding",
      poster: "assets/tracking-progress.jpg"
    },
    "study-plan": {
      selector: ".study-tool-intro", id: "7844929",
      purpose: "Arrange your subjects and study sessions on a schedule",
      poster: "assets/hero-study-tracer.jpg"
    }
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

  const context = document.createElement("p");
  context.className = "tool-video-purpose";
  context.textContent = `IN ACTION · ${clip.purpose}`;
  context.setAttribute("aria-label", clip.purpose);
  hero.insertBefore(context, hero.children[1] || null);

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
