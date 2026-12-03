import { expect, it, vi } from "vitest";
import { corruptCard, corruptDeckCard } from "@/lib/corruption";
import { applyAltarModifiers } from "@/lib/corruption/altar-modifiers";
import { getCorruptionMutationGroups } from "@/lib/corruption/mutations";
import { cardById, createEffectDescription, withCardDescription } from "@/lib/game-data";
import { makeTestCard } from "../../fixtures/cards";

it("tries a replacement without a chance roll when no local mutation exists, except at a Pure Altar", () => {
  const effects = [
    { kind: "next-hit-crit" as const },
    { kind: "next-hit-leech" as const },
    { kind: "next-hit-poison" as const },
    { kind: "next-archery-free" as const },
  ];
  const card = withCardDescription(makeTestCard({ effects }), createEffectDescription(effects));
  const slash = cardById.slash!;
  const library = [
    { ...slash, id: card.id },
    { ...slash, id: "spent", corrupted: true },
    { ...slash, id: "altered", transmuted: "burn" as const },
    { ...slash, id: "mixed-potion" },
    { ...card, id: "no-mutation" },
    slash,
  ];
  const rng = vi.fn(() => 0);
  expect(getCorruptionMutationGroups(card)).toEqual([]);
  expect(corruptCard(card, library, rng, ["pure-altar"])).toBeNull();
  expect(rng).not.toHaveBeenCalled();
  expect(corruptCard(card, library, rng)).toMatchObject({
    transformed: true,
    corruptedCard: { id: slash.id, corrupted: true },
  });
  expect(rng).toHaveBeenCalledTimes(3); // Replacement, mutation family, variant.
});

it("keeps the first Twin Offering gift when the remaining families repeat or undo it", () => {
  const card = makeTestCard({
    effects: [
      { kind: "heal", amount: 2 },
      { kind: "player-status", status: "block", amount: 2 },
      { kind: "damage", damageType: "poison", amount: 1 },
      { kind: "damage", damageType: "burn", amount: 1 },
    ],
  });
  const source = withCardDescription(card, createEffectDescription(card.effects));
  const first = corruptCard(source, [], () => 0);
  const rng = vi.fn(() => 0);
  expect(first?.corruptedCard.corrupted).toBe(true);
  expect(corruptCard(source, [], rng, ["twin-offering"])).toEqual(first);
  expect(rng).toHaveBeenCalledTimes(2);
});

it.each([-1, 0.5, 1, NaN, Infinity])("rejects invalid corruption deck index %s without spending RNG", (index) => {
  const deck = [cardById.slash!];
  const rng = vi.fn(() => 0.5);
  expect(corruptDeckCard(deck, index, [cardById.slash!], rng)).toEqual({ deck, result: null });
  expect(deck).toEqual([cardById.slash!]);
  expect(rng).not.toHaveBeenCalled();
});

it("Blood Rite favors Bleed over each other conversion instead of equally boosting all types", () => {
  const card = cardById.slash!;
  const conversion = getCorruptionMutationGroups(card, ["blood-rite"]).find((group) => group.kind === "convert")!;
  const counts = new Map<string, number>();
  for (const { card: outcome } of conversion.mutations) {
    const effect = outcome.effects[0];
    if (effect?.kind === "damage") counts.set(effect.damageType, (counts.get(effect.damageType) ?? 0) + 1);
  }
  expect(counts.get("bleed")).toBeGreaterThan(counts.get("poison")!);
  expect(counts.get("bleed")).toBeGreaterThan(counts.get("freeze")!);
});

it("composes altar restrictions and weights without changing the original offers", () => {
  const card = { ...cardById.slash!, tags: ["poison" as const] };
  const groups = getCorruptionMutationGroups(card);
  const original = structuredClone(groups);
  const result = applyAltarModifiers(groups, card, ["steady-sigil", "blood-rite", "echoing-altar"]);
  expect(result.some((group) => group.kind === "weaken")).toBe(false);
  expect(result.find((group) => group.kind === "leech")?.weight).toBe(
    groups.find((group) => group.kind === "leech")!.weight * 3,
  );
  const conversion = result.find((group) => group.kind === "convert")!;
  expect(conversion.weight).toBe(groups.find((group) => group.kind === "convert")!.weight * 2);
  expect(conversion.mutations.map(({ card }) => card.effects[0])).toEqual([
    { kind: "damage", amount: 1, damageType: "poison" },
  ]);
  expect(conversion.mutations[0]?.card.descriptionLines).toContain("Deal 1 Poison damage");
  expect(result.find((group) => group.kind === "secondary")?.mutations).toHaveLength(1);
  expect(groups).toEqual(original);
});
