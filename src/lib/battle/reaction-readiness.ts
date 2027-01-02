import type { RandomDecision, Rng } from "@/lib/rng";
import { battleSnapshot } from "./battle-snapshot";
import { prepareCardPlay, type CardPlayOptions } from "./card-play";
import type { ReactionId } from "./reaction-definitions";
import type { BattleResolutionObserver } from "./resolution-observer";
import type { BattleSnapshot } from "./types";

const MAX_WORLDS = 64;
const MAX_STEPS = 1024;

class ReactionFound extends Error {
  constructor(readonly id: ReactionId) {
    super("Reaction found");
  }
}
class ForkWorld extends Error {
  constructor(readonly size: number) {
    super("Unresolved finite decision");
  }
}
class UnknownWorld extends Error {}

/**
 * The reaction this hand card is certain to trigger if played now. Production rules
 * decide, on a detached state that never samples live randomness. Every finite
 * alternative must react; hidden draws and excess work count as uncertain.
 * Critical strikes and Dodge are excluded, matching card inspection.
 */
export function getReadyReaction(
  snapshot: BattleSnapshot,
  index: number,
  options?: CardPlayOptions,
): ReactionId | undefined {
  const card = snapshot.hand[index];
  // Reactions only finish against a living enemy, so a won battle never needs a replay.
  if (!card || snapshot.enemyHealth <= 0) return;
  const play = prepareCardPlay(battleSnapshot(snapshot), card.id, index, options);
  if (!play) return;

  const pending: number[][] = [[]];
  let steps = 0;
  let worlds = 0;
  let ready: ReactionId | undefined;
  const observer: BattleResolutionObserver = {
    step: () => {
      if (++steps > MAX_STEPS) throw new UnknownWorld();
    },
    effect: (_card, _effect, execute) => execute(),
    branch: () => {},
    attack: () => {},
    reaction: (id) => {
      throw new ReactionFound(id);
    },
    unknownDraw: () => {
      throw new UnknownWorld();
    },
  };
  while (pending.length > 0) {
    if (++worlds > MAX_WORLDS) return;
    const choices = pending.pop()!;
    let depth = 0;
    const decide = (decision: RandomDecision): number => {
      if (decision.kind === "chance" && decision.purpose !== "effect") return 0;
      const size = decision.kind === "chance" ? 2 : decision.size;
      if (size === 1) return 0;
      const choice = choices[depth++];
      if (choice === undefined) throw new ForkWorld(size);
      return choice;
    };
    const rng: Rng = Object.assign(
      () => {
        throw new UnknownWorld();
      },
      { decide },
    );
    try {
      play.resolve({ rng, observer, sampleWishOptions: () => ({ cards: [], deferred: true }) });
      return;
    } catch (error) {
      if (error instanceof ReactionFound) {
        if (ready !== undefined && ready !== error.id) return;
        ready = error.id;
      } else if (error instanceof ForkWorld) {
        if (worlds + pending.length + error.size > MAX_WORLDS) return;
        for (let choice = 0; choice < error.size; choice++) pending.push([...choices, choice]);
      } else if (error instanceof UnknownWorld) return;
      else throw error;
    }
  }
  return ready;
}
