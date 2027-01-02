import { describe, expect, it, vi, beforeEach } from "vitest";
import { playBattleEvent, playCardSound } from "@/lib/audio";
import { battleEventSounds } from "@/lib/audio/sound-registry";
import {
  createCardSoundPlayer,
  playCombatTextSounds,
  playResolvedCombatSound,
} from "@/features/alchemy/run-loop/battle/controller-utils";
import { selectCombatSound } from "@/features/alchemy/run-loop/battle/combat-sound-selection";
import { mergeCombatText } from "@/lib/battle/combat-text-events";
import type { CombatTextEvent } from "@/lib/battle";
import { damageText, statusText, healText } from "../../../../fixtures/combat-text";

vi.mock("@/lib/audio", () => ({ playBattleEvent: vi.fn(), playCardSound: vi.fn() }));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(playBattleEvent).mockImplementation((event) => battleEventSounds[event] ?? undefined);
  vi.mocked(playCardSound).mockImplementation((card) => `${card}.ogg`);
});

describe("one sound selected from committed action results", () => {
  it("plays a typed critical once instead of layering a generic clash over a focal cue", () => {
    const events: CombatTextEvent[] = [damageText("enemy", "burn", 8, { critical: true })];
    const sound = playResolvedCombatSound("fireball", events);
    playCombatTextSounds(events, sound);
    expect(playBattleEvent).toHaveBeenCalledExactlyOnceWith("hitBurnCritical");
    expect(playCardSound).not.toHaveBeenCalled();
    const block: CombatTextEvent = statusText("player", "block", 20);
    expect(selectCombatSound([...events, block], false)).toBe("blockGain");
    expect(selectCombatSound([...events, block], true)).toBeUndefined();
  });

  it("gives actual control priority while ignoring prepared, removed, immune and prevented outcomes", () => {
    const events: CombatTextEvent[] = [
      damageText("enemy", "physical", 3, { critical: true }),
      { target: "enemy", kind: "notice", stat: "freeze", text: "Frozen" },
      { target: "enemy", kind: "notice", stat: "stun", text: "Stunned" },
    ];
    expect(selectCombatSound(events, true)).toBe("freezeProc");
    expect(selectCombatSound([...events].reverse(), true)).toBe("freezeProc");
    expect(
      selectCombatSound(
        [
          { target: "player", kind: "notice", stat: "freeze", signal: "cleanse", text: "" },
          { target: "player", kind: "notice", stat: "stun", signal: "prepared", text: "" },
          { target: "enemy", kind: "notice", stat: "freeze", signal: "immune", text: "" },
          damageText("enemy", "physical", 0, { critical: true }),
          damageText("enemy", "physical", 9, { critical: true, impact: false }),
        ],
        true,
      ),
    ).toBeUndefined();
  });

  it("compares summed damage, actual healing and Block without counting resource units or stripping", () => {
    const events: CombatTextEvent[] = [
      damageText("enemy", "poison", 3, { periodic: true }),
      damageText("enemy", "poison", 2, { periodic: true }),
      statusText("player", "mana", 99),
      healText("player", "health", 4),
      damageText("enemy", "armor", 300, { impact: false }),
    ];
    expect(selectCombatSound(events, false)).toBe("poisonTick");
    expect(selectCombatSound([...events, healText("player", "health", 2)], false)).toBe("playerHeal");
    expect(selectCombatSound([...events, statusText("player", "block", 6)], false)).toBe("blockGain");
    expect(selectCombatSound(events.slice(2), true)).toBeUndefined();
    const gain: CombatTextEvent = statusText("player", "armor", 3);
    const strip: CombatTextEvent = damageText("enemy", "armor", 1, { impact: false });
    expect(selectCombatSound([strip], false)).toBeUndefined();
    expect(selectCombatSound([gain, strip], false)).toBe("armorGain");
  });

  it("uses resolved packet facts instead of overkill, blocked criticals, costs or stripped Block", () => {
    const heal: CombatTextEvent = healText("player", "health", 3);
    const critical: CombatTextEvent = damageText("enemy", "burn", 99, { healthLost: 0, critical: true });
    expect(selectCombatSound([critical, heal], false)).toBe("playerHeal");
    expect(selectCombatSound([{ ...critical, healthLost: 2 }, heal], false)).toBe("playerHeal");
    expect(
      selectCombatSound(
        [
          damageText("player", "block", 1, { absorbedDamage: 5 }),
          damageText("player", "block", 100, { impact: false }),
          heal,
        ],
        false,
      ),
    ).toBe("blockAbsorb");
    expect(selectCombatSound([damageText("player", "health", 40, { impact: false }), heal], false)).toBe("playerHeal");
    const sound = playResolvedCombatSound("fireball", [{ ...critical, healthLost: 2 }], true);
    playCombatTextSounds([critical], sound);
    expect(playBattleEvent).toHaveBeenCalledExactlyOnceWith("deathsDoor");
  });

  it("preserves resolved totals while keeping actual periodic ticks separate from direct hits", () => {
    const events: CombatTextEvent[] = [];
    mergeCombatText(events, damageText("enemy", "poison", 90, { healthLost: 2 }));
    mergeCombatText(events, damageText("enemy", "poison", 1, { healthLost: 1, critical: true }));
    mergeCombatText(events, damageText("enemy", "poison", 1, { periodic: true }));
    expect(events).toHaveLength(2);
    expect(selectCombatSound(events, false)).toBe("hitPiercingCritical");
    expect(selectCombatSound([...events, healText("player", "health", 4)], false)).toBe("playerHeal");
    for (const packets of [
      [damageText("player", "block", 3), damageText("player", "block", 1, { absorbedDamage: 2 })],
      [damageText("player", "block", 1, { absorbedDamage: 2 }), damageText("player", "block", 3)],
    ] satisfies CombatTextEvent[][]) {
      const combined: CombatTextEvent[] = [];
      for (const packet of packets) mergeCombatText(combined, packet);
      expect(combined).toEqual([damageText("player", "block", 4, { absorbedDamage: 5 })]);
      expect(selectCombatSound([...combined, healText("player", "health", 4)], false)).toBe("blockAbsorb");
    }
  });

  it("retains authored action identity but chooses actual branches and companion turn outcomes", () => {
    const hit: CombatTextEvent = damageText("enemy", "physical", 3);
    expect(playResolvedCombatSound("slash", [hit])).toBe("slash.ogg");
    expect(playCardSound).toHaveBeenCalledExactlyOnceWith("slash");
    expect(playResolvedCombatSound("slash", [{ ...hit, critical: true }])).toBe(battleEventSounds.slashCritical);
    expect(playBattleEvent).toHaveBeenLastCalledWith("slashCritical");
    expect(playResolvedCombatSound("cinderbloom", [{ ...hit, stat: "poison" }])).toBe(battleEventSounds.hitPiercing);
    expect(playBattleEvent).toHaveBeenLastCalledWith("hitPiercing");
    expect(
      playResolvedCombatSound("molten-bulwark", [{ ...hit, stat: "burn" }, statusText("player", "block", 4)]),
    ).toBe(battleEventSounds.blockGain);
    expect(playBattleEvent).toHaveBeenLastCalledWith("blockGain");
    expect(playResolvedCombatSound("astral-arrow", [{ ...hit, stat: "freeze" }])).toBe(battleEventSounds.astralFreeze);
    expect(playBattleEvent).toHaveBeenLastCalledWith("astralFreeze");
    expect(playResolvedCombatSound("astral-arrow", [{ ...hit, stat: "poison", critical: true }])).toBe(
      battleEventSounds.astralPiercingCritical,
    );
    expect(playBattleEvent).toHaveBeenLastCalledWith("astralPiercingCritical");
    playResolvedCombatSound(undefined, [{ ...hit, stat: "bleed" }]);
    expect(playBattleEvent).toHaveBeenLastCalledWith("hitPiercing");
    expect(playCardSound).toHaveBeenCalledTimes(1);
  });
});

