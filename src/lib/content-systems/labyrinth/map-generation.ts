import { isLootEligible } from "@/lib/loot";
import { pickRandom, rngInt, shuffleInPlace } from "@/lib/rng";
import { enemiesByType, enemyById, type BattleCard, type EnemyType } from "@/lib/game-data";

import type { LabyrinthFloor, LabyrinthGridPosition, LabyrinthMap, LabyrinthNode, LabyrinthNodeType } from "../types";
import { LABYRINTH_SUPPORT_TYPES, labyrinthFloorId, labyrinthNodeId } from "./data";
import { LABYRINTH_GRID, gridKey, labyrinthGridPositions, neighboringGridKeys } from "./grid";
import { createEnemyModifierPicker, createRewardModifierPicker } from "./modifiers";
import { canDescendFromLabyrinthNode } from "./map-state";

export { canEnterLabyrinthNode } from "./map-state";

const COMBAT_NODE_TYPES = new Set<LabyrinthNodeType>(["combat", "elite", "boss"]);

const WEIGHTED_NODE_TYPES: readonly LabyrinthNodeType[] = [
  "combat",
  "combat",
  "elite",
  "mystery",
  "rest",
  "corruption",
  "transmutation",
  "shop",
  "alchemist",
  "trinket-shop",
  "equipment-shop",
];

function pickEnemyId(type: EnemyType, used: ReadonlySet<string>, rng: () => number): string | undefined {
  const pool = enemiesByType[type];
  const preferred = used.size ? pool.filter((enemy) => !used.has(enemy.id)) : pool;
  const candidates = preferred.length > 0 ? preferred : pool;
  return pickRandom(candidates, rng)?.id;
}

function availableNodeType(type: LabyrinthNodeType, trinketEligible: boolean): LabyrinthNodeType {
  return type === "trinket-shop" && !trinketEligible ? "equipment-shop" : type;
}

function plannedTypes(count: number, rng: () => number, lootDepth: number): LabyrinthNodeType[] {
  const trinketEligible = isLootEligible("trinket", lootDepth);
  const eligibleSupports = LABYRINTH_SUPPORT_TYPES.filter((type) => type !== "trinket-shop" || trinketEligible);
  const support = shuffleInPlace(eligibleSupports, rng);
  const middle: LabyrinthNodeType[] = support.slice(0, Math.min(3, count - 2));
  while (middle.length < count - 2) {
    const next = availableNodeType(pickRandom(WEIGHTED_NODE_TYPES, rng) ?? "combat", trinketEligible);
    if (LABYRINTH_SUPPORT_TYPES.includes(next as (typeof LABYRINTH_SUPPORT_TYPES)[number]) && middle.includes(next)) {
      middle.push("combat");
    } else {
      middle.push(next);
    }
  }
  return ["entrance", ...shuffleInPlace(middle, rng), "boss"];
}

export function orderTypesForPositions(
  types: readonly LabyrinthNodeType[],
  positions: readonly LabyrinthGridPosition[],
  rng: () => number,
): LabyrinthNodeType[] {
  if (types.length !== positions.length || types.length <= 3) return [...types];
  const indexByKey = new Map<string, number>();
  positions.forEach((position, index) => indexByKey.set(gridKey(position), index));
  const neighbors = positions.map((position) => {
    const list: number[] = [];
    for (const key of neighboringGridKeys(position)) {
      const neighbor = indexByKey.get(key);
      if (neighbor !== undefined) list.push(neighbor);
    }
    return list;
  });
  const seated = [...types];
  const interiorSlots: number[] = [];
  for (let index = 1; index < types.length - 1; index++) interiorSlots.push(index);
  const slots = shuffleInPlace(interiorSlots, rng);
  function conflictsAt(index: number): number {
    let count = 0;
    for (const other of neighbors[index] ?? []) {
      if (seated[other] === seated[index]) count += 1;
    }
    return count;
  }
  let improved = true;
  while (improved) {
    improved = false;
    for (let index = 0; index < slots.length; index += 1) {
      const first = slots[index]!;
      let firstConflicts = conflictsAt(first);
      for (let next = index + 1; next < slots.length; next += 1) {
        const second = slots[next]!;
        if (seated[first] === seated[second]) continue;
        const firstType = seated[first];
        const secondType = seated[second];
        if (firstType === undefined || secondType === undefined) continue;
        const before = firstConflicts + conflictsAt(second);
        if (before === 0) continue;
        seated[first] = secondType;
        seated[second] = firstType;
        const swappedFirstConflicts = conflictsAt(first);
        if (swappedFirstConflicts + conflictsAt(second) < before) {
          firstConflicts = swappedFirstConflicts;
          improved = true;
        } else {
          seated[first] = firstType;
          seated[second] = secondType;
        }
      }
    }
  }
  return seated;
}

function makeNode(input: {
  id: string;
  type: LabyrinthNodeType;
  floor: number;
  gridPosition: LabyrinthNode["gridPosition"];
  rng: () => number;
  enemyId?: string;
  lootDepth: number;
  pickRewardModifier: ReturnType<typeof createRewardModifierPicker>;
  pickEnemyModifier: ReturnType<typeof createEnemyModifierPicker>;
}): LabyrinthNode {
  const type = availableNodeType(input.type, isLootEligible("trinket", input.lootDepth));
  const combatType = type === "combat" || type === "elite" || type === "boss" ? type : null;
  const node: LabyrinthNode = {
    id: input.id,
    type,
    floor: input.floor,
    gridPosition: input.gridPosition,
    modifiers: combatType
      ? input.pickEnemyModifier(
          combatType,
          input.rng,
          input.enemyId ? (enemyById[input.enemyId]?.traits.map((trait) => trait.id) ?? []) : [],
        )
      : [],
    rewardModifiers: input.pickRewardModifier(input.rng, type, input.lootDepth),
    cleared: type === "entrance",
  };
  if (input.enemyId) node.enemyId = input.enemyId;
  return node;
}

