import { playBattleEvent, playCardSound, type PlaySoundOptions } from "@/lib/audio";
import { HIT_ESCALATION } from "@/lib/game-constants";
import { logError } from "@/lib/error-logger";
import type { CombatTextEvent } from "@/lib/battle";
import { lostHealth, selectCombatSound } from "./combat-sound-selection";
import type { CardRect } from "../../shared/types";

export function logBattleError(context: string, err: unknown): void {
  logError(`Failed to ${context}`, "battle", { error: String(err) }, err instanceof Error ? err.stack : undefined);
}

export {
  getBattleSceneLocalRect,
  viewportRectToBattleSceneRect,
  defaultMeasureElementRect,
  defaultMeasureVisualCardRect,
  type BattleSceneLocalRect,
} from "./presentation/scene-geometry";

const OUTCOME_CARDS = new Set([
  "maul",
  "cinderbloom",
  "sunburst",
  "blessed-aegis",
  "molten-bulwark",
  "golden-plate",
  "spiked-shield",
  "pixie-dust",
  "shield-bash",
  "astral-arrow",
  "holy-radiance",
  "burning-blade",
  "cauterize",
  "bellows-blast",
]);

export function playResolvedCombatSound(
  cardId: string | undefined,
  events: CombatTextEvent[],
  deathsDoor = false,
  ...options: [PlaySoundOptions?]
) {
  events = events.filter((event) => event.companionActionId === undefined);
  if (deathsDoor) return playBattleEvent("deathsDoor");
  let sound = selectCombatSound(events, !!cardId && !OUTCOME_CARDS.has(cardId));
  if (sound === "hitCritical" && cardId === "slash") sound = "slashCritical";
  if (sound === "hitCritical" && cardId === "stab") sound = "stabCritical";
  if (cardId === "astral-arrow") {
    const astral = {
      hitBurn: "astralBurn",
      hitFreeze: "astralFreeze",
      hitPiercing: "astralPiercing",
      hitBurnCritical: "astralBurnCritical",
      hitFreezeCritical: "astralFreezeCritical",
      hitPiercingCritical: "astralPiercingCritical",
    } as const;
    if (sound && Object.hasOwn(astral, sound)) sound = astral[sound as keyof typeof astral];
  }
  if (
    cardId === "spiked-shield" &&
    sound === "enemyHit" &&
    events.some((event) => event.kind === "status" && event.stat === "thorns" && event.amount > 0)
  )
    sound = "thornsGain";
  if (shieldSounds(sound, events)) return undefined;
  return sound ? playBattleEvent(sound, ...options) : cardId ? playCardSound(cardId, ...options) : undefined;
}

/** The shield effect alone plays a directly blocked hit, since only it knows whether Block held or broke. */
function shieldSounds(sound: ReturnType<typeof selectCombatSound>, events: CombatTextEvent[]) {
  return sound === "blockAbsorb" && hitsBlock(events);
}

function hitsBlock(events: CombatTextEvent[], target?: CombatTextEvent["target"]) {
  return events.some(
    (event) =>
      event.kind === "damage" &&
      event.stat === "block" &&
      event.impact !== false &&
      !event.periodic &&
      (target === undefined || event.target === target),
  );
}

/** Played cards that hit the enemy build up within a turn; other cards neither add to nor reset the run. */
export function createCardSoundPlayer() {
  let run = { session: -1, turn: -1, hits: 0 };
  return (session: number, turn: number, cardId: string, events: CombatTextEvent[], deathsDoor: boolean) => {
    if (run.session !== session || run.turn !== turn) run = { session, turn, hits: 0 };
    const hits = events.some(
      (event) =>
        event.kind === "damage" &&
        event.target === "enemy" &&
        event.impact !== false &&
        event.companionActionId === undefined &&
        event.amount > 0,
    );
    if (!hits) return playResolvedCombatSound(cardId, events, deathsDoor);
    const step = HIT_ESCALATION[Math.min(run.hits, HIT_ESCALATION.length - 1)]!;
    run.hits += 1;
    // A hit on Block already carries the weight of the shield, even when some of it gets through.
    const wounds = events.some((event) => event.target === "enemy" && lostHealth(event));
    if (step.weight > 0 && wounds && !hitsBlock(events, "enemy") && !deathsDoor)
      playBattleEvent("hitWeight", { volume: step.weight });
    return playResolvedCombatSound(cardId, events, deathsDoor, { rate: step.rate, volume: step.volume });
  };
}

export interface CombatTextPresenter {
  showCombatTexts: (events: CombatTextEvent[]) => void;
}

/** Single home for fight feedback: floating numbers, impact cues, and sounds. */
export function presentCombatTexts(
  presenter: CombatTextPresenter,
  combatTexts: CombatTextEvent[],
  focalSound?: string,
) {
  combatTexts = combatTexts.filter((event) => event.companionActionId === undefined);
  if (combatTexts.length === 0) return;
  presenter.showCombatTexts(combatTexts);
  playCombatTextSounds(combatTexts, focalSound);
}

export function playCombatTextSounds(combatTexts: CombatTextEvent[], focalSound?: string) {
  if (focalSound !== undefined) return;
  const sound = selectCombatSound(combatTexts, false);
  if (sound && !shieldSounds(sound, combatTexts)) playBattleEvent(sound);
}

export function centeredRectForSize(centerSource: CardRect, width: number, height: number): CardRect {
  return {
    x: centerSource.x + centerSource.width / 2 - width / 2,
    y: centerSource.y + centerSource.height / 2 - height / 2,
    width,
    height,
  };
}
