import { text, displayText } from "@/lib/localization/runtime";
import type { BattleSnapshot, CombatTextEvent, CcState, ReactionId } from "@/lib/battle";
import {
  getCcBuildupProgress,
  getControlReactionBonus,
  getReactionBonus,
  getReactionSetupStacks,
  hasReactionSetup,
  isCcControlled,
  isStunFreezeBuildupBlocked,
} from "@/lib/battle";
import {
  DAMAGE_TYPES,
  ENEMY_STATUS_DISPLAY_ORDER,
  PLAYER_STATUS_DISPLAY_ORDER,
  type DamageType,
  type KeywordId,
  keywordDefinitions,
} from "@/lib/game-data";
import type { LucideIcon } from "lucide-react";
import { Skull, Sparkles, Layers, Eraser, ShieldMinus, ShieldCheck, Clock } from "lucide-react";
import { keywordIcons } from "../config/metadata";
import { phoenixFeatherStatus } from "../config/phoenix-feather-status";
import { ARMED_PLAYER_CHIP_IDS, augmentDefinitions } from "../augment-definitions";
import type { CombatImpactCue, StatusChip, FloatingCombatText } from "../types";

const ENEMY_MITIGATION_DISPLAY_ORDER: ReadonlyArray<keyof BattleSnapshot["enemyMitigation"]> = [
  "block",
  "armor",
  "forge",
];

function combatStatPresentation(stat: CombatTextEvent["stat"]) {
  if (stat === "phoenixFeather") return phoenixFeatherStatus;
  return augmentDefinitions[stat as keyof typeof augmentDefinitions] ?? keywordDefinitions[stat as KeywordId];
}

export function getCombatTextColorClass(event: CombatTextEvent): string {
  if (event.stat === "deathsDoor") return "text-red-200";
  if (event.kind === "heal") return "text-green-400";
  const presentation = combatStatPresentation(event.stat);
  if (presentation) return presentation.colorClass;
  if (event.stat === "haste") return "text-fuchsia-300";
  return "text-muted-foreground";
}

export function getCombatImpactVisual(event: CombatTextEvent): Omit<CombatImpactCue, "sequence" | "recoil"> | null {
  if (event.kind !== "damage" || event.impact === false || event.amount <= 0) return null;
  const isDamageType = DAMAGE_TYPES.includes(event.stat as DamageType);
  if (event.stat !== "health" && event.stat !== "block" && !isDamageType) return null;
  const keyword = keywordDefinitions[event.stat as KeywordId] ?? keywordDefinitions.health;
  return {
    colors: keyword.shineColors,
    healthLost: event.stat !== "block",
    amount: event.amount,
    periodic: event.periodic === true,
  };
}

const combatTextIconClasses: Record<string, LucideIcon> = {
  haste: Sparkles,
  draw: Layers,
  cleanse: Eraser,
  scheduled: Clock,
  effect: Sparkles,
  deathsDoor: Skull,
};

export function getCombatTextIcon(event: CombatTextEvent) {
  if (event.kind === "heal") return keywordIcons.health;
  const presentation = combatStatPresentation(event.stat);
  return presentation && "icon" in presentation
    ? presentation.icon
    : (keywordIcons[event.stat as KeywordId] ?? combatTextIconClasses[event.stat]);
}

export function getCombatTextLeadingIcon(event: CombatTextEvent) {
  if (event.kind !== "notice") return undefined;
  if (event.signal === "purge" || event.text === "Purged") return ShieldMinus;
  if (event.signal === "cleanse") return Eraser;
  if (event.signal === "prepared") return Sparkles;
  if (event.signal === "immune") return ShieldCheck;
  return undefined;
}

function combatStatLabel(stat: CombatTextEvent["stat"]): string {
  const presentation = combatStatPresentation(stat);
  if (presentation) return displayText(presentation.label);
  if (stat === "deathsDoor") return text("battle.feedback.deaths-door", "Death's Door");
  if (stat === "gems") return text("battle.feedback.gems", "Gems");
  if (stat === "haste") return text("battle.feedback.haste", "Haste");
  if (stat === "draw") return text("battle.feedback.draw", "Draw");
  if (stat === "cleanse") return text("battle.feedback.cleanse", "Cleanse");
  if (stat === "scheduled") return text("battle.feedback.scheduled", "Scheduled");
  if (stat === "effect") return text("battle.feedback.effect", "Effect");
  return stat;
}

