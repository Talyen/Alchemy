import { expect, it, vi } from "vitest";
import {
  drawFlightPicture,
  keepFlightPicture,
} from "../../../../../src/features/alchemy/run-loop/battle/card-flight-picture";

function handCard(naturalWidth: number) {
  const card = document.createElement("button");
  const image = document.createElement("img");
  Object.defineProperties(image, {
    complete: { value: naturalWidth > 0 },
    naturalWidth: { value: naturalWidth },
    naturalHeight: { value: 400 },
  });
  card.append(image);
  return { card, image };
}

function flight() {
  const canvas = document.createElement("canvas");
  const drawImage = vi.fn();
  vi.spyOn(canvas, "getContext").mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  return { canvas, drawImage };
}

it("draws the played hand card's own picture once", () => {
  const { card, image } = handCard(300);
  keepFlightPicture("slash.webp", card);
  const first = flight();
  drawFlightPicture(first.canvas, "slash.webp");
  expect(first.drawImage).toHaveBeenCalledWith(image, 0, 0);
  expect([first.canvas.width, first.canvas.height]).toEqual([300, 400]);
  const second = flight();
  drawFlightPicture(second.canvas, "slash.webp");
  expect(second.drawImage).not.toHaveBeenCalled();
});

it("never draws another card's picture or one that has not loaded", () => {
  const { canvas, drawImage } = flight();
  keepFlightPicture("slash.webp", handCard(300).card);
  drawFlightPicture(canvas, "bash.webp");
  keepFlightPicture("bash.webp", handCard(0).card);
  drawFlightPicture(canvas, "bash.webp");
  keepFlightPicture("bash.webp", null);
  drawFlightPicture(canvas, "bash.webp");
  expect(drawImage).not.toHaveBeenCalled();
});
