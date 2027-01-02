import { expect, it } from "vitest";
import { createImpactBurst } from "@/lib/animation/impact-burst";

it.each([1, -1] as const)("starts at the far edge and only travels away from the attacker (%i)", (away) => {
  const art = { x: 100, y: 100, width: 300, height: 200 };
  const edge = away === 1 ? 400 : 100;
  const { sparks, rays } = createImpactBurst(art, away, 60, ["#fff"]);
  expect(sparks).toHaveLength(60);
  for (const spark of sparks) {
    expect(spark.vx * away).toBeGreaterThan(0);
    expect(Math.abs(spark.x - edge)).toBeLessThanOrEqual(10);
  }
  for (const ray of rays) expect(Math.cos(ray.angle) * away).toBeGreaterThan(0);
});
