const { document, ResizeObserver } = globalThis;

for (const menu of document.querySelectorAll(".mast details")) {
  document.addEventListener("click", (event) => {
    if (menu.open && (!menu.contains(event.target) || event.target.closest("a"))) menu.open = false;
  });
  menu.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.open) {
      menu.open = false;
      menu.querySelector("summary").focus();
    }
  });
}

const mast = document.querySelector(".mast-inner");
const brandLink = mast.querySelector(".brand");
const mainNav = mast.querySelector(".main-nav");
const compactNav = mast.querySelector(".compact-nav");
const languageMenu = mast.querySelector(".language");

function updateNavigationLayout() {
  const gap = Number.parseFloat(globalThis.getComputedStyle(mast).columnGap);
  const width =
    brandLink.getBoundingClientRect().width +
    mainNav.getBoundingClientRect().width +
    languageMenu.getBoundingClientRect().width +
    2 * gap;
  const layout = width > mast.getBoundingClientRect().width ? "compact" : "inline";
  if (mast.dataset.navLayout === layout) return;

  const focused = document.activeElement;
  mast.dataset.navLayout = layout;
  if (layout === "compact" && mainNav.contains(focused)) {
    compactNav.querySelector("summary").focus({ preventScroll: true });
  }
  if (layout === "inline") {
    if (compactNav.contains(focused)) {
      const links = [...mainNav.querySelectorAll("a")];
      const equivalent = links.find((link) => link.href === focused.href) ?? links[0];
      equivalent.focus({ preventScroll: true });
    }
    compactNav.open = false;
  }
}

mast.dataset.navLayout = "inline";
updateNavigationLayout();
const navResizeObserver = new ResizeObserver(updateNavigationLayout);
for (const element of [mast, brandLink, mainNav, languageMenu]) navResizeObserver.observe(element);

const sectionLinks = [...document.querySelectorAll('.mast nav a[href^="#"]')];
const navTargets = new Map();
for (const link of sectionLinks) {
  const id = link.getAttribute("href").slice(1);
  const section = id && document.getElementById(id);
  if (!section) continue;
  const list = navTargets.get(section) ?? [];
  list.push(link);
  navTargets.set(section, list);
}
if (navTargets.size && "IntersectionObserver" in globalThis) {
  const visibleSections = new Map();
  let activeSection;
  const syncActiveNav = () => {
    let next;
    let bestTop = Number.POSITIVE_INFINITY;
    for (const [section, top] of visibleSections) {
      if (top < bestTop) {
        bestTop = top;
        next = section;
      }
    }
    if (next === activeSection) return;
    activeSection = next;
    for (const [section, links] of navTargets) {
      for (const link of links) {
        if (section === activeSection) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      }
    }
  };
  const sectionObserver = new globalThis.IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visibleSections.set(entry.target, entry.boundingClientRect.top);
        else visibleSections.delete(entry.target);
      }
      syncActiveNav();
    },
    { rootMargin: "-18% 0px -62% 0px" },
  );
  for (const section of navTargets.keys()) sectionObserver.observe(section);
}

const exampleCards = document.querySelectorAll(".card-example");
let activeCardTooltip;

function hideCardTooltip() {
  if (!activeCardTooltip) return;
  activeCardTooltip.tooltip.hidden = true;
  activeCardTooltip = undefined;
}

function positionCardTooltip() {
  if (!activeCardTooltip) return;
  const { card, tooltip } = activeCardTooltip;
  const anchor = card.getBoundingClientRect();
  const { width, height } = tooltip.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  const inset = 12;
  if (anchor.bottom <= 0 || anchor.top >= clientHeight) {
    hideCardTooltip();
    return;
  }

  const spaceAbove = anchor.top - inset;
  const spaceBelow = clientHeight - anchor.bottom - inset;
  const cardsGrid = card.closest(".card-examples");
  const intro = cardsGrid?.previousElementSibling;
  const introBottom = intro ? intro.getBoundingClientRect().bottom + 8 : 0;
  const overlapsIntro = anchor.top - height < introBottom;
  const placeAbove = !overlapsIntro && (spaceAbove >= height || (spaceBelow < height && spaceAbove > spaceBelow));
  const preferredTop = placeAbove ? anchor.top - height : anchor.bottom;
  const centeredLeft = anchor.left + (anchor.width - width) / 2;
  tooltip.dataset.placement = placeAbove ? "above" : "below";
  tooltip.style.left = `${Math.max(inset, Math.min(centeredLeft, clientWidth - width - inset))}px`;
  tooltip.style.top = `${Math.max(inset, Math.min(preferredTop, clientHeight - height - inset))}px`;
}