function generateFloorPositions(rng: () => number): LabyrinthGridPosition[] {
  const entrance = { row: 0, col: rngInt(rng, LABYRINTH_GRID.columns) };
  const eligibleColumns: number[] = [];
  for (let col = 0; col < LABYRINTH_GRID.columns; col++) {
    if (Math.abs(col - entrance.col) >= LABYRINTH_GRID.minimumBossColumnDistance) eligibleColumns.push(col);
  }
  const boss = {
    row: LABYRINTH_GRID.rows - 1,
    col: pickRandom(eligibleColumns, rng) ?? 0,
  };
  const middle = labyrinthGridPositions().filter(
    (position) =>
      !(position.row === entrance.row && position.col === entrance.col) &&
      !(position.row === boss.row && position.col === boss.col),
  );
  return [entrance, ...middle, boss];
}

function generateFloor(
  depth: number,
  rng: () => number,
  usedEnemies: ReadonlySet<string>,
  completedRooms = 0,
  deck?: readonly BattleCard[],
): { floor: LabyrinthFloor; nodes: LabyrinthNode[]; entryId: string } {
  const positions = generateFloorPositions(rng);
  const origin = positions[0] ?? { row: 0, col: 0 };
  const lootDepthAt = (position: LabyrinthGridPosition) =>
    completedRooms + Math.abs(position.row - origin.row) + Math.abs(position.col - origin.col);
  let maximumRoomDepth = -Infinity;
  for (let index = 1; index < positions.length - 1; index++) {
    maximumRoomDepth = Math.max(maximumRoomDepth, lootDepthAt(positions[index]!));
  }
  const types = orderTypesForPositions(plannedTypes(positions.length, rng, maximumRoomDepth), positions, rng);
  const trinketShopIndex = types.indexOf("trinket-shop");
  if (trinketShopIndex >= 0 && !isLootEligible("trinket", lootDepthAt(positions[trinketShopIndex]!))) {
    const eligibleSlots: number[] = [];
    for (let index = 1; index < positions.length - 1; index++) {
      if (isLootEligible("trinket", lootDepthAt(positions[index]!))) eligibleSlots.push(index);
    }
    const slot = pickRandom(eligibleSlots, rng);
    if (slot !== undefined) [types[trinketShopIndex], types[slot]] = [types[slot]!, types[trinketShopIndex]!];
    else types[trinketShopIndex] = "equipment-shop";
  }
  const used = new Set(usedEnemies);
  const pickRewardModifier = createRewardModifierPicker(deck);
  const pickEnemyModifier = createEnemyModifierPicker();
  const nodes = types.map((type, index) => {
    const enemyType: EnemyType = type === "boss" ? "boss" : type === "elite" ? "elite" : "normal";
    const enemyId = COMBAT_NODE_TYPES.has(type) ? pickEnemyId(enemyType, used, rng) : undefined;
    if (enemyId) used.add(enemyId);
    const gridPos = positions[index] ?? origin;
    return makeNode({
      id: labyrinthNodeId(depth, index),
      type,
      floor: depth,
      gridPosition: gridPos,
      lootDepth: lootDepthAt(gridPos),
      rng,
      pickRewardModifier,
      pickEnemyModifier,
      ...(enemyId ? { enemyId } : {}),
    });
  });
  const entryId = nodes[0]?.id ?? labyrinthNodeId(depth, 0);
  return {
    floor: { id: labyrinthFloorId(depth), depth, nodeIds: nodes.map((node) => node.id) },
    nodes,
    entryId,
  };
}

export function generateLabyrinthMap(rng: () => number, deck?: readonly BattleCard[]): LabyrinthMap {
  const first = generateFloor(1, rng, new Set(), 0, deck);
  return {
    currentFloor: 1,
    currentNodeId: first.entryId,
    floors: [first.floor],
    nodes: Object.fromEntries(first.nodes.map((node) => [node.id, node])),
  };
}

export function expandBeyondBoss(
  map: LabyrinthMap,
  bossId: string,
  rng: () => number,
  deck?: readonly BattleCard[],
): LabyrinthMap {
  if (!canDescendFromLabyrinthNode(map, bossId)) return map;

  const depth = map.currentFloor + 1;
  const nextFloor = map.floors.find((floor) => floor.depth === depth);
  if (nextFloor) {
    for (const id of nextFloor.nodeIds) {
      const node = map.nodes[id];
      if (node?.type === "entrance") return { ...map, currentFloor: depth, currentNodeId: node.id };
    }
    return map;
  }

  const usedEnemies = new Set<string>();
  let clearedRooms = 0;
  for (const node of Object.values(map.nodes)) {
    if (node.enemyId) usedEnemies.add(node.enemyId);
    if (node.cleared && node.type !== "entrance") clearedRooms++;
  }
  const generated = generateFloor(depth, rng, usedEnemies, clearedRooms, deck);
  return {
    ...map,
    floors: [...map.floors, generated.floor],
    nodes: { ...map.nodes, ...Object.fromEntries(generated.nodes.map((node) => [node.id, node])) },
    currentFloor: depth,
    currentNodeId: generated.entryId,
  };
}
