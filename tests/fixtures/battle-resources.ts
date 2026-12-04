export function playerHealth(current: number, maximum = current) {
  return { playerHealth: current, playerMaxHealth: maximum };
}

export function enemyHealth(current: number, maximum = current) {
  return { enemyHealth: current, enemyMaxHealth: maximum };
}

export function manaPool(current: number, maximum = current) {
  return { mana: current, maxMana: maximum };
}
