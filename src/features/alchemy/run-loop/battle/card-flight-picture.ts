/**
 * A new image element paints nothing until its artwork decodes, so a flying card would
 * start as an empty black frame. The hand card it leaves has already painted that art:
 * keep it for the handoff. DOM elements stay out of the frozen presentation store.
 */
let lastPlayed: { art: string; image: HTMLImageElement } | undefined;

export function keepFlightPicture(art: string, handCard: HTMLElement | null | undefined): void {
  const image = handCard?.querySelector("img");
  lastPlayed = image?.complete && image.naturalWidth > 0 ? { art, image } : undefined;
}

/** Leaves the canvas transparent when no matching picture is ready. */
export function drawFlightPicture(canvas: HTMLCanvasElement | null, art: string): void {
  if (!canvas || lastPlayed?.art !== art) return;
  const { image } = lastPlayed;
  lastPlayed = undefined;
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext("2d")?.drawImage(image, 0, 0);
}