export function getCombatTextAccessibleLabel(event: FloatingCombatText): string {
  const label = combatStatLabel(event.stat);
  if (event.kind === "notice") {
    if (event.signal === "immune") return text("battle.immune", "Immune to {{label}}", { label });
    if (event.signal === "purge" || event.text === "Purged")
      return text("battle.purged", "Purged {{label}}", { label });
    if (event.signal === "cleanse") return text("battle.cleansed", "Cleansed {{label}}", { label });
    if (event.signal === "prepared")
      return displayText(event.text) || text("battle.prepared", "{{label}} prepared", { label });
    return event.text ? displayText(event.text) : label;
  }
  if (event.kind === "damage" && event.includesCritical)
    return text("battle.damage-includes-critical", "{{label}}: {{amount}} (includes a Critical)", {
      label,
      amount: event.displayText,
    });
  return event.kind === "damage" && event.critical
    ? text("battle.critical-label", "Critical {{label}}: {{amount}}", {
        label,
        amount: event.displayText,
      })
    : text("battle.stat-label", "{{label}}: {{amount}}", {
        label,
        amount: event.displayText,
      });
}

function buildStatusChips(
  order: ReadonlyArray<StatusChip["id"]>,
  statuses: Record<string, number> | undefined,
  cc?: CcState,
): StatusChip[] {
  if (!statuses) return [];
  const blockBuildup = cc ? isStunFreezeBuildupBlocked(cc) : false;
  const chips: StatusChip[] = [];
  for (const id of order) {
    if (blockBuildup && (id === "stun" || id === "freeze")) continue;
    const value = statuses[id] ?? 0;
    if (value > 0) chips.push({ id, value, ...(id === "phoenixFeather" ? { hideValue: true } : {}) });
  }
  return chips;
}

function buildActiveCcChips(cc: CcState): StatusChip[] {
  const chips: StatusChip[] = [];
  if (cc.stunSkipTurns > 0)
    chips.push({
      id: "stunned",
      value: cc.stunSkipTurns,
      hideValue: true,
    });
  if (cc.freezeSkipTurns > 0)
    chips.push({
      id: "frozen",
      value: cc.freezeSkipTurns,
      hideValue: true,
    });
  return chips;
}

function buildCcImmunityChip(cc: CcState): StatusChip[] {
  if (isCcControlled(cc) || cc.cooldown <= 0) return [];
  return [{ id: "ccImmunity", value: cc.cooldown, hideValue: true }];
}

const BUFF_TIER_CHIP_IDS = new Set<string>(["block", "armor", "forge", "haste", "phoenixFeather"]);

function insertAfterBuffTier(chips: StatusChip[], additions: StatusChip[]): StatusChip[] {
  if (additions.length === 0) return chips;
  let insertAt = 0;
  for (const [index, chip] of chips.entries()) {
    if (BUFF_TIER_CHIP_IDS.has(chip.id)) insertAt = index + 1;
  }
  return [...chips.slice(0, insertAt), ...additions, ...chips.slice(insertAt)];
}

function buildArmedPlayerChips(state: BattleSnapshot): StatusChip[] {
  const chips: StatusChip[] = [];
  const { flags } = state;
  for (const id of ARMED_PLAYER_CHIP_IDS) {
    if (id === "dodgeNextAttackChance" && flags.dodgeNextAttack) continue;
    const value = flags[id];
    if (value === true || (typeof value === "number" && value > 0))
      chips.push({
        id,
        value: value === true ? 1 : value,
        ...(id === "nextHitPhysicalBonus" ? {} : { hideValue: true }),
      });
  }

  let echoCount = 0;
  for (const pulse of state.pendingTurnStartEffects) {
    if (pulse.effects.some((effect) => effect.kind !== "damage")) echoCount++;
  }
  if (echoCount > 0) chips.push({ id: "echo", value: echoCount });

  chips.push(...buildActiveCcChips(state.playerCC));
  chips.push(...buildCcImmunityChip(state.playerCC));

  return chips;
}