describe("directly blocked hits", () => {
  const blocked = damageText("player", "block", 6);

  it("leaves the sound to the shield effect, which knows whether Block held", () => {
    playCombatTextSounds([blocked]);
    expect(playResolvedCombatSound("shield-bash", [damageText("enemy", "block", 6)])).toBeUndefined();
    expect(playBattleEvent).not.toHaveBeenCalled();
    expect(playCardSound).not.toHaveBeenCalled();
  });

  it("sounds like a wound when some damage gets through", () => {
    playCombatTextSounds([blocked, damageText("player", "physical", 2)]);
    expect(playBattleEvent).toHaveBeenCalledExactlyOnceWith("playerHit");
  });

  it("does not add the heavy layer of a later hit under the shield", () => {
    const play = createCardSoundPlayer();
    const wound = [damageText("enemy", "physical", 3)];
    for (let hit = 0; hit < 3; hit += 1) play(1, 1, "slash", wound, false);
    vi.mocked(playBattleEvent).mockClear();
    play(1, 1, "slash", [damageText("enemy", "block", 3)], false);
    play(1, 1, "slash", [damageText("enemy", "block", 3), ...wound], false);
    expect(playBattleEvent).not.toHaveBeenCalledWith("hitWeight", expect.anything());
    play(1, 1, "slash", wound, false);
    expect(playBattleEvent).toHaveBeenCalledWith("hitWeight", expect.anything());
  });
});

