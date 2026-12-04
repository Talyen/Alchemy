import { createEmptyTalentEffectManifest, type TalentEffectManifest } from "@/lib/game-data";
import { emptyInventory } from "@/lib/homestead/inventory";
import { BASE_ENEMY_HEALTH, MAX_PLAYER_HEALTH } from "../game-constants";
import type { BattleState } from "./types";
import { EMPTY_ENEMY_MITIGATION } from "./enemy-mitigation-state";
import { defaultTrinketEffects } from "../trinkets";
import { createEmptyGearEffectManifest } from "@/lib/gear";
import { placeholderRng } from "@/lib/rng";
import { createElementalReactionState } from "./elemental-reaction-state";
import { createInitialFlags } from "./combat-flags";
import { createUniqueGearBattleState } from "./unique-gear-state";

export const defaultTalentEffects: TalentEffectManifest = createEmptyTalentEffectManifest();

export function defaultBattleState(): BattleState {
  return createBattleBaseState({
    currentEnemy: {
      id: "skeleton",
      title: "Skeleton",
      subtitle: "Placeholder — no battle should render this",
      descriptionLines: ["This enemy should never appear in an active battle."],
      art: "",
      enemyType: "normal",
      traits: [],
      abilityIds: ["slash", "bash", "block"],
    },
    talentEffects: createEmptyTalentEffectManifest(),
    trinketEffects: { ...defaultTrinketEffects },
    gearEffects: createEmptyGearEffectManifest(),
  });
}

export function createBattleBaseState({
  currentEnemy,
  talentEffects,
  trinketEffects,
  gearEffects,
}: Pick<BattleState, "currentEnemy" | "talentEffects" | "trinketEffects" | "gearEffects">): BattleState {
  return {
    deck: [],
    hand: [],
    pendingHandCards: [],
    discard: [],
    exhausted: [],
    mana: 0,
    maxMana: 0,
    gold: 0,
    turn: 1,
    turnPhase: "player",
    playerHealth: MAX_PLAYER_HEALTH,
    playerMaxHealth: MAX_PLAYER_HEALTH,
    playerDodgeCount: 0,
    dodgeChanceFromDamage: 0,
    deathsDoorUsed: false,
    deathsDoorActive: false,
    deathsDoorTriggeredTurn: null,
    deathsDoorGraceTurnsRemaining: null,
    enemyHealth: BASE_ENEMY_HEALTH,
    enemyMaxHealth: BASE_ENEMY_HEALTH,
    lastEnemyAbilityId: null,
    enemyMitigation: { ...EMPTY_ENEMY_MITIGATION },
    enemyRegeneration: 0,
    roomScalingMultiplier: 1,
    playerStatuses: {
      block: 0,
      armor: 0,
      thorns: 0,
      forge: 0,
      haste: 0,
      phoenixFeather: 0,
      burn: 0,
      poison: 0,
      bleed: 0,
      freeze: 0,
      stun: 0,
    },
    enemyStatuses: {
      burn: 0,
      poison: 0,
      bleed: 0,
      freeze: 0,
      stun: 0,
      burnBonus: 0,
      freezeBonus: 0,
      thorns: 0,
      onAttackBleed: 0,
    },
    pendingBleedLeechHealing: 0,
    pendingCardBleedLeechHealing: 0,
    pendingEnemyBleedLeechHealing: 0,
    enemyPhysicalDamageBonus: 0,
    playerCC: { stunSkipTurns: 0, freezeSkipTurns: 0, cooldown: 0 },
    enemyCC: { stunSkipTurns: 0, freezeSkipTurns: 0, cooldown: 0 },
    wishOptions: null,
    wishQueue: [],
    queuedDiscardChoices: [],
    activeCompanion: null,
    currentEnemy,
    talentEffects,
    trinketEffects,
    gearEffects,
    flags: createInitialFlags(),
    reactions: createElementalReactionState(),
    uniqueGear: createUniqueGearBattleState(),
    pendingTurnStartEffects: [],
    discoveredCardIds: [],
    cardsPlayedThisTurn: 0,
    nextCardUid: 0,
    difficultyModifiers: [],
    appliesFightPacing: true,
    rng: placeholderRng,
    pendingMaterials: emptyInventory(),
    contentSystemType: "campaign",
    encounterBenefits: [],
  };
}
