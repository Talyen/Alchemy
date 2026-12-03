# Unique Gear Expansion

This batch adds 16 named Uniques to existing bases. Give each its own artwork
and one signature with three fixed supporting affixes. Verify the strongest
combinations before locking the draft magnitudes.

## Approved Signatures

| Name               | Base item      | Signature                                                                                   |
| ------------------ | -------------- | ------------------------------------------------------------------------------------------- |
| Blood Channel      | Double Axe     | Physical attacks deal additional damage equal to 25% of the enemy’s Bleed                   |
| Flashwick          | Wand           | Burn attacks from Consume cards ignore Block                                                |
| Cold Kiln          | Staff          | Against Burning enemies, half the Freeze damage absorbed by Block still adds Freeze buildup |
| Breachcall         | Crossbow       | While you have a Companion, Archery deals double damage to enemy Block                      |
| Shatterbell        | Mace           | Stun attacks convert half the enemy’s Freeze buildup into additional Stun damage            |
| Book of Offerings  | Spellbook      | Wish always includes a Consume card when one is available                                   |
| Stillwater Bastion | Kite Shield    | Each unspent Mana preserves 2 Block between turns                                           |
| Last Word          | Quiver         | Archery cards deal 50% more damage if you have no other Archery cards in hand               |
| Briarjack          | Leather Armor  | Thorns deal additional damage equal to half your Armor                                      |
| Hushweave          | Leather Armor  | Increases Dodge chance by 2% for each card you’ve Consumed this combat                      |
| Kilnplate          | Plate Armor    | While you have Forge, Armor reduces 50% more Physical damage                                |
| Heartglass Plate   | Plate Armor    | At full Health, half your Armor mitigates Burn, Bleed, and Poison damage over time          |
| Blood Hunger       | Ruby Amulet    | While below half Health, your attacks with Leech deal 25% more damage                       |
| Borrowed Time      | Sapphire Ring  | If the enemy skips a turn while Frozen, start your next turn with 1 extra Mana              |
| Venombriar         | Emerald Amulet | Poison attacks deal additional damage equal to 25% of your Thorns                           |
| The Gilded Seal    | Topaz Ring     | After you gain Gold in combat, your next Holy attack is guaranteed to Critically Hit        |

## Testing and Balance

| Unique             | Cases to exercise                                                                                                                                                                                                                                                                   |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blood Channel      | Use the Bleed present before each hit. Check multi-hit attacks with Rupture and the preview after a hit detonates Bleed. Existing Bleed and pending Leech stay with their normal owners.                                                                                            |
| Flashwick          | Check Meteor and Astral Arrow when the resolved type is Burn or another element. Repeat the card's damage with The Final Spark. Leave enemy Block available for other hits.                                                                                                         |
| Cold Kiln          | Cover partial and full Block, Dodge, resistance, and control immunity. A fully Blocked hit can complete a Freeze and trigger prepared Frostfire. Measure this burst against a high-Block boss.                                                                                      |
| Breachcall         | Compare a summoned Companion and an empty Companion slot. Double damage spent against Block only. Check odd Block totals, leftover damage, and interactions with Block bypass, Shatter, and Piercing Shot.                                                                          |
| Shatterbell        | Spend buildup on contact, including when Block absorbs the hit. Dodge preserves it. Use the same amount for the spend and the bonus, including odd stacks and repeated hits.                                                                                                        |
| Book of Offerings  | Use one ordinary choice for the Consume card. Keep seeded selection and the undiscovered-card guarantee. Preserve Companion-only eligibility and ordinary offers when no eligible Consume card exists. Exercise Wishing Potion and Mana Berries with Fleeting and Mana from Heaven. |
| Stillwater Bastion | Check retained Block with zero, partial, full, and overflow Mana. Use the strongest applicable retention with Deepwell and full-retention effects. Check Ironbriar, Briarward, and Ironwood Buckler for legitimate reactions without issuing a Block grant.                         |
| Last Word          | Snapshot the hand on committed play before removing the card or resolving its draws. Compare one and several Archery cards, a full hand with pending cards, and repeated damage. Fleeting and Consume rewards keep their existing eligibility.                                      |
| Briarjack          | Use Armor present at retaliation. Compare armor-heavy decks and Briarplate and Spitebloom interactions. Spend Thorns normally and resolve the existing return hit once.                                                                                                             |
| Hushweave          | Count genuine Consume cards, excluding ordinary Companion summons. Verify save and resume, the player Dodge cap, and frequent existing Dodge reactions in a Consume deck.                                                                                                           |
| Kilnplate          | Compare Physical and Stun hits with and without Forge. Use the existing Armor and mitigation order without creating Armor, Forge, or Block awards. Stress a high-Armor build against a Physical enemy.                                                                              |
| Heartglass Plate   | Check actual Health before each status tick, including a Burn tick that drops the hero below full. Use the strongest Armor protection with Elemental Ward and Thick Hide. Enemy attack packets keep their own mitigation.                                                           |
| Blood Hunger       | Determine Leech eligibility before damage. Check below half, exactly half, and a hit that heals the hero above half. Chance-based Leech cannot retroactively boost damage. Check Sanguine Overflow and Hollow Frame.                                                                |
| Borrowed Time      | Apply the bonus in the ordinary Mana refill after the enemy actually skips its action while Frozen. Check Haste, enemy defeat during the handoff, Stun, and additional Frozen turns from Frozen Pocketwatch.                                                                        |
| Venombriar         | Add the bonus to Poison attacks, then run the usual buildup and Caustic reactions. Check damage-over-time and remaining-tick detonation projections separately.                                                                                                                     |
| The Gilded Seal    | Keep one refreshable charge. Dodge and fully absorbed hits preserve it. Check Tithe, Gold gained during a Holy action, and simultaneous guaranteed Critical Hit effects such as Hawk Eye.                                                                                           |

