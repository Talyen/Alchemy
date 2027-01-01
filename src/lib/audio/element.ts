/**
 * Release an `HTMLAudioElement` source so a discarded element (stopped SFX,
 * stalled preload) cannot keep a fetch attached. Callers clear their own
 * event handlers first; handler sets differ per module.
 */
export function releaseAudioElement(el: Pick<HTMLAudioElement, "pause" | "removeAttribute" | "load">): void {
  try {
    el.pause();
  } catch {}
  try {
    el.removeAttribute("src");
  } catch {}
  try {
    el.load();
  } catch {}
}

const FADE_STEP_MS = 25;

/** Takes a playing element to silence, then releases it, so it never stops mid-sound. Returns a way to end it now. */
export function fadeOutAudioElement(
  el: Pick<HTMLAudioElement, "volume" | "pause" | "removeAttribute" | "load">,
  durationMs: number,
  schedule: (callback: () => void, delayMs: number) => unknown = setTimeout,
  onReleased?: () => void,
): () => void {
  const from = el.volume;
  const steps = Math.ceil(durationMs / FADE_STEP_MS);
  let step = 0;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    releaseAudioElement(el);
    onReleased?.();
  };
  const next = () => {
    if (released) return;
    if (++step >= steps) {
      release();
      return;
    }
    el.volume = from * (1 - step / steps) ** 2;
    schedule(next, FADE_STEP_MS);
  };
  schedule(next, FADE_STEP_MS);
  return release;
}
