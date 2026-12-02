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
  const placeAbove = spaceAbove >= height || (spaceBelow < height && spaceAbove > spaceBelow);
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
  const warmPriority = () => {
    for (const video of priorityVideos) promotePreload(video, "auto");
  };
  if (document.readyState === "complete") {
    globalThis.setTimeout(warmPriority, 150);
  } else {
    globalThis.addEventListener("load", () => globalThis.setTimeout(warmPriority, 150), { once: true });
  }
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
    dialog.addEventListener("click", (event) => {
      const rect = dialog.getBoundingClientRect();
      if (
        event.target === dialog &&
        (event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom)
      )
        dialog.close();
    });
  }
});