for (const card of exampleCards) {
  const trigger = card.querySelector(".card-example-trigger");
  const tooltip = card.querySelector(".card-tooltip");
  const show = () => {
    if (activeCardTooltip?.card === card) return;
    hideCardTooltip();
    activeCardTooltip = { card, tooltip };
    tooltip.hidden = false;
    positionCardTooltip();
  };
  const hide = () => {
    if (activeCardTooltip?.card === card) hideCardTooltip();
  };

  trigger.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "touch") show();
  });
  trigger.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch") hide();
  });
  trigger.addEventListener("focus", () => {
    if (trigger.matches(":focus-visible")) show();
  });
  trigger.addEventListener("blur", hide);
  trigger.addEventListener("click", (event) => {
    if (activeCardTooltip?.card === card && event.pointerType !== "mouse") hide();
    else show();
  });
}

if (exampleCards.length) {
  document.addEventListener("pointerdown", (event) => {
    if (activeCardTooltip && !activeCardTooltip.card.contains(event.target)) hideCardTooltip();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hideCardTooltip();
  });
  globalThis.addEventListener("scroll", positionCardTooltip, { passive: true });
  globalThis.addEventListener("resize", positionCardTooltip);
}

const players = document.querySelectorAll("main :is(video, audio)");
for (const player of players) {
  const trackCard = player.closest(".track");
  player.addEventListener("play", () => {
    for (const other of players) {
      if (other !== player) other.pause();
    }
    trackCard?.classList.add("is-playing");
  });
  if (trackCard) {
    for (const eventName of ["pause", "ended"]) {
      player.addEventListener(eventName, () => trackCard.classList.remove("is-playing"));
    }
  }
}

for (const frame of document.querySelectorAll(".video-frame")) {
  const video = frame.querySelector("video");
  const playButton = frame.querySelector(".video-play");
  if (!video || !playButton) continue;
  const showOverlay = () => {
    video.controls = false;
    playButton.hidden = false;
    frame.classList.add("has-overlay");
  };
  const startPlayback = () => {
    video.controls = true;
    playButton.hidden = true;
    frame.classList.remove("has-overlay");
    video.play().catch(() => {});
  };
  showOverlay();
  playButton.addEventListener("click", startPlayback);
  video.addEventListener("play", () => {
    video.controls = true;
    playButton.hidden = true;
    frame.classList.remove("has-overlay");
  });
  video.addEventListener("ended", () => {
    video.currentTime = 0;
    showOverlay();
  });
}

for (const switcher of document.querySelectorAll(".trailer-switcher")) {
  const heroMedia = switcher.closest(".hero-media");
  const frame = heroMedia?.querySelector(".video-frame");
  const video = frame?.querySelector("video");
  const playButton = frame?.querySelector(".video-play");
  const tabs = [...switcher.querySelectorAll(".trailer-tab")];
  if (!video || !tabs.length) continue;

  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      if (tab.getAttribute("aria-pressed") === "true") return;
      for (const other of tabs) other.setAttribute("aria-pressed", String(other === tab));
      video.pause();
      const source = video.querySelector("source");
      const track = video.querySelector("track");
      const fallbackLink = video.querySelector("a");
      video.poster = tab.dataset.poster;
      video.setAttribute("aria-label", `Alchemy: ${tab.dataset.title}`);
      if (source) source.src = tab.dataset.src;
      if (track) track.src = tab.dataset.captions;
      if (fallbackLink) fallbackLink.href = tab.dataset.src;
      video.load();
      if (playButton) {
        const playPrefix = playButton.getAttribute("aria-label")?.split(":")[0] ?? "Play";
        playButton.setAttribute("aria-label", `${playPrefix}: ${tab.dataset.title}`);
        video.controls = false;
        playButton.hidden = false;
        frame.classList.add("has-overlay");
      }
    });
  }
}

