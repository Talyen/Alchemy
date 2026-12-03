# Unique items

Current interaction reference for Unique Gear. [The Unique catalog](../src/lib/gear/unique-catalog.ts)
owns item names, base items, signatures, and supporting-affix selections;
[the affix catalog](../src/lib/gear/affix-catalog.ts) owns the displayed wording and
roll values. [ARMORY](./ARMORY.md#data-model) owns inventory, equipment, and
Collection rules.

## Affix contract

Every Unique has exactly one exclusive fixed signature and three fixed standard affixes at their respective Unique maximum. Unique and Astral ranges usually match, but Astral-only tuning can leave the Unique maximum higher. No item-generation RNG chooses or rolls a Unique's affixes. Crafting currencies
cannot modify Uniques; salvage uses the normal crafting and Homestead definitions.

Generation, inventory normalization, tooltips, and battle manifests use the same canonical affixes. Tooltip templates replace every occurrence of an affix value, including Saintfall's damage and healing. Existing owned items receive the corrected standard rolls without changing identity, ownership, or Collection discovery. A saved battle retains its captured manifest until normal live meta rebinding or a new battle. Several Uniques can share a base. Each can register its own portrait under its named definition. Earlier Uniques continue to use their base's Astral portrait.

All affix descriptions are period-free. Unique signatures may use line breaks to separate distinct effects within the same affix; the full description remains one localized message. The [typography validator](../src/lib/content-validation/validators-typography.ts) checks all affix templates; this reference does not maintain a second wording table.

## Combat semantics

Player-chosen card plays own card costs, returns, and Unique damage repeats. Companion actions, automatic plays, and delayed effects cannot spend player-chosen opportunities. Repeating damage does not play a second card, pay another cost, repeat utility effects, or schedule further Unique echoes.

Opportunities last until used or battle end unless the item says otherwise. Costs cannot fall below zero. Hand limits, seeded battle RNG, critical-hit rules, mitigation, and nearest-integer combat rounding remain in force. Battle-local readiness, spent allowances, card references, and delayed arrows survive current-format save/resume.

| Unique               | Mechanical rule                                                                                                                                                                                                                                                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Wardbreaker          | Once per player turn, an attack Purges the first active Armor → Block → Forge → Thorns → Burn Bonus → Freeze Bonus category. The whole category is removed. No Holy damage is added; an unsuccessful Purge does not spend the use.                                                                                                               |
| Dance of Blades      | A hero Dodge has a 25% chance to draw a random card from the deck and resolves its effects without paying Mana or putting it into the hand. It works with a full hand and uses normal post-play card placement. This automatic action does not consume player-chosen Unique allowances.                                                          |
| Bloodfire Signet     | Positive Burn/Bleed hits have a 20% chance to add equal stacks of the other status. Leech requires both Burn and Bleed before the hit; a newly applied or mirrored status cannot qualify the same hit. The mirrored stacks are an application, not another damage hit that recursively mirrors. Leech modifiers apply.                           |
| Rimeheart Locket     | Freeze damage grants Block only when starting without Block. Successful Freeze restores half the then-current Block only when starting with zero Mana, rounded normally and capped at maximum Mana; it does not increase Mana Crystals.                                                                                                          |
| Blackfletch          | Check Health after the Archery hit: strictly below 30% qualifies, exactly 30% does not. Consume Bleed and Poison using all remaining decay ticks, current damage modifiers, and per-tick rounding. Exclude future attacks and random stack growth; other detonations retain next-tick damage.                                                    |
| Solstice             | Burn plays draw Freeze from the current deck and vice versa; mixed cards choose one type with seeded RNG. Full hands queue the card with a fresh UID. Selection never refills from discard; no eligible card yields no draw. A successful draw that empties the pile still reshuffles discard immediately.                                       |
| Saintfall Plate      | Enemy-attack damage must take positive Block to zero. Each new depletion can trigger Holy retaliation and healing while the enemy survives; there is no once-per-turn allowance. Spending Block for a card is not an enemy-attack depletion.                                                                                                     |
| Golden Verdict       | Positive Holy damage adds Stun buildup. Each successful Stun completed by Holy damage steals the signature's Gold amount; a Stun completed by another damage type grants no Verdict Gold. Immunity blocks both the Stun and its reward.                                                                                                          |
| The Unclosing Wound  | Enemy Bleed halves after each tick instead of clearing after its next tick, eventually expiring. Blackfletch includes the remaining halved Bleed payments in its execution.                                                                                                                                                                      |
| Kingbreaker          | Add enemy Armor to Stun damage before Block absorption instead of subtracting Armor afterward. Other damage types retain their normal mitigation.                                                                                                                                                                                                |
| Everkeen             | Any positive Forge grant prepares one repeat of the next player-chosen Physical card's damage effects. Multiple grants do not accumulate repeats. Forge granted during a Unique damage repeat cannot prepare another repeat.                                                                                                                     |
| Red Harvest          | A positive Critical Physical damage packet detonates enemy Bleed after its own hit, using the normal next-tick detonation and clearing the stack. It shares Rupture's damage and status behavior; a fully absorbed Critical Hit does not detonate.                                                                                               |
| Oathkeeper           | Holy damage gains rounded half Forge, or a stronger applicable conversion, without stacking permissions. A damaging Holy attack grants 1 Block once across its packets. Player Forge is preserved.                                                                                                                                               |
| The Patient Edge     | Gain 1 Forge at the start of player turns 3, 6, 9, and so on, through the ordinary Forge gain owner. There is no spending or recovery queue.                                                                                                                                                                                                     |
| Viper’s Courtesy     | A hero Dodge prepares one successful Physical card hit to add Poison and Bleed follow-up hits, each based on half that hit's damage. Automatic plays do not spend the opportunity. Normal typed damage bonuses apply to the follow-up hits.                                                                                                      |
| The Lingering Bell   | A successful Stun retains 25% of the buildup that caused it. Retained buildup does not bypass the normal active-control or cooldown restrictions.                                                                                                                                                                                                |
| Huntsmaster’s Call   | Each damaging Archery Critical Hit draws one Companion card from the player's battle deck. The draw chooses an eligible Companion keyword card with battle RNG; if the draw pile is empty, it may reshuffle discard. A full hand queues the drawn card. No eligible card yields no draw, and an active Companion is not required.                |
| Wrenflight           | A player-chosen Archery card grants a fixed additional 10% Dodge until the next player turn. Further Archery cards do not increase the bonus. Each hero Dodge draws an available Archery card, respecting the hand limit.                                                                                                                        |
| The Returning Gale   | Each player-chosen Archery card queues its resolved damage effects for the next player turn. Repeats apply half damage through normal modifiers and defenses, exclude utility effects, and cannot queue more echoes.                                                                                                                             |
| The Final Spark      | Once per turn, a player-chosen Burn or Freeze card that spends positive Mana and empties the Mana pool repeats its damage effects. Block may cover a Mana shortfall through Winter’s Credit. Zero-cost cards do not qualify.                                                                                                                     |
| Laughing Guard       | Block does not halve between turns. Each hero Dodge spends half the Block present before on-Dodge grants and deals that amount as a Physical follow-up hit, using normal damage modifiers.                                                                                                                                                       |
| The Knight’s Answer  | An enemy attack must absorb positive damage with Block to prepare one free Physical card. The opportunity does not accumulate or increase mitigation. Spending Block on a card does not prepare it.                                                                                                                                              |
| The Returning Flight | At the next turn, recover the existing last Archery card played on the prior turn from discard or the refilled draw pile before ordinary draws. Its next play this turn receives a 1 Mana discount. If the next hand is full, queue the recovered card with its discount until a hand slot opens. Do not create cards or recover Consumed cards. |
| Threefold Grace      | Each positive Burn, Freeze, or Holy Health-damage packet caused by the player rolls the signature's 10% chance to restore 1 Mana, capped at maximum Mana. Card and Companion hits, follow-ups, reflected Holy damage, and Burn ticks qualify. Fully absorbed damage does not roll.                                                               |
| Bloodember Pendant   | Burn and Bleed each receive both types' flat and applicable conditional damage bonuses. Count shared bonuses once. Enemy resistances remain type-specific. First Blood’s bonus also applies to Burn while the enemy is not already Bleeding.                                                                                                     |
| Winter’s Credit      | For Freeze cards, pay available Mana first, then 3 Block per missing Mana. Reject the whole play if that combined payment cannot cover its full cost; other cards require Mana normally. Payment does not activate enemy-attack or Block-depletion rewards.                                                                                      |
| Serpent’s Eye        | Check for enemy Poison before each attack packet. Attacks against a Poisoned enemy bypass Armor and enemy Dodge, but retain Block and resistance checks.                                                                                                                                                                                         |
| Wildheart’s Favor    | Each hero Dodge prepares one free Nature card whose damage hits all critically hit. Further Dodges do not accumulate uses; automatic plays do not spend it.                                                                                                                                                                                      |
| The Golden Crucible  | Each positive combat Gold award grants 1 Forge through the ordinary gain owner, including gain bonuses and Smithguard. Holy damage gains rounded half Forge, or a stronger applicable conversion, without stacking permissions. Gold and Forge are preserved.                                                                                    |

| Blood Channel | Add 25% of the enemy's current Bleed to each Physical card attack before damage multipliers. A later hit reads the new stack after any detonation. |
| Flashwick | Burn damage from a Consume card bypasses all enemy Block, including any replay of that damage. Pooled damage checks the type that actually resolves. |
| Cold Kiln | Against an already Burning enemy, add half the absorbed Freeze attack to its usual buildup. Normal control restrictions apply. A Freeze triggered through Block can complete prepared Frostfire. |
| Breachcall | While a Companion is summoned, an Archery hit removes two enemy Block per point of damage absorbed. An odd Block remainder absorbs the last point. Remaining attack damage uses ordinary mitigation. |
| Shatterbell | A Stun card attack on contact spends rounded half the current Freeze buildup and adds that amount to the same attack. Block can absorb the attack. Dodge preserves the buildup. |
| Book of Offerings | Ordinary Wish uses one ordinary slot for a Consume card if none was selected and one is eligible. The guaranteed undiscovered card, total choice count, and Companion-only Wish eligibility are preserved. |
| Stillwater Bastion | Protect up to 2 Block per unspent Mana, including overflow, then apply ordinary decay to the remainder. Use the strongest applicable retention. Retention triggers no Block gain. |
| Last Word | Check the playable hand at commitment, before queued draws. The sole Archery card gets 50% more damage for that play and its immediate repeats. A Returning Gale echo resolves on the next turn as its own attack. |
| Briarjack | Add rounded half the player's current Armor to the existing Thorns retaliation packet before ordinary Thorns expenditure and riders. |
| Hushweave | Genuine Consume cards in the exhausted pile each add 2 percentage points of Dodge before the usual cap. Ordinary Companion summons do not count. |
| Kilnplate | While Forge is positive, Armor is 50% stronger against incoming Physical attacks. Stun uses ordinary Armor and the signature does not grant resources. |
| Heartglass Plate | At full Health before each Burn, Bleed, or Poison tick, use the stronger of half current Armor and existing protection. Direct attacks use ordinary mitigation. |
| Blood Hunger | Below half Health, add 25% damage when the attack already has guaranteed Leech. Eligibility precedes damage and healing, and Hollow Frame prevents the bonus. Chance-based Leech resolved after damage does not qualify. |
| Borrowed Time | When Freeze causes the enemy to skip its action, include 1 extra Mana in the ordinary next-turn refill. Each actual Frozen skip qualifies, including extended Freeze. Haste and Stun do not qualify. |
| Venombriar | Add 25% of present Thorns to Poison card attacks before damage multipliers. Existing Poison ticks and detonation formulas are unchanged. |
| The Gilded Seal | Positive combat Gold readies one Holy Critical Hit. Further Gold refreshes the same charge. Dodge or full mitigation preserves it. A qualifying hit uses the Seal before independent critical preparations and can earn Gold to ready it again. |

Returning Flight consumes the recovered card’s discount on its next play, even
when another effect waives that play’s Mana cost.

The Unclosing Wound retains the remaining Bleed Leech stacks after each halved
tick. Rimeheart checks pre-hit Block when deciding whether Freeze damage grants
Block. The Final Spark requires a card with damage effects; Smelling Salts does
not spend its repeat opportunity.

Wardbreaker resolves its Purge and any Purge retaliation before calculating the
triggering hit's mitigation. Removed Armor and Block cannot absorb that hit;
Dodge preserves the Purge opportunity.

## Verification ownership

[Catalog tests](../tests/lib/gear/unique-catalog.test.ts) protect canonical rolls,
repair, restrictions and salvage; [shared validation](../src/lib/content-validation/validators-gear.ts)
protects base coverage, exclusive signatures, supporting affixes and art. The
catalog prose check keeps authored signature magnitudes aligned with tuning.
[Battle units](../tests/lib/battle/) protect triggers, costs, repeats, delayed
opportunities and current-save persistence. Missing fields follow
[save defaults](../src/features/alchemy/shared/storage/MIGRATIONS.md#defaults-and-resume-normalization).
