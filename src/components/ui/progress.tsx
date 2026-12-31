import { type CSSProperties, type HTMLAttributes, type Ref } from "react";

import { clamp } from "@/lib/math";
import { cn } from "@/lib/utils";

interface ProgressBaseProps extends HTMLAttributes<HTMLDivElement> {
  value?: number;
  size?: "sm" | "md";
  color?: string;
  /**
   * Extra fill styling (e.g. transitions, backgroundColor). `width` is owned
   * by `value` and cannot be overridden here.
   */
  fillStyle?: Omit<CSSProperties, "width">;
  /** Holds the previous amount briefly behind the fill, then drains, so a loss shows its size. */
  trail?: boolean;
  ref?: Ref<HTMLDivElement>;
}

type ProgressAccessibleName =
  { "aria-label": string; "aria-labelledby"?: string } | { "aria-labelledby": string; "aria-label"?: string };

type ProgressProps = ProgressBaseProps & ProgressAccessibleName;

// Callers must provide an accessible name (aria-label/aria-labelledby):
// a bare progressbar has no text content for assistive tech to announce.
function Progress({ className, value, size = "md", color, fillStyle, trail = false, ref, ...props }: ProgressProps) {
  const height = size === "sm" ? "h-1" : "h-4";
  const trackColor = size === "sm" ? "bg-muted" : "bg-secondary";
  const fillColor = color ?? "bg-primary";

  const progressPercent = clamp(Number.isFinite(value) ? (value as number) : 0, 0, 100);

  return (
    <div
      ref={ref}
      role="progressbar"
      aria-valuenow={Math.round(progressPercent)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("relative w-full overflow-hidden rounded-full", height, trackColor, className)}
      {...props}
    >
      {trail ? <span aria-hidden="true" className="progress-trail" style={{ width: `${progressPercent}%` }} /> : null}
      <div
        className={cn(
          "h-full rounded-full transition-all ease-out",
          trail ? "relative duration-150" : "duration-300",
          fillColor,
        )}
        style={{ ...fillStyle, width: `${progressPercent}%` }}
      />
    </div>
  );
}

export { Progress };
