import { animateParticleLoop } from "./particle-loop";

interface BurstSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  /** Share of the burst at which it has burned out. */
  life: number;
  color: string;
}

interface BurstRay {
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  color: string;
}

export interface ImpactBurst {
  sparks: BurstSpark[];
  rays: BurstRay[];
  /** Where the blow comes out. */
  exit: { x: number; y: number; color: string };
}

const RAYS = 5;
const DRAG = 0.9;
const GRAVITY = 0.0009;
/** How many frames of travel a spark's tail covers. */
const TAIL_FRAMES = 3.4;

const pick = (colors: readonly string[]) => colors[Math.floor(Math.random() * colors.length)] ?? "#fff";
/** Denser around the middle, where the blow comes through. */
const centered = () => (Math.random() + Math.random() + Math.random()) / 1.5 - 1;

/** Sparks and light that leave through the side of the portrait opposite the attacker. */
export function createImpactBurst(
  art: { x: number; y: number; width: number; height: number },
  away: 1 | -1,
  count: number,
  colors: readonly string[],
): ImpactBurst {
  const edge = away === 1 ? art.x + art.width : art.x;
  const middle = art.y + art.height * 0.48;
  const unit = art.height;
  const heading = (spread: number) => (away === 1 ? spread : Math.PI - spread);
  const sparks = Array.from({ length: count }, (): BurstSpark => {
    const off = centered();
    const angle = heading(off * 0.62 + (Math.random() - 0.5) * 0.3 - 0.06);
    const speed = unit * (0.012 + 0.085 * Math.random() ** 1.8);
    return {
      x: edge - away * unit * 0.05 * Math.random(),
      y: middle + off * unit * 0.4,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      width: unit * (0.0028 + 0.0042 * Math.random()),
      life: 0.45 + 0.55 * Math.random(),
      color: pick(colors),
    };
  });
  const rays = Array.from({ length: RAYS }, (_, index): BurstRay => {
    const off = ((index + 0.5 + (Math.random() - 0.5) * 0.7) / RAYS) * 2 - 1;
    return {
      x: edge,
      y: middle + off * unit * 0.3,
      angle: heading(off * 0.5 - 0.04),
      length: unit * (0.32 + 0.34 * Math.random()) * (1 - 0.35 * Math.abs(off)),
      width: unit * (0.004 + 0.004 * Math.random()),
      color: pick(colors),
    };
  });
  return { sparks, rays, exit: { x: edge, y: middle, color: colors[0] ?? "#fff" } };
}

/** A hairline of light: clear at the tail, hot at the tip, with a soft glow around it. */
function streak(
  ctx: CanvasRenderingContext2D,
  from: { x: number; y: number },
  to: { x: number; y: number },
  width: number,
  color: string,
) {
  const alpha = ctx.globalAlpha;
  const line = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
  line.addColorStop(0, "transparent");
  line.addColorStop(0.7, color);
  line.addColorStop(1, "#fff");
  ctx.strokeStyle = line;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  for (const [spread, strength] of [
    [7, 0.07],
    [3, 0.2],
    [1, 1],
  ] as const) {
    ctx.globalAlpha = alpha * strength;
    ctx.lineWidth = width * spread;
    ctx.stroke();
  }
  ctx.globalAlpha = alpha;
}

/** Light spilling around the edge the blow comes out of. */
function spill(ctx: CanvasRenderingContext2D, { x, y, color }: ImpactBurst["exit"], unit: number, strength: number) {
  const alpha = ctx.globalAlpha;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(0.55, 1);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, unit * 0.46);
  light.addColorStop(0, "#fff");
  light.addColorStop(0.18, color);
  light.addColorStop(1, "transparent");
  ctx.globalAlpha = alpha * strength;
  ctx.fillStyle = light;
  ctx.fillRect(-unit, -unit, unit * 2, unit * 2);
  ctx.restore();
}

export function animateImpactBurst(
  ctx: CanvasRenderingContext2D,
  { sparks, rays, exit }: ImpactBurst,
  { width, height, unit, duration }: { width: number; height: number; unit: number; duration: number },
): () => void {
  return animateParticleLoop({
    ctx,
    particles: sparks,
    width,
    height,
    duration,
    step: (spark, dt) => {
      const drag = DRAG ** dt;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.vx *= drag;
      spark.vy = spark.vy * drag + GRAVITY * unit * dt;
    },
    draw: (c, live, progress) => {
      c.save();
      c.globalCompositeOperation = "lighter";
      c.lineCap = "round";
      const shown = 1 - Math.min(1, progress / 0.55);
      if (shown > 0) {
        spill(c, exit, unit, 0.5 * shown ** 2.5);
        const reach = 1 - (1 - Math.min(1, progress / 0.4)) ** 3;
        c.globalAlpha = shown;
        for (const ray of rays) {
          const tip = ray.length * reach * 1.25;
          const tail = Math.max(0, tip - ray.length * (0.3 + 0.7 * shown));
          const at = (distance: number) => ({
            x: ray.x + Math.cos(ray.angle) * distance,
            y: ray.y + Math.sin(ray.angle) * distance,
          });
          streak(c, at(tail), at(tip), ray.width, ray.color);
        }
      }
      for (const spark of live) {
        const left = 1 - progress / spark.life;
        if (left <= 0) continue;
        c.globalAlpha = Math.min(1, left * 2);
        streak(
          c,
          { x: spark.x - spark.vx * TAIL_FRAMES, y: spark.y - spark.vy * TAIL_FRAMES },
          spark,
          spark.width * (0.5 + 0.5 * left),
          spark.color,
        );
      }
      c.restore();
    },
    onComplete: () => {},
  });
}