function buildPendingEnemyChips(state: BattleSnapshot): StatusChip[] {
  let trapDamage = 0;
  const incomingByType = new Map<DamageType, number>();
  for (const pulse of state.pendingTurnStartEffects) {
    if (pulse.effects.length === 0) continue;
    if (!pulse.effects.every((effect) => effect.kind === "damage")) continue;
    for (const effect of pulse.effects) {
      if (pulse.trigger === "enemy-attack") {
        trapDamage += effect.amount;
        continue;
      }
      incomingByType.set(effect.damageType, (incomingByType.get(effect.damageType) ?? 0) + effect.amount);
    }
  }
  const chips: StatusChip[] = [];
  if (state.reactions.weakenNextAttack) chips.push({ id: "weakenNextAttack", value: 1, hideValue: true });
  if (state.flags.gutPunchReduction > 0) chips.push({ id: "gutPunchReduction", value: state.flags.gutPunchReduction });
  for (const damageType of DAMAGE_TYPES) {
    const amount = incomingByType.get(damageType);
    if (amount) chips.push({ id: `pending-${damageType}`, value: amount });
  }
  if (trapDamage > 0) chips.push({ id: "poisonTrap", value: trapDamage });
  return chips;
}

function withBuildup(state: BattleSnapshot, target: "player" | "enemy", chips: StatusChip[]): StatusChip[] {
  return chips.map((chip) =>
    chip.id === "stun" || chip.id === "freeze"
      ? { ...chip, buildup: getCcBuildupProgress(state, target, chip.id) }
      : chip,
  );
}

export function getPlayerStatusChips(state: BattleSnapshot | null | undefined): StatusChip[] {
  if (!state) return [];
  return insertAfterBuffTier(
    withBuildup(state, "player", buildStatusChips(PLAYER_STATUS_DISPLAY_ORDER, state.playerStatuses, state.playerCC)),
    buildArmedPlayerChips(state),
  );
}

/** Ordered by how directly the status on screen leads to the reaction. */
const STATUS_REACTIONS: Partial<Record<StatusChip["id"], readonly ReactionId[]>> = {
  burn: ["frostfire", "bloodboil"],
  poison: ["toxicShock", "venomflash"],
  bleed: ["consecration", "bloodboil"],
  freeze: ["shatter", "frostfire"],
  stun: ["rupture", "toxicShock"],
  frozen: ["shatter"],
  stunned: ["rupture"],
};

function withReactionHints(state: BattleSnapshot, chip: StatusChip): StatusChip {
  const ids = STATUS_REACTIONS[chip.id]?.filter(
    () =>
      (chip.id !== "frozen" || state.reactions.shatterDamage > 0) &&
      (chip.id !== "stunned" || state.reactions.ruptureDamage > 0),
  );
  if (!ids?.length) return chip;
  return {
    ...chip,
    reactions: ids.map((id) => ({
      id,
      bonus:
        id === "venomflash" ? getReactionBonus(state.reactions.naturalPoisonDamage) : getControlReactionBonus(state),
      setup: hasReactionSetup(id) ? getReactionSetupStacks(state, id) : 1,
    })),
  };
}

export function getEnemyStatusChips(state: BattleSnapshot | null | undefined): StatusChip[] {
  if (!state) return [];
  const mitigationChips: StatusChip[] = [];
  for (const key of ENEMY_MITIGATION_DISPLAY_ORDER) {
    const value = state.enemyMitigation[key];
    if (value > 0)
      mitigationChips.push({
        id: key,
        value,
      });
  }
  const statusChips = withBuildup(
    state,
    "enemy",
    buildStatusChips(ENEMY_STATUS_DISPLAY_ORDER, state.enemyStatuses, state.enemyCC),
  );
  const pendingChips = buildPendingEnemyChips(state);
  const ccChips = [...buildActiveCcChips(state.enemyCC), ...buildCcImmunityChip(state.enemyCC)];
  return [...mitigationChips, ...statusChips, ...pendingChips, ...ccChips].map((chip) =>
    withReactionHints(state, chip),
  );
}
