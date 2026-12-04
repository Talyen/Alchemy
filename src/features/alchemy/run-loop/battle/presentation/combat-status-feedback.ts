import type { CombatTextEvent } from "@/lib/battle";
import type { CombatTextLane, StatusChip } from "../../../shared/types";

/** Both sides use authored status IDs, independent of translated labels or icons. */
function combatStatusKey(target: CombatTextEvent["target"], status: StatusChip["id"] | CombatTextEvent["stat"]) {
  return `${target}:${status}`;
}

export function secondaryStatusFeedbackKey(event: CombatTextEvent, lane: CombatTextLane): string | undefined {
  if (event.feedback === "primary" || lane === "impact" || lane === "announcement") return;
  // Applied control uses a distinct chip ID from damage buildup. Untagged
  // turn/retaliation notices also duplicate an active chip; explicit primary
  // outcomes were retained above, and a missing chip keeps the ordinary fallback.
  if (event.kind === "notice" && event.signal === undefined) {
    if (event.stat === "stun") return combatStatusKey(event.target, "stunned");
    if (event.stat === "freeze") return combatStatusKey(event.target, "frozen");
  }
  // Losses, failed gains, Cleanse and Purge are not a second display of present state.
  if (event.kind === "status" && event.amount > 0) return combatStatusKey(event.target, event.stat);
  if (event.kind === "multiply" && event.amount > 1) return combatStatusKey(event.target, event.stat);
  if (event.kind === "notice" && event.signal === "prepared") return combatStatusKey(event.target, event.stat);
  return;
}

const within = (start: number, end: number, lower: number, upper: number) => start >= lower - 0.5 && end <= upper + 0.5;
const clips = (overflow: string) => /^(hidden|clip|scroll|auto)$/.test(overflow);

function isHidden(node: HTMLElement, style: CSSStyleDeclaration) {
  return (
    Boolean(node.hidden) ||
    node.getAttribute("aria-hidden") === "true" ||
    style.display === "none" ||
    style.visibility === "hidden" ||
    style.visibility === "collapse" ||
    style.contentVisibility === "hidden" ||
    style.opacity === "0"
  );
}

interface AncestorVisibility {
  hidden: boolean;
  clipX: boolean;
  clipY: boolean;
  bounds: DOMRect | null;
}

function fullyVisible(element: HTMLElement, ancestors: Map<HTMLElement, AncestorVisibility>): boolean {
  const view = element.ownerDocument.defaultView;
  if (!view) return false;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  if (!within(rect.left, rect.right, 0, view.innerWidth) || !within(rect.top, rect.bottom, 0, view.innerHeight))
    return false;
  if (isHidden(element, view.getComputedStyle(element))) return false;
  for (let node = element.parentElement; node; node = node.parentElement) {
    let measured = ancestors.get(node);
    if (!measured) {
      const style = view.getComputedStyle(node);
      const hidden = isHidden(node, style);
      const clipX = clips(style.overflowX) || clips(style.overflow);
      const clipY = clips(style.overflowY) || clips(style.overflow);
      measured = { hidden, clipX, clipY, bounds: !hidden && (clipX || clipY) ? node.getBoundingClientRect() : null };
      ancestors.set(node, measured);
    }
    if (measured.hidden) return false;
    const clip = measured.bounds;
    if (clip && measured.clipX && !within(rect.left, rect.right, clip.left, clip.right)) return false;
    if (clip && measured.clipY && !within(rect.top, rect.bottom, clip.top, clip.bottom)) return false;
  }
  return true;
}

/** Measure only chips with an active fallback. Scroll, transforms, and clipping can change every frame. */
export function updateStatusFeedbackVisibility(
  scene: HTMLElement | null,
  player: HTMLElement | null,
  enemy: HTMLElement | null,
) {
  const selector = "[data-secondary-status-feedback]";
  const playerEntries = player?.querySelectorAll<HTMLElement>(selector);
  const enemyEntries = enemy?.querySelectorAll<HTMLElement>(selector);
  if (!playerEntries?.length && !enemyEntries?.length) return;
  const entries = [...(playerEntries ?? []), ...(enemyEntries ?? [])];
  const remaining = new Set(entries.map((entry) => entry.dataset.secondaryStatusFeedback!));
  const ancestors = new Map<HTMLElement, AncestorVisibility>();
  if (scene?.isConnected) {
    for (const row of scene.querySelectorAll<HTMLElement>("[data-combat-status-target]")) {
      const target = row.dataset.combatStatusTarget;
      if (target !== "player" && target !== "enemy") continue;
      for (const chip of row.querySelectorAll<HTMLElement>("[data-combat-status-id]")) {
        const id = chip.dataset.combatStatusId as StatusChip["id"] | undefined;
        if (!id) continue;
        const key = combatStatusKey(target, id);
        if (remaining.has(key) && fullyVisible(chip, ancestors)) remaining.delete(key);
      }
      if (!remaining.size) break;
    }
  }
  for (const entry of entries) {
    const hidden = !remaining.has(entry.dataset.secondaryStatusFeedback!);
    const visibility = hidden ? "hidden" : "";
    if (entry.style.visibility !== visibility) entry.style.visibility = visibility;
    if (hidden && entry.getAttribute("aria-hidden") !== "true") entry.setAttribute("aria-hidden", "true");
    else if (!hidden && entry.hasAttribute("aria-hidden")) entry.removeAttribute("aria-hidden");
  }
}
