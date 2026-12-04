import { resolveGameDelay } from "@/lib/animation/game-timer";

export interface HandSlotReflow {
  artwork: HTMLElement;
  deltaX: number;
}

export function playHandSlotReflows(reflows: readonly HandSlotReflow[], durationMs: number): void {
  if (reflows.length === 0) return;
  // Read every interrupted pose before changing any sibling. A hand change
  // otherwise alternates layout reads and style writes once per card.
  const poses = reflows.map(({ artwork, deltaX }) => {
    const slot = artwork.parentElement;
    if (!slot) return { artwork, offsetX: deltaX };
    const slotWidth = slot.offsetWidth;
    const slotRect = slot.getBoundingClientRect();
    const scale = slotWidth > 0 ? slotRect.width / slotWidth : 1;
    // Layout centers exclude the artwork's unfinished reflow. Carry that visible
    // displacement forward when another play or draw changes the hand mid-motion.
    const slotCenter = slotRect.left + slotRect.width / 2;
    const remainingX = (getElementCenterX(artwork) - slotCenter) / scale;
    const offsetX = deltaX / scale + remainingX;
    return { artwork, offsetX };
  });
  const moving = poses.filter(({ offsetX }) => Math.abs(offsetX) >= 0.5);
  for (const { artwork, offsetX } of poses) {
    if (Math.abs(offsetX) < 0.5) {
      // Opposing layout changes can cancel while the previous transition is still
      // displaced. Stop it at rest rather than letting that old offset jump back.
      artwork.style.transition = "none";
      artwork.style.transform = "";
      continue;
    }

    artwork.style.transition = "none";
    artwork.style.transform = `translate3d(${offsetX}px, 0, 0)`;
  }
  // One flush commits all inverted poses, including consecutive commits before
  // the next animation frame. Starting transitions earlier would skip that pose.
  moving[0]?.artwork.getBoundingClientRect();
  const transition = moving.length ? `transform ${resolveGameDelay(durationMs)}ms var(--ease-out-expo)` : "";
  for (const { artwork } of moving) {
    artwork.style.transition = transition;
    artwork.style.transform = "";
  }
}

export function getElementCenterX(element: HTMLElement): number {
  const rect = element.getBoundingClientRect();
  return rect.left + rect.width / 2;
}