function formatClock(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

for (const ui of document.querySelectorAll(".audio-ui")) {
  const audio = ui.querySelector("audio");
  const bar = ui.querySelector(".audio-bar");
  const toggle = ui.querySelector(".audio-toggle");
  const seek = ui.querySelector(".audio-seek");
  const currentLabel = ui.querySelector(".audio-current");
  const totalLabel = ui.querySelector(".audio-total");
  const iconPlay = ui.querySelector(".icon-play");
  const iconPause = ui.querySelector(".icon-pause");
  if (!audio || !bar || !toggle || !seek) continue;

  audio.controls = false;
  audio.hidden = true;
  bar.hidden = false;

  const fallbackDuration = Number.parseFloat(ui.dataset.duration || "0") || 0;
  const playWord = ui.dataset.playLabel || "Play";
  const pauseWord = ui.dataset.pauseLabel || "Pause";
  const trackName = ui.dataset.trackName || "";

  const getDuration = () => (Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : fallbackDuration);

  const syncPlayState = () => {
    const playing = !audio.paused && !audio.ended;
    iconPlay.hidden = playing;
    iconPause.hidden = !playing;
    toggle.setAttribute("aria-label", `${playing ? pauseWord : playWord}: ${trackName}`);
  };

  const syncTime = () => {
    const duration = getDuration();
    const current = audio.currentTime || 0;
    const ratio = duration > 0 ? Math.min(1, Math.max(0, current / duration)) : 0;
    seek.value = String(Math.round(ratio * 1000));
    seek.style.setProperty("--progress", `${(ratio * 100).toFixed(2)}%`);
    currentLabel.textContent = formatClock(current);
    if (duration > 0) totalLabel.textContent = formatClock(duration);
  };

  toggle.addEventListener("click", () => {
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  });

  seek.addEventListener("input", () => {
    const duration = getDuration();
    if (duration <= 0) return;
    const ratio = Number(seek.value) / 1000;
    seek.style.setProperty("--progress", `${(ratio * 100).toFixed(2)}%`);
    currentLabel.textContent = formatClock(ratio * duration);
    if (audio.readyState === 0) audio.load();
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = ratio * audio.duration;
    } else {
      const targetTime = ratio * duration;
      audio.addEventListener(
        "loadedmetadata",
        () => {
          audio.currentTime = Math.min(targetTime, audio.duration || targetTime);
        },
        { once: true },
      );
    }
  });

  for (const eventName of ["play", "pause", "ended"]) audio.addEventListener(eventName, syncPlayState);
  for (const eventName of ["timeupdate", "loadedmetadata", "ended"]) audio.addEventListener(eventName, syncTime);
  syncPlayState();
  syncTime();
}

const copyTimers = new WeakMap();
let lastCopyAnnouncement = "";

function reportCopy(button, ok) {
  const tip = button.nextElementSibling;
  if (!tip) return;
  globalThis.clearTimeout(copyTimers.get(button));
  button.removeAttribute("data-copied");
  button.removeAttribute("data-failed");
  let message = ok ? button.dataset.copiedLabel || "Copied" : button.dataset.failedLabel || "Copy failed";
  if (message === lastCopyAnnouncement) message += "\u00A0";
  lastCopyAnnouncement = message;
  tip.textContent = "";
  void button.offsetWidth;
  button.setAttribute(ok ? "data-copied" : "data-failed", "");
  globalThis.requestAnimationFrame(() => {
    tip.textContent = message;
  });
  copyTimers.set(
    button,
    globalThis.setTimeout(() => {
      button.removeAttribute("data-copied");
      button.removeAttribute("data-failed");
      tip.textContent = "";
    }, 2000),
  );
}

async function copyFromTarget(button, target) {
  const text = target.matches("input, textarea") ? target.value : target.innerText.trim();
  if (!text) return;
  try {
    await globalThis.navigator.clipboard.writeText(text);
    reportCopy(button, true);
  } catch {
    reportCopy(button, false);
  }
}

