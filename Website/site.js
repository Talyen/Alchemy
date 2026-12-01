const { document } = globalThis;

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

const playButton = document.querySelector("[data-play]");
if (playButton) {
  const video = playButton.parentElement.querySelector("video");
  playButton.hidden = false;
  playButton.addEventListener("click", () => {
    video
      .play()
      .then(() => video.focus())
      .catch(() => video.focus());
  });
  video.addEventListener("play", () => {
    playButton.hidden = true;
  });
  video.addEventListener("ended", () => {
    playButton.hidden = false;
  });
}

const viewer = document.querySelector("#viewer");
const shots = Array.from(document.querySelectorAll(".open-shot"));
const fullImage = document.querySelector("#view-image");
let current = 0;
function showShot(index) {
  current = (index + shots.length) % shots.length;
  const shot = shots[current];
  const caption = shot.querySelector("img").alt;
  fullImage.src = shot.dataset.preview;
  fullImage.alt = caption;
  document.querySelector("#view-caption").textContent = caption;
  document.querySelector("#position").textContent = current + 1 + " / " + shots.length;
  document.querySelector("#original").href = shot.href;
}
shots.forEach((shot, index) => {
  shot.addEventListener("click", (event) => {
    if (typeof viewer.showModal !== "function" || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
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
document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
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
});
