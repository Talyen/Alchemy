import type { CSSProperties } from "react";
import { trinketById } from "../config/game-data-catalog";

const quenchTongsArt = trinketById["quench-tongs"].art;

const quenchTongsStyle: CSSProperties = {
  objectFit: "contain",
  // Fit the 2:3 artwork inside its 3:4 tile, then extend the edge pixels into
  // the side gaps. A pixel of overlap covers subpixel rounding.
  borderImageSource: `url("${quenchTongsArt}")`,
  borderImageSlice: "0 1",
  borderImageWidth: "0 calc(100% / 18 + 1px)",
};

export function getTrinketArtStyle(art: string | undefined): CSSProperties | undefined {
  return art === quenchTongsArt ? quenchTongsStyle : undefined;
}