document.addEventListener(
  "command",
  (event) => {
    if (event.command === "--copy" && event.source && event.target) {
      copyFromTarget(event.source, event.target);
    }
  },
  true,
);

if (!("CommandEvent" in globalThis)) {
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented) return;
    const button = event.target.closest('button[command="--copy"]');
    if (!button) return;
    const target = document.getElementById(button.getAttribute("commandfor"));
    if (target) copyFromTarget(button, target);
  });
}

const connection = globalThis.navigator?.connection;
const constrainedNetwork = Boolean(
  connection?.saveData || connection?.effectiveType === "slow-2g" || connection?.effectiveType === "2g",
);
const preloadRank = { none: 0, metadata: 1, auto: 2 };

function promotePreload(media, target) {
  const currentLevel = preloadRank[media.preload] ?? 0;
  const targetLevel = preloadRank[target] ?? 0;
  if (targetLevel <= currentLevel || !media.paused || media.currentTime > 0) return;
  media.preload = target;
  if (media.readyState < (target === "auto" ? 3 : 1)) {
    media.load();
  }
}

const priorityVideos = document.querySelectorAll('video[data-preload="priority"]');
if (priorityVideos.length && !constrainedNetwork) {
  for (const video of priorityVideos) {
    for (const eventName of ["pointerenter", "focus"]) {
      video.addEventListener(eventName, () => promotePreload(video, "auto"), { once: true });
    }
  }
}

const lazyVideos = document.querySelectorAll('video[data-preload="lazy"]');
if (lazyVideos.length) {
  if ("IntersectionObserver" in globalThis) {
    const videoObserver = new globalThis.IntersectionObserver(
      (entries, observer) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          promotePreload(entry.target, "metadata");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "350px 0px" },
    );
    for (const video of lazyVideos) videoObserver.observe(video);
  }
  if (!constrainedNetwork) {
    for (const video of lazyVideos) {
      for (const eventName of ["pointerenter", "focus"]) {
        video.addEventListener(eventName, () => promotePreload(video, "auto"), { once: true });
      }
    }
  }
}

for (const track of document.querySelectorAll(".track")) {
  const audio = track.querySelector("audio");
  if (!audio) continue;
  const warmAudio = () => promotePreload(audio, "metadata");
  track.addEventListener("pointerenter", warmAudio, { once: true });
  track.addEventListener("focusin", warmAudio, { once: true });
}

const viewer = document.querySelector("#viewer");
const shots = Array.from(document.querySelectorAll(".open-shot"));
const fullImage = document.querySelector("#view-image");
const viewCaption = document.querySelector("#view-caption");
let current = 0;
let opener;
function showShot(index) {
  current = (index + shots.length) % shots.length;
  const shot = shots[current];
  const caption = shot.closest("figure").querySelector("figcaption");
  fullImage.src = shot.dataset.preview;
  fullImage.alt = caption.textContent;
  viewCaption.replaceChildren(...Array.from(caption.childNodes, (node) => node.cloneNode(true)));
  document.querySelector("#position").textContent = current + 1 + " / " + shots.length;
  document.querySelector("#original").href = shot.href;
}
shots.forEach((shot, index) => {
  shot.addEventListener("click", (event) => {
    if (typeof viewer.showModal !== "function" || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    opener = shot;
    showShot(index);
    viewer.showModal();
  });
});
viewer.querySelectorAll("[data-step]").forEach((button) => {
  button.addEventListener("click", () => showShot(current + Number(button.dataset.step)));
});
viewer.addEventListener("keydown", (event) => {
  if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
    event.preventDefault();
    showShot(current + (event.key === "ArrowRight" ? 1 : -1));
  }
});
viewer.addEventListener("close", () => opener?.focus({ preventScroll: true }));
document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
  if (!("closedBy" in globalThis.HTMLDialogElement.prototype)) {
    const outside = (event) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };
    let pressedOutside = false;
    dialog.addEventListener("pointerdown", (event) => {
      pressedOutside = outside(event);
    });
    dialog.addEventListener("pointerup", (event) => {
      if (pressedOutside && outside(event)) dialog.close();
      pressedOutside = false;
    });
  }
});