it("selects Shatter by stable reaction identity rather than its displayed wording", () => {
  expect(
    selectCombatSound(
      [
        {
          target: "enemy",
          kind: "notice",
          stat: "physical",
          text: "Zersplittern",
          signal: "reaction",
          reactionId: "shatter",
        },
      ],
      false,
    ),
  ).toBe("shatter");
  expect(
    selectCombatSound([{ target: "enemy", kind: "notice", stat: "physical", text: "Shatter" }], false),
  ).toBeUndefined();
});

it.each(["shatter", "frostfire", "rupture", "toxicShock", "consecration"] as const)(
  "plays a single %s cue even with a focal card and control notice",
  (reactionId) => {
    const events: CombatTextEvent[] = [
      { target: "enemy", kind: "notice", text: "Frozen", stat: "freeze" },
      { target: "enemy", kind: "notice", text: "", stat: "physical", signal: "reaction", reactionId },
    ];
    const sound = playResolvedCombatSound("slash", events);
    playCombatTextSounds(events, sound);
    expect(playBattleEvent).toHaveBeenCalledExactlyOnceWith(reactionId);
    expect(playCardSound).not.toHaveBeenCalled();
    expect(sound).toBe(battleEventSounds[reactionId]);
  },
);

it("keeps Venomflash on the triggering action or its resolved damage", () => {
  const events: CombatTextEvent[] = [
    { target: "enemy", kind: "notice", text: "", stat: "burn", signal: "reaction", reactionId: "venomflash" },
    damageText("enemy", "burn", 4),
  ];
  expect(playResolvedCombatSound("fire-arrow", events)).toBe("fire-arrow.ogg");
  expect(playBattleEvent).not.toHaveBeenCalled();
  expect(selectCombatSound(events, false)).toBe("hitBurn");
});

describe("hits building up within a turn", () => {
  const hit = [damageText("enemy", "physical", 3)];
  const rates = () => vi.mocked(playCardSound).mock.calls.map(([, options]) => options?.rate ?? 1);
  const weights = () => vi.mocked(playBattleEvent).mock.calls.filter(([event]) => event === "hitWeight");

  it("rises to a ceiling and starts over on the next turn or battle", () => {
    const play = createCardSoundPlayer();
    for (let index = 0; index < 8; index++) play(1, 1, "slash", hit, false);
    play(1, 2, "slash", hit, false);
    play(1, 2, "slash", hit, false);
    play(2, 2, "slash", hit, false);
    const top = Math.max(...rates());
    expect(rates().slice(0, 3)).toEqual([1, expect.any(Number), top]);
    expect(rates()[1]).toBeGreaterThan(1);
    expect(rates()[1]).toBeLessThan(top);
    expect(rates().slice(2, 8)).toEqual(Array(6).fill(top));
    expect(rates().slice(8)).toEqual([1, rates()[1], 1]);
    expect(weights()).toHaveLength(8);
  });

  it("ignores cards that do not hit the enemy and leaves Death's Door alone", () => {
    const play = createCardSoundPlayer();
    play(1, 1, "slash", hit, false);
    play(1, 1, "anvil", [statusText("player", "forge", 2)], false);
    play(1, 1, "slash", [{ ...damageText("enemy", "physical", 3), companionActionId: 1 }], false);
    expect(rates()).toEqual([1, 1, 1]);
    play(1, 1, "slash", hit, true);
    expect(playBattleEvent).toHaveBeenLastCalledWith("deathsDoor");
    expect(weights()).toHaveLength(0);
  });
});