Start the first balance pass with Last Word, Stillwater Bastion, and Cold Kiln.
Compare early and late runs and check card previews against actual damage and
costs. Preserve the existing feedback for the resolved hit, damage type, Block
loss, status change, or Mana refill. Skip recurring signature-name notices.
Watch for extra ordinary Frostfire and Dodge feedback under typical play.

## Gear and Artwork Verification

- Allow several named Uniques to share a base. Keep ownership and discovery
  keyed by the named definition. Exercise same-base items across inventories,
  saves, Collection, salvage, rewards, and shop shelves. A single offer or shelf
  still reserves one entry per Unique base. Compare availability and discovery
  pacing as players accumulate Uniques.
- Register selected artwork by Unique definition ID. Check all pieces beside
  existing Gear in Armory and Collection at the full portrait and thumbnail
  sizes. The object should read with the title covered. Use the
  [Gear illustration prompt](../WORKFLOWS-ASSETS.md#gear-equipment--weapons) and
  [visual review](../UI_VISUAL_REVIEW.md).
- Keep the final signatures period-free and localize the finalized text in all
  shipped languages. Exercise translated inspection and existing saves before
  integration. The [current Unique reference](../UNIQUE_ITEMS.md) owns live
  behavior once these items land.

## Initial QA and Balance Results

The first matched screen used two bosses, two play policies, and early and late
class decks. It ran 96 fights per signature and 96 with the same supporting
affixes and the signature disabled. All fights finished within the 30-turn budget.
Wins were common in both groups, so the priority follow-up used three bosses,
a reduced loadout and higher incoming damage. Each row below had 576 fights
per condition, split evenly between early and late.

| Unique             | Wins with signature disabled | Wins with signature enabled | Follow-up evidence                                                                                                                        |
| ------------------ | ---------------------------: | --------------------------: | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Last Word          |                          406 |                         441 | Late wins went from 118 to 153 of 288. Early wins held at 288 and mean turns fell from 6.32 to 5.57. Retest with dedicated Archery decks. |
| Hushweave          |                          286 |                         318 | Late wins went from 2 to 31 of 288. The same late scenario with 1% per Consume won 9. Retest repeated Dodge rewards in human play.        |
| Stillwater Bastion |                          461 |                         462 | The stock play policies rarely leave Mana available to preserve Block. The directed tests exercise its full retention range.              |
| Cold Kiln          |                          388 |                         388 | A directed fully Blocked hit triggers one prepared Frostfire. Priority fights included Block-heavy bosses.                                |

These screens isolate signatures with fixed supporting affixes and authored
game content. Targeted builds and human play remain the evidence needed to
tune magnitudes. The approved signature values remain in use.

The loot report sampled 1,000 runs per cell across 24 route and progression
combinations. With no account difficulty clear, the mean Campaign route showed
1.90 Unique options for a fresh collection and 1.88 for a nearly complete
collection. Labyrinth showed 1.96 and 1.82. The measurements count offers
before player selection. A seeded Armory review equipped and salvaged
Hushweave, preserved Briarjack and both discoveries, and awarded the ordinary
Unique salvage materials. All 16 portraits rendered in Collection at native
3:4, beside earlier Astral-derived Unique art. English and Japanese Armory
inspections showed the localized signature and supporting affixes.
