# Alchemy — Game rules

Canonical owner for game rules, content-system behavior, and shared domain terms. Coding rules: [AGENTS.md](../AGENTS.md). Run state: [ARCHITECTURE.md](./ARCHITECTURE.md). How-to checklists: [WORKFLOWS.md](./WORKFLOWS.md). Command catalog: [COMMANDS.md](./COMMANDS.md).

## Guide index

- [Every player action receives feedback](./UI.md#every-player-action-receives-feedback) governs gameplay presentation: communicate accepted, rejected, and ineffective actions while keeping resolution independent of animation and sound.
- [Combat rules](#battle-implementation-rules) and [engine invariants](#engine-invariants).
- [Shared healing](#healing-and-leech), [resource rewards](#armor-forge-and-gold), and [triggered hits](#triggered-and-copied-damage).
- [Talent rules](./TALENT_RULES.md): progression and talent-specific action/event eligibility.
- [Unique items](./UNIQUE_ITEMS.md): signature effects and combat exceptions.
- [Corruption altars](#corruption-altars).
- [Shops](#shops), [brewing and Transmutation](#brewing-and-transmutation), and [universal reactions](#universal-reactions).
- [Modes, saved runs, and Labyrinth exploration](#content-systems).
- [Terminology](./GLOSSARY.md#domain-glossary).

## Battle Implementation Rules

Operational rules for `src/lib/battle/` that deviate from typical CCG assumptions. Term definitions: [Domain Glossary](./GLOSSARY.md#domain-glossary). Tests: `tests/lib/battle/`.

Combat feedback retains displayed amounts separately from optional resolved
`healthLost` and `absorbedDamage` packet facts. Audio uses those facts for cue
strength; they do not feed combat calculations. Direct and periodic packets remain
separate when text events merge. Health costs and stripped Block are non-impact
feedback. See [audio selection](./AUDIO.md#battle-sound-focus).

### Direct player hit resolution

`player-hit-core.ts` names the source of each direct player-to-enemy hit. `hit-resolution.ts`
owns card, reflection, and purge sequencing. `card-hit-reactions.ts` owns intrinsic
card reactions, while `elemental-hit-reactions.ts` owns Holy and Nature rewards;
`follow-up-hit-resolution.ts` is the lower resolution tier, also used by Wish and
defensive reactions. That dependency direction
keeps shallow hits from importing their parent card/Wish orchestration. Calculation and
intrinsic statuses remain in their existing lower-level owners.

The table describes the current hit recipes. “Intrinsic” means
`applyDamageStatuses`, including its existing status-triggered reactions, not just
adding a status stack. Thresholds and once-only kill rewards use `applyHitEpilogue`.

| Source                            | Amount and mitigation                                                                                                                                        | Reactions and closing order                                                                                                                                                                                                                             |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Card attack (including Companion) | Attack orchestration calculates bonuses, pacing, critical strikes, Block and Armor once before requesting the hit. Dodge precedes next-hit flag consumption. | Capture eligibility before purge; apply Health damage; preserve Forge; decay Armor; intrinsic/conversion reactions; Leech/frozen reactions; Archery reactions; Holy/Nature rewards; damage text; frozen Physical Forge payout; thresholds/kill rewards. |
| Player follow-up                  | Card-style numeric bonuses, pacing, critical strikes and mitigation, with no real card metadata.                                                             | Health; Armor decay; intrinsic statuses; damage text; thresholds/kill rewards; Nature Gold/mana refunds, Holy Oathkeeper Block/Faith Barrier/Brass Censer, or Burn Forge payout after Health loss. No card conversion recipe or Forge spending.         |
| Fixed talent hit                  | Pace its fixed amount, apply enemy multiplier and round, then Block and Physical/Stun Armor. No offensive card bonuses or critical strike.                   | Stop if no damage remains; otherwise Health, Armor decay, intrinsic statuses, text, thresholds/kill rewards, then Holy Faith Barrier/Block/Tithe, Nature refunds, or Burn Forge payout.                                                                 |
| Derived talent hit                | Round its already-paced amount and apply only the enemy trait multiplier, then round and mitigate as above.                                                  | Same shallow talent recipe. Do not apply pacing or offensive bonuses again.                                                                                                                                                                             |
| Reflected Holy                    | Block lost × saved reflection percentage × Holy trait multiplier, rounded, then enemy Block.                                                                 | Health, Armor decay, damage text, intrinsic statuses, Holy reactions including Wish and excluding card-hit Leech, then thresholds/kill rewards using pre-damage statuses. No Forge spending.                                                            |
| Attack purge                      | Wardbreaker tries the first eligible benefit in [Purge order](#purge-and-cleansing) once per player turn.                                                    | Removing a benefit spends the use before Purge Gear rewards resolve. A Dodge or finding no benefit preserves the use.                                                                                                                                   |

`HitFacts` keeps reaction eligibility, pre-hit Health, resolved damage, actual Health
lost, and the lethal transition together. Eligibility may precede purge while the
Health facts follow it. Status buildup and many rewards use resolved damage; Poison
Leech caps against pre-hit Health, and the Companion damage callback uses actual
Health lost before threshold healing. Never substitute the final Health difference
for those facts.

All chance checks retain their execution order in the seeded world stream. Only
card-style attacks roll for [critical hits](#hit-resolution-and-pacing). Intrinsic status reactions
and source-specific rewards can draw RNG, and nested hits finish depth-first before
the parent resumes. Do not eagerly roll disabled reactions or move rolls across
zero-damage/death cutoffs. Non-card Holy Wishes have no source card to exclude;
card-origin Wishes exclude the real originating card.

### Turn order and resources

- **1-on-1 targeting** — one enemy per battle; attacks/debuffs go to the enemy, blocks/heals/buffs to player/companions; no target selectors.
- **Turn order** — End-of-turn rewards resolve first. On an ordinary handoff, the hero’s status damage ticks and the hand is discarded. The enemy starts its turn, ticks its statuses, resolves turn-start traits, takes or skips its action, then regenerates. If combat continues, the next player turn begins.
- **Mana** — resets to `maxMana` each turn before applicable turn-start bonuses. Wellspring adds 1 when the player ended the previous turn with unspent Mana, regardless of the amount left.
- **Companions** — An active Companion acts before the opening hand is drawn. On later player turns, including extra turns, it acts after turn-start effects if combat continues and the hero can act. Companions are invulnerable and persist through combat. For summon card destinations, see [Consume, exhaustion, and repeats](#consume-exhaustion-and-repeats).
- **Opening and turn draws** — Ecosystem draws one eligible Nature card before the opening hand. On a live battle start, the game commits the opening four cards and any bonus draws before animating them. Later turns draw four. Ending the player turn discards the hand. Cards received during the enemy phase stay in hand for the next turn. A terminal opening or turn-end effect stops the next draw or discard phase.
- **Reshuffles** — Drawing the last card immediately refills the draw pile from eligible discard, even on the final requested draw. Discarding into an empty draw pile also triggers a refill. Cards reserved by an open or queued Rekindle choice stay in discard. If every discard is reserved, the draw pile stays empty. Consumed cards stay out of play for the battle.
- **Hand Overflow** — The hand holds seven cards. Ordinary draws, keyword draws, and cards granted to a full hand join the same queue. The oldest cards enter first as slots open, ahead of new arrivals. Queued cards keep their identities through turn changes and save/resume and stay outside the reshuffle.
- **Emergency Wish** — During a live player turn, an eligible draw opens the standard Wish choices if the hand, overflow queue, draw pile, and discard are all empty and no card choice is open. Opening draws, turn-start draws, and draws from eligible card effects and rewards use this rule. It can trigger again after the chosen card leaves play.
- **Block** — On an ordinary handoff, enemy Block decays at enemy turn start and hero Block at the next player turn start, even if crowd control skips the enemy action. Ordinary decay halves the remaining Block.
- **Haste** — At turn end, spend one stack to start another player turn. Discard the hand, advance the player turn counter, reset once-per-turn effects, draw and refill Mana as usual. Both sides keep their Block through this handoff. Scheduled Burn, Poison, and Bleed ticks on both sides wait for the next enemy phase.

On later player turns, queued card effects resolve after the draw and Mana refill.
Slow Fuse fires on a Haste turn. If a queued card schedules another turn-start effect,
the new effect first fires on the following player turn. Archery echoes and
turn-start Gear healing follow the queued cards. Poison Trap stays armed across Haste and springs before the first
damaging effect of the next enemy turn. It expires if that turn passes without
an attack.

### Persistent Forge

Forge adds 1 damage per stack to Physical and Stun attacks for both sides. Companion attacks use the hero’s Forge. Stacks persist through hits, Block and Dodge. Forge Armor spends 1 Forge as its card cost. A Purge that selects Forge removes the whole stack.

For hero and Companion attacks, calculate the Forge bonus from the resolved damage type and round it before attack multipliers. Expert Blacksmith increases the Physical contribution. Burn, Bleed and Holy use the strongest applicable Talent, Homestead or Gear conversion. Bloodember Pendant shares the higher Burn or Bleed conversion across both types. Block- and Armor-based attacks add the applicable Forge bonus to their resource amount. An explicit Forge percentage replaces the usual conversion. Burning Blade, for example, adds rounded half of the wielder’s current Forge to its base Burn damage.

Icebreaker, Emberforged, Sunder and Oathkeeper trigger at most once per eligible attack action across its hits. The Sunder Talent removes Armor equal to rounded half the Forge held before a damaging Physical hit. Vanguard’s Crest and Obsidian Hammer have per-turn limits that persist across reloads. See [Forge gains](#armor-forge-and-gold) and [Unique item effects](./UNIQUE_ITEMS.md#combat-semantics).

### Companion Bond

Discover a Companion’s summon card to unlock bonding at the Homestead. Each Companion starts at Bond 0. Its three upgrades cost 10, 20, and 30 Food in order.

Bond 0 preserves the baseline. Damage, healing, Gold, and Scarab Block gain +1 per Bond level. Wolf deals one randomly selected Bleed or Physical hit each time it acts. Bond increases the damage. Fox deals one randomly selected Stun or Bleed hit each turn, with its damage scaling by Bond. Mana Moth and Library Owl retain their guaranteed baseline and gain a 25%/50%/75% chance of one extra Mana/card at Bond I/II/III. Will-o’-Wisp keeps cleansing one status and additionally heals 1/2/3 Health. Summon cards, the active Companion panel, and battle card inspection share the combat owner’s Companion-specific scaling, including Bond, Gear, Mana Crystal, and conditional damage bonuses. Collection descriptions retain their noncombat context.

- **Companion damage rewards** — Predator's Instinct doubles damage only strictly below 30% enemy Health, comparing against the unrounded threshold. Companion damage rewards use Health lost to its damage packets before enemy healing reactions; Second Wind cannot cancel those rewards, and utility actions cannot earn them through unrelated damage reactions.
- **Companion card perks** — Whistle and Hunter's Bond use the card's Companion keyword, including Pack Tactics. Whistle makes the active Companion act after all effects of the card finish, including a newly summoned Companion. Whistle occurs once per card play, including automatic plays, never again for repeated or scheduled effects. Hunter's Bond draws only for the first Companion card played each turn. Both `getCardKeywords` and `cardHasKeyword` use the full content keywords, including utility effects.
- **Pack Tactics** — makes the active Companion act twice, including utility actions. Without an active Companion, it opens a normal Wish whose options are restricted to Companion summon cards. The chosen card enters the hand. Ordinary Companion bonuses and reaction cutoffs apply, and card-play rewards occur once.
- **Wishing Potion** — costs 1 Mana and Consumes to Wish twice from the ordinary card pool, excluding the originating card as usual. It has no additional draw. Both Wishes trigger normal Wish bonuses; chosen cards enter the hand or its pending queue. Mixing and distilling can increase the Wish count.

### Enemy abilities and traits

#### Repertoire and resolution

- **Native Traits** — every enemy has exactly one positive and one negative native Trait, in that order; encounter modifiers are additional. Damage vulnerabilities are 30%. Hollow Frame prevents player Leech and its rewards. Pilfer steals up to 1 existing player Block before each direct attack hit, including Dodged hits. Snap Shut grants 1 Block after each landed hit. Soul Harvest independently chooses Purge or Leech below half Health for each hit. Contagion heals for positive Poison packets against the hero, including blocked, resisted, periodic and typed self-damage packets, while combat continues. Native traits refresh from the current catalog on resume. Mimic doubles its victory Gold by enemy identity, outside its trait slots.
- **Cracked Halo** — the second landed card or Companion attack hit each player turn gains 2 damage before Block and Armor. Fully Blocked hits count; Dodged hits, damage-over-time ticks, and follow-up damage do not. The count resets at the start of the next player turn and persists when a battle is saved.
- **Repertoire** — each enemy has three distinct card IDs from the hero offer pool in `abilityIds`. `getEnemyAbilities` resolves the same card definitions used by heroes. The supported subset is validated recursively by `isEnemyAbilityCard`; unsupported card effects, Consume, and hero resource systems cannot silently fizzle on enemies.
- **Selection** — `processEnemyAbility` uniformly selects one available card using world RNG, excluding `lastEnemyAbilityId`. The opening choice uses all three. Haste and crowd-control skips do not select cards or advance history. Recheck enemy crowd control after status ticks and turn-start traits, so Stun from either phase skips the upcoming ability without ticking statuses twice. If combat ends during a turn-start trait, no ability is selected or reported. Inspection never consumes RNG and does not reveal an upcoming action.
- **Skipped enemy turns** — Stun and Freeze skip ability selection while enemy status ticks, scheduled native/difficulty growth, Overgrowth, and ordinary regeneration still resolve. Player status ticks already resolved during the handoff to the enemy.
- **Resolution** — `applyEnemyAbility` interprets self/opponent targets from the enemy's perspective without borrowing hero talents, Gear, mana, hand, or Gold. Room/difficulty scaling applies at resolution, keeping canonical card definitions immutable. Damage based on live Block, Forge, or Thorns skips a second room multiplier but still receives ability pressure and difficulty modifiers. Positive enemy ability damage has a minimum of 1 after room, progression, and difficulty scaling; zero-base effects retain their existing behavior, and defenses can still prevent all damage. Enemy benefits use enemy healing/mitigation owners; factor-based effects retain their authored factors. Multiplication feedback reports the added buildup, matching hero effects, and emits nothing when no buildup is added. A lethal counterattack stops remaining effects and follow-ups.
- **Ability stages** — `enemy-turn-attack.ts` selects cards and sequences effects. `enemy-ability-damage.ts` resolves each direct hit and its native rewards; `enemy-ability-followups.ts` owns native hit follow-ups plus the separate ability epilogue for hero Thorns. Bonus packets and ongoing damage cannot recursively originate native attack traits.
- **Whitehot** grants 1 starting Forge. Loading a battle restores its saved stacks. The enemy’s ordinary attack bonus and Burning Blade conversion follow [Persistent Forge](#persistent-forge).
- **Enemy progression** — `game-constants/enemy-balance.ts` owns separate Health and ability-pressure curves by enemy type, with content-specific overrides. Normal and Elite ability pressure grow with diminishing returns at later depths. `battle-enemy-setup.ts` derives progression from the existing room multiplier; no hero identity, report tier, or additional saved field participates. Progression factors stop growing after depth 24 while ordinary room scaling continues. New bosses receive 10% less Health after progression and content scaling, without changing ability pressure. Health tuning applies only when creating a battle; saved Health, defenses, ability rosters, and action history remain intact. Block, Armor, healing, regeneration, and trait grants retain their existing scaling.

#### Enemy reactions

- **Resolved player actions** — Jealous gains its Physical damage bonus for each resolved Wish, including Faustian Bargain's Wish, Stargaze's immediate Wish, and triggered Wishes. Holy Retribution checks whether a card or Companion actually attempted damage and the enemy survived. A dodged attack qualifies, as does Exorcism when it produces an attack. A utility-only chance outcome preserves the reaction. Each full-card repeat checks its own attacks, subject to the same once-per-turn limit.
- **Rooted** — gains Block once per played Nature card, using the same full keywords shown on the card, including nested effects and tags. Repeated effects and Companion actions do not count as another card play.
- **Attack traits** — Ambush is spent on the first landed hit. Block, Armor, and resistance can prevent Health loss while preserving contact. A Dodge or a hit prevented by Smelling Salts preserves Ambush. A fully absorbed hit grants no Leech. Cowardly and Flickering/Loose Rubble reduce the next attack’s total damage by 1 across its hits. Utility abilities preserve pending reductions. Concussion weakens every direct hit of the next damaging hero card by 25%, preserving the penalty through utility cards and excluding Companion and ongoing damage. Brawler’s Seeing Stars halves its next damaging ability after Stun.
- **Hit traits** — Holy hits grant Zealot Forge and restore Cleric Health; Holy/Stun hits grant Paladin Block; Stun hits grant Stone Titan Armor. These rewards and the Fire Imp, Giant Spider, and Winter Wolf effects trigger per landed hit. Inquisitor adds 1 Holy damage against heroes below half Health. Self-Sacrifice costs 1 Health after each landed hit while combat continues. Lethal recoil stops subsequent effects.
- **Blood traits** — Blood Frenzy adds 1 room-scaled damage to a Bleed hit against a hero already Bleeding before that hit; it grants no Leech. Blood Scent adds one separate 1-Bleed hit when the hero is strictly below half Health before each hit; defensive abilities do not trigger it and the bonus has no inherent Leech. Native Bleed Leech carries its own buildup into `pendingEnemyBleedLeechHealing`, so unrelated or bonus Bleed cannot fund extra healing. Cleansing Bleed clears that pending Leech; partial removal caps it to the remaining buildup before fresh Bleed can arrive. Existing healing reductions still apply. Profane Blood deals 3 Holy damage to Blood Countess only when the hero actually restores Health, never from overhealing or the Countess's own healing.
- **Boss traits** — Forge Golem gains 1 Forge every other turn; Frostwarden adds 1 Freeze damage and receives half Freeze damage; Iron Bear gains 1 Armor every other turn. Blood Countess emits 1 Bleed every third turn and Seraph emits 1 Holy every other turn. Periodic effects follow scheduled turn cadence, including control skips, and stop when combat ends. Stone Titan gains 1 Armor on each Stun hit.
- **Elemental traits** — Frost Elemental adds 1 room-scaled Freeze damage to Freeze hits. Ice Wraith heals through Cold Embrace instead. Pyromancy adds 1 room-scaled Burn damage to Pyromancer ability Burn hits only while the hero has no Burn, through the original hit without a separate packet or direct buildup grant. Cinder Skin deals 1 room-scaled Burn damage on the first actual enemy Health damage on alternating player turns (1, 3, 5, and so on) while the enemy survives, including cards, Companions, triggered damage, and damage over time. Fully prevented and lethal hits do not spend the reaction. The Health-damage helper spends its once-per-turn flag and queues `pendingCinderSkinReaction`; action and tick resolvers drain it through the existing enemy damage path, clearing the pending flag before retaliation. Both flags persist through automatic actions; the once-per-turn flag resets at the next player turn.

#### Thorns and reflected damage

- **Hero Thorns** fire once at the end of a damaging enemy ability if combat continues and at least one hit landed, even if Block or Armor absorbed it. Spend all remaining Thorns. The base Nature damage equals stacks spent plus Barbed, plus Bristling if Block remains, plus half the current Armor (rounded) with Briarjack. Use the player follow-up hit recipe for bonuses, critical strikes and mitigation. Thorns Gear rewards use the Health lost to this hit, measured before any Second Wind healing.
- **Ironwood Gate** deals a separate Nature hit on Dodge if the hero had Armor and Thorns before the Dodge. Its base damage equals those Thorns. The hero keeps the stacks.
- **Enemy Thorns** discharge together when a hero or Companion attack lands and the enemy survives. Each stack spent contributes 1 base Nature damage. Thornhide and Briar Crown supply a minimum of 2 and 4 stacks, respectively, at battle start and each enemy turn start. The original Thorns encounter trait reserves one stack for a separate, room-scaled hit with base 1 Physical damage on an attempted attack, including a Dodge. The Nature hit uses the remaining stacks directly, without another room multiplier.
- **Sun-Struck Shield** triggers only when an enemy attack depletes Block. It reflects 30% of the Block lost. Count Block removed by Sundered Guard before absorption, even if a reward refills Block afterward. Apply the enemy's Holy resistance or weakness, round once, then absorb with enemy Block. Reflection skips offensive bonuses, critical strikes and pacing. Its Holy rewards and kill effects follow the [reflected Holy hit recipe](#direct-player-hit-resolution).

### Damage, statuses, and survival

#### Purge and cleansing

- **Purge against an enemy** clears whole benefits, checking Armor, Block, Forge, Thorns, Burn Bonus, then Freeze Bonus. Each category removed gets a Purged notice. A Purge that removes one or more categories triggers equipped Purge rewards once, first Block from Unraveling, then Holy damage from Denouncing if the enemy survives.
- **Purge against the hero** clears one randomly chosen active benefit from Block, Armor, Thorns, Forge, Haste, and Phoenix Feather. Losing Block or Armor this way can trigger the corresponding depletion rewards.
- **Cleanse on the hero** checks Burn, Poison, Bleed, Freeze buildup, then Stun buildup. Cleanse 1 clears every stack of the first active type. Cleanse All clears each active type before paying rewards such as Sin-Eater’s Lantern and Renewal once per type cleared. A named cleanse clears only its specified status. Already-triggered Stun and Freeze skip turns have their own timers.

#### Dodge

- **Dodge** — both sides have a 5% chance to Dodge each opposing attack **damage packet** before Block and Armor, unless the target is actively Stunned or Frozen. A dodge deals 0, spends no Block/Armor, skips that packet's status riders and lifesteal, and shows Dodge combat text instead of damage. Status-only attacks, DoT ticks, and encounter/proc pulses cannot be dodged. Each damage packet rolls independently. Player Dodge adds gear, talent bonuses, and Finding Rhythm, capped at 75%. Torpor and Serpent’s Eye each prevent a Poisoned enemy from Dodging.
- **Prepared Dodge** — Feint and Elusive Transmutation each prepare a 50% Dodge chance for the next eligible attack damage packet. Use one roll at the higher of this chance and normal Dodge; consume the preparation on success or failure. Repeated casts do not stack chances or attempts. Stun, Freeze, zero-power hits, DoTs and undodgeable damage preserve it. Native guaranteed Dodge wins without a roll and consumes both existing preparations before Dodge rewards can prepare another. Save/resume preserves an already-armed guarantee once while normalizing saved Elusive cards to prepare 50% on future plays; the battle and RNG do not reset.
- **Dodge chance bonuses** — Last Gasp requires strictly less than half Health. Finding Rhythm adds its talent-defined bonus for each hostile damage instance that reaches Health after mitigation, before death prevention (including harmful status ticks and enemy pulses; excluding self-damage and Health costs). Its bonus persists across turns, has no separate stack cap, and clears on a hero Dodge or battle end.
- **Dodge rewards** — Unburdened cleanses Stun and Freeze buildup on a Dodge and pays cleanse rewards for each type cleared. On-Dodge gear, on-Dodge talents, and Dance of Blades fire only when the hero Dodges. Each successful hero Dodge earns 1 run Dodge XP; commit it with the resolved enemy turn, never with presentation callbacks. Clean Getaway subtracts its amount from each of Burn, Poison, and Bleed and triggers cleanse rewards once only if at least one status reaches zero. Matching numeric Dodge gear and talent rewards add together. Tailwind draws on each Dodge, including multiple Dodges within one enemy attack. Smoke Screen deals 2 triggered Burn damage when Dodging a Burning enemy.

#### Mitigation and crowd control

- **Player damage mitigation** — Aetherward reduces hostile hits, Burn/Poison/Bleed ticks, and typed self-damage by 75% of filled Mana Crystals, rounded to the nearest integer, before the remaining defenses. Temporary overflow Mana does not count, and multiple Aetherward copies do not stack; Health costs bypass it. Burn, Poison, and Bleed ticks retain their damage type through flat reductions and Gear resistance. Enemy attack buildup, ordinary enemy Leech (including Flesheater), and Armor decay use damage after all applicable mitigation, before death prevention; fully resisted damage grants none. Later hero healing cannot cancel earned Leech. Ravenous still limits Leech to actual Health lost.
- **Reinforce** — Reinforce divides absorbed Physical damage by its absorption multiplier to determine Block spent, rounded to nearest integer; exhausting the full absorption capacity spends all remaining Block. Extra enemy Block destruction applies to Block spent.
- **Elemental Armor** — Elemental Ward lets 20% of Armor mitigate Burn, Freeze, and Nature damage, including Burn ticks and typed self-damage; Thick Hide lets full Armor mitigate Bleed. Enemy hits spend Block before applying Armor. Health costs still bypass Armor.
- **Block status resistance** — while the hero has Block, Blood Ward halves incoming Bleed damage and Venom Ward halves incoming Poison damage. They mitigate damage rather than preventing buildup, and check Block before the incoming packet spends it; damage that breaks through Block still deals Health damage and matching status buildup.
- **Shield Slam** — Physical damage increases by half the player’s current Block.
- **Crushing Force** — Earth Elemental checks the Block spent by the incoming hit. Replacing broken Block through a defensive reward does not cancel its follow-up; killing the enemy with retaliation does.
- **Damage vulnerabilities** — Brittle Ice adds 1 damage to positive player/Companion packets against Frozen enemies, and Corrosive adds 1 when the enemy already has at least 5 Poison. These include Icy Heart, Thunderstone, and crowd-control Gear damage; Exploit Weakness doubles damage against Stunned enemies. A matching enemy trait never disables these Talents. Matching enemy Trait multipliers for a damage type multiply together; Labyrinth wards apply once per type.
- **Sundering Charm** — Physical and Stun packets remove its stated Armor before Armor mitigation, including fixed/derived Talent hits and crowd-control Gear/Trinket damage. A fully blocked hit still removes Armor. Talent hits that round to zero before Block and Gear effects with zero base damage skip removal.
- **Enemy status** — stack changes go through `addEnemyStatus()` / `setEnemyStatus()` in `src/lib/battle/status-state.ts`; `braced` enemy trait halves incoming stun.
- **Crowd-control thresholds** — Stun and Freeze buildup must reach at least half the hero’s maximum Health or half the enemy’s Health immediately before the hit. Talents can lower the enemy threshold by percentage points, down to 10% of pre-hit Health. A hit triggers enemy crowd control and its rewards only if both combatants survive.
- **Skipped turns** — a successful Stun or Freeze normally costs one turn. If the hero meets both thresholds together, Stun triggers first and the existing Freeze buildup stays in place. Skipped hero turns advance until the hero can act or combat ends and grant no Companion action.
- **Crowd-control immunity** — a target skips its last Stunned or Frozen turn before its shared three-turn immunity begins. During the skip and cooldown, Stun and Freeze hits can deal damage but add no new buildup.

#### Health thresholds and defeat

`lib/battle/battle-outcome.ts` owns combat completion: `getBattleOutcome` returns
Victory, Defeat, or no outcome. Defeat takes precedence if both combatants are
defeated; active Death's Door counts as survival. Turn processing, command
eligibility, live settlement, headless playthroughs, and balance reports use this
same policy. Target-specific damage and earned reward reactions retain their
separate cutoffs.

- **Phoenix Feather** resolves first when damage would reduce the hero to zero Health. It consumes the Feather and restores 30% of maximum Health, rounded to the nearest integer with a minimum of 1. Revival ends any active Death’s Door grace and preserves an unused Death’s Door.
- **Death’s Door** catches an otherwise lethal hit once per battle and leaves the hero at 1 Health. Grace lasts two turns, with one extra from Will to Live. During grace, any hit, Health cost, or status tick that would be lethal leaves the hero at 1 Health. Healing keeps grace active. The final protected enemy phase finishes before grace expires. Expiry itself deals no damage.
- **Card Health costs and self-damage** — Health loss bypasses damage reduction and resistance while retaining death prevention. Typed self-damage respects matching damage reductions and resistance and causes ordinary Armor decay from its mitigated amount; fully resisted damage adds no buildup or decay. Buildup follows Health lost before Phoenix Feather recovery, while Death’s Door can prevent that loss. Health costs do not decay Armor.
- **Talent Health cutoffs** — “below” is strict: Kill Shot requires less than 20% enemy Health and Desperate Wish less than half player Health. Desperate Guard triggers once per combat on the first surviving crossing from at or above half Health to below it, including status ticks, typed self-damage, and Health costs; lethal damage grants no defensive reward. Evaluate the crossing after incoming buildup but before Block-break healing. Other below-half talents recheck their condition for each applicable event.
- **Half-Health bonuses** — talents described as active below 50% Health require strictly less than half of the relevant maximum Health, including Armor, Forge, Physical/Bleed damage, and Leech bonuses. Exactly half Health does not qualify.
- **Fatal action cutoffs** — hero defeat stops the remaining card effects, including nested chance outcomes and queued effects. A fatal enemy hit or status tick stops the turn before regeneration, drawing, or Companion actions. Further damage and ordinary healing leave a defeated hero at zero Health. Drain pending reactions from pre-card rewards before manual or automatic card effects begin. Fatal Cinder Skin during enemy status ticks stops the later ticks and the enemy ability, including when the enemy would otherwise skip its turn.
- **On-kill effects** resolve in combat. When a living enemy falls, `payKillPayouts` marks the kill paid before rolling Toxic Profit, applying Bone Charm healing, and awarding Gear healing and Gold. Nested hits cannot pay again or retry a failed roll. Kill healing can cleanse without triggering another chain of healing reactions.
- **Kill eligibility** follows the killing hit. Toxic Profit has a 10% chance to steal 4 Gold from a Poisoned enemy, including one first Poisoned by the lethal hit. Ticks and detonations count the stacks they consume. Tithebound checks Forge before the hit’s rewards. Claim Bounty grants its card Gold only when its own hit kills.
- **Victory rewards** settle after pending Wishes resolve. See [reward handoffs](./RUN_STATE.md#reward-handoffs) for when Gold, Materials, and the selected reward reach the run.

#### Status ticks and detonation

- **Player cleansing window** — Burn, Poison, and Bleed applied by enemy attacks can carry into the next player turn. The hero can cleanse them before they tick when control passes to the enemy. Stitch Up can remove the Bleed and heal per stack before that Bleed deals its extra damage. A hero turn skipped by Stun or Freeze still ticks when it passes to the enemy. Haste gives another player turn before the handoff and delays the tick until the hero passes to the enemy. Direct attack damage still resolves on hit.
- **Enemy status timing** — Enemy Burn, Poison, and Bleed tick at the start of the enemy's turn, before its action, including on skipped enemy turns. This lets those statuses defeat the enemy before it acts. If player status damage ends combat during the handoff, the enemy turn does not start. Pending enemy Bleed Leech settles once with the matching player Bleed tick and is removed with those stacks if cleansed.

- **Natural ticks** resolve Burn, then Poison, then Bleed. Reactions settle between ticks, and defeat on either side ends the sequence. Phoenix Feather recovery still counts the Health lost to Bleed for pending enemy Leech.
- **Extra ticks** deal the same damage as natural ticks. Quench Tongs' extra Burn tick keeps every stack; Rotbloom's extra Poison tick decays normally. When a card is Consumed, Rotbloom ticks Poison with its usual rewards and leaves Fester available for the next natural Poison tick. Only natural Poison ticks build [Venomflash's bonus damage](#universal-reactions).
- **Detonations** consume the selected stacks. A remaining-ticks detonation holds current damage bonuses fixed and rounds each projected tick separately. It uses ordinary stack decay and skips future growth and preservation rolls. A combined detonation deals one hit and assigns Health loss in the order of its statuses. Combat text reports each status’s share. Rewards that depend on Health loss use only that share, so a lethal first status leaves zero Health for later statuses to claim.
- **Tick bonuses** affect damage independently of stack count. Frigid applies to Burn, Poison, and Bleed against Frozen enemies. Burn ticks and detonations both receive the Burn damage bonus against Bleeding enemies.
- **Poison rewards** use resolved Poison damage for Caustic’s Armor removal and Paralytic Venom’s matching Stun hit. Direct Poison hits, ticks, and Blackfletch’s Poison detonation can trigger Paralytic Venom. Parasitic Bloom rolls independently of Talent and Gear Leech, and each payout uses only Health lost to Poison. See [Healing and Leech](#healing-and-leech) for queued Bleed payouts.
- **Septic Shock** — while the enemy is Bleeding, Poison damage dealt to it is increased by 10% for ordinary hits, natural ticks, and each projected tick in a detonation. Apply the multiplier before resistance and rounding; it does not increase the remaining Poison stacks.
- **Bleeding Out** — while the hero is strictly below half Health, natural Bleed ticks and each projected detonation tick receive its 25% damage bonus without increasing the remaining stacks. Bloodember Pendant also shares this conditional bonus with Burn ticks.

### Unique item interactions

[Talent-specific eligibility](./TALENT_RULES.md#selective-feedback-rewards) and
[shared resource rewards](#armor-forge-and-gold) own Holy/Nature payout bases,
including actual Health loss, overkill and lethal-hit eligibility.
[Unique items](./UNIQUE_ITEMS.md#combat-semantics) own signatures, automatic-play
limits, repeated damage, Blackfletch detonation and saved opportunities.

### Triggered and copied damage

- **Typed talent procs** — Entangle and Heavy Blows can create equal-to-packet Stun. Lacerate and Briar Patch can create derived Bleed hits; Toxic Pollen can create a derived Poison hit. Each scales from the triggering packet. Scorching Light and Hemotoxin retain their existing typed conversions. Derived hits round their base amount, apply target resistance, Block, and applicable Armor once, and do not reuse offensive bonuses, pacing, critical strikes, or reserved card bonuses. Secondary Talent hits cannot roll the same new chance recursively.
- **Critical and copied damage** — Open Wounds detonates Bleed only after a positive Critical Physical packet. Parting Cut still copies half the resolved Physical damage as Bleed. Damage-matching Stun procs from Physical/Burn/Nature/Poison hits or Companion damage still copy the full amount. These effects use the same derived-hit resolver; their input damage has already been scaled and cannot apply Forge, critical strikes, damage bonuses, or fight pacing a second time. Viper’s Courtesy retains its separately documented typed-bonus behavior in [Unique items](./UNIQUE_ITEMS.md#combat-semantics).
- **Triggered damage** — Burning Wish resolves its talent damage through the typed trigger path, including Burn buildup, mitigation, Armor decay, and kill rewards; Gear-only Wish pulses retain their existing behavior. Mana Flare uses the same fixed Talent hit path, respecting enemy Block before adding Burn buildup and decaying Armor from its resolved damage. Icy Heart checks enemy half-Health reactions before kill rewards. Crowd-control Gear/Trinket packets receive Brittle Ice and Corrosive before pacing and mitigation. Scaled damage against an already defeated enemy does nothing, including its damage rewards and reaction callbacks.

### Healing and Leech

- **Mending** increases the hero’s battle healing after source-specific bonuses. Overheal uses the increased amount. The combined opening heal skips fight pacing and triggers ordinary healing reactions.
- **Leech amount** starts at half the damage for ordinary Leech, rounded to the nearest Health. Desperate Siphon and Gear scale the base first. Deep Siphon adds 1 Health per positive payout, then Blood Feast and Affliction Siphon apply. Affliction Siphon checks for Poison or Bleed and applies once even when both are present.
- **Bleed Leech** rolls Sanguine when a hit adds Bleed buildup. A tick or detonation pays the queued credit using only the Health lost to Bleed. Card and incidental credit share one payout and one Deep Siphon bonus. For natural ticks with The Reaper’s Due, see [Unique items](./UNIQUE_ITEMS.md#the-twelve-new-gear-bases).
- **Leech rewards** use the outcome of each payout. When Leech restores Health, Blood Debt has a 10% chance to grant that much Gold. Sanguine Overflow grants 1 Mana when Leech fills the hero’s Health. Mana Siphon and Siphoning Gear each roll once per positive Leech payout, even at full Health.
- **Clean Slate** cleanses on overhealing from a card’s healing effect or its explicit Leech, including repeats and echoes. Queued Bleed Leech tracks the card’s share for this purpose. Healing from cleansing, Gear, or Talents is ineligible.
- **Enemy healing** applies Rupture’s reduction first, then Necrosis while Poisoned and Mortal Wound while Bleeding. Each halves the amount and rounds to the nearest Health before any fight pacing. These reductions apply to Leech, Regeneration, Overgrowth, and Second Wind.

### Armor, Forge, and Gold

Counterplate also reacts to Armor explicitly stripped by Caustic, including when
its Poison damage is fully prevented. Capture the removal before Reactive Guard
or another reward replaces the Armor.

- **Opening resource gains** — starting Forge, Armor, and Block use ordinary gain bonuses and reactions without fight pacing. Grant Forge before Armor and Block so Tempered Guard sees opening Forge; apply flat Gear bonuses once. Last Stand, Desperate Forge, Ironwood Buckler, and Radiant Guard also apply to their matching opening gains. Resume does not replay these grants.
- **Armor rewards** — Armor earned during battle is unpaced and passes through Last Stand, Reinforced’s doubling roll and Purification’s one-status cleanse roll. Armored Surge rolls on playing a Block-keyword card to grant its catalog Armor amount, including automatic plays, never again for repeated effects or secondary Block gains; Iron Guard rolls 10% on positive resolved Physical Health damage and grants Armor equal to that damage. Armor Siphon removes only the stated amount from the enemy before applying hero gain bonuses.
- **Reactive Guard** — a surviving hero gains its Block reward whenever positive Armor falls to zero, including normal decay, Sunder, Caustic, and Banshee's purge. Partial removal and removal from zero grant nothing; Ironclad prevents decay but not explicit removal. Counterplate uses Armor actually removed by the attack before later defensive rewards.
- **Forge rewards** — Each positive grant rolls Overheat while Burning, Intensify, and Desperate Forge strictly below half Health. Each success adds 1 to the same grant. The combined amount bypasses fight pacing, can ready Everkeen, and triggers Smithguard and Forged Bulwark’s combined Block reward once. The Golden Crucible uses this same rule when a positive combat Gold award grants 1 Forge. For Emberforged’s attack eligibility, see [Gear battle rules](./ARMORY.md#battle-integration).
- **Block depletion** — Second Wind and Resolute restore their combined Health amount, and Briarward grants Thorns when positive Block reaches zero. These rewards also apply to turn decay, Laughing Guard spending, and enemy purges. Partial removal and removal from zero grant nothing; Winter’s Credit payment retains its explicit depletion-reward exception. Attack-only retaliation, Watchdog, and Block-depletion Stun Gear still require an enemy attack, even if an earlier defensive reward refills Block. Passive damage such as Radiant Judgment can break Block or decay Armor without activating The Knight’s Answer, Vanguard’s Crest, Saintfall Plate, Reactive, Counterplate, or Spentward.
- **Gold rewards** — Seed Money rolls on positive resolved Nature damage, including Thunderstone, and pays from actual Health damage. Golden Wish rolls per Wish. Coinmail rolls on positive Armor gains and pays from actual Armor gained; victory payouts do not trigger it. Fetch adds its reward when a Companion is present at victory, including Wildwood. Exact chances and fixed payouts belong to the [Talent catalog](../src/lib/game-data/talents/talent-rows.ts).
- **Lucky Clover** — rolls on positive Nature Health loss and grants Gold equal to that loss, including Thorns retaliation, Thunderstone, and triggered Nature hits. Overkill and fully prevented damage grant no Gold; lethal hits retain their reward. Physical damage from Stun or Freeze Gear cannot grant its Gold.

### Card costs and payment

Every playable catalog card costs 1 Mana. Saved cards can have a different base cost.

- **Discount stacking** — Mana discounts from different sources add together, down to a cost of zero, unless an effect says otherwise. Starcatcher adds to an unspent next-card discount.
- **Discount order** — Flashpoint takes priority on a Burn card with a positive base cost. Apply Gear and encounter discounts before spending an armed discount. If a cost remains, use the first matching free-card allowance (Holy, Archery, then Nature) or, failing that, the armed flat reduction. A saved zero-cost card preserves these allowances.
- **Overlapping discounts** — Quickdraw counts its first eligible positive-cost Archery card even when another effect makes it free. Returning Flight expires on the recovered card’s next play. Wildheart’s Favor spends its critical opportunity on a matching Nature card and preserves The Knight’s Answer when both apply.
- **Mana and Block** — Check affordability before rolling Leyline Energy. [Winter’s Credit](./UNIQUE_ITEMS.md#combat-semantics) can cover a Freeze card’s Mana shortfall with Block. A successful Leyline roll waives both charges and preserves independent discounts. Effects that depend on Mana spent count only the Mana actually paid.
- **Additional payments** — Forge Armor, Thorn Volley, Crack Crystal, and Coin Offering also require their stated resource, even on a free play. Crack Crystal must leave at least one Mana Crystal. A rejected play spends nothing. A repeat pays once and reuses Thorn Volley’s original paid amount. Coin Offering spends Gold on play, and victory multipliers apply to earned rewards.

Hand previews check affordability without spending resources or rolling RNG. Committing a play checks the current hand again and pays before resolving the card’s effects.

### Consume, exhaustion, and repeats

- **Card destination** — After a play, a Consume card or a Companion summon enters the exhausted pile for the rest of the battle. Other cards go to discard. A summon only grants Consume XP and triggers Consume reactions if the card itself has Consume. Hushweave and The Second Dose count exhausted cards with Consume.
- **Consume rewards** — Insatiable gains its bonus once per consumed card, including cards played by Dance of Blades. Settle retaliation before granting the next Consume reward. If the hero falls, the card stays exhausted and the remaining rewards stop. Death’s Door counts as survival.
- **Full-card repeats** — A repeat resolves the effects a second time while the fight is live. Each copy can trigger Potion-use effects and attack retaliation. The play pays once, grants card-play rewards once, and sends one card to its destination. Unique Gear damage repeats replay only damage.

### Strategic card conditions

Wildcard's six-pick starter draft in Campaign and Labyrinth offers a reusable
attack, a different reusable defensive or healing card, and one flexible card
on every pick. Offers exclude already drafted cards. Wildwood retains its
separate draft rules.

Card effects, costs, starting decks and repertoire IDs live in the
[card catalog](../src/lib/game-data/cards.ts) and
[character catalog](../src/lib/game-data/characters.ts). The following execution
rules supplement those definitions:

- Concussive Shot deals 1 Stun damage, then halves damage from every hit of the next enemy attack before defenses. Utility actions and skipped turns preserve the effect. It shares Toxic Shock’s reduction. Gut Punch separately weakens one landed hit by its stated amount.
- Feint draws a card and prepares [Dodge](#dodge).
- Shield Bash grants its modified Block first, then spends half the resulting
  Block (rounded with `Math.round`) as the base of an ordinary Stun hit. It keeps
  the remainder; Forge and other damage modifiers apply once after this conversion.
  Mana payment and retaliation settle first; rejected plays spend nothing. Dodge,
  resistance and critical hits do not change the amount of Block spent. A full-card
  repeat grants Block and pays again from the new total. A damage echo reuses the recorded amount.
- Random damage pools select the type before the hit for heroes, Companions and
  enemies. Forge, mitigation, buildup and reactions use that type. Recorded repeat
  packets retain their resolved amount/type; replaying effects draws a fresh type.
- Conditional Frozen damage preserves Freeze and normal Archery classification;
  existing free-card preparations retain their ordinary consumption rules.

Healing feedback shows the effective pre-cap amount, including overflow, after
all applicable modifiers and rounding. Actual restoration and overflow remain
separate for healing rewards and conversions; Clean Slate uses that same modified
healing calculation. Full-Health healing never fabricates actual restoration.

- **Delayed cards** — Prayer costs 1 Mana and Consumes after Wish and healing. Stargaze deals 1 Freeze damage and resolves Wish 1 immediately; Bread restores Health immediately and does not queue a future pulse. Other delayed effects retain their source card ID, Consume property, and tags so card-specific, Consume, and Archery bonuses still apply. They remain battle-local, survive save/resume, and do not execute after battle completion.
- **Delayed healing** — scheduled card healing retains card-healing reactions such as Clean Slate. Check that the battle remains active before each queued pulse and subsequent Gear regeneration, including after turn-start Trinket damage. Plague Doctor’s Mask damage preserves bonuses reserved for the next attack; its legitimate kill rewards still resolve. Its cleanse rewards require removing the last Poison stack.
- **Armor and Forge cards** — Stab deals 3 Physical damage while bypassing Armor reduction and preserving Block; it still respects Dodge and causes ordinary Armor decay on damage. Caustic Jab removes fixed Armor before its Poison hit. Acid Potion halves current enemy Armor before its Poison hit. The Sunder card halves the enemy’s current Armor before dealing 3 Physical damage. For the Sunder Talent and Burning Blade, see [Persistent Forge](#persistent-forge).
- **Roll the Dice** — Consumes and draws the result of one fair six-sided die, subject to the ordinary hand limit and reshuffle rules; its fixed die faces do not change through numerical upgrades.

### Labyrinth exceptions

- **Labyrinth battle benefits** — battle-local `encounterBenefits` are captured at battle creation and saved with the battle. First Physical/Holy/Nature attack bonuses and the first Archery discount reset each player turn; automatic plays and Companion actions cannot spend them. Wishful expands only the first Wish each turn, including queued Wishes. Eager Pack gives two immediate Companion actions on summoning. Unbroken preserves player Block; White Heat grants 2 starting Forge; Ironclad prevents normal Armor decay, not explicit removal. Eternal Flame preserves Burn ticks but does not prevent detonation; Venomous halves the Poison decay rate with the normal minimum of one, including remaining-damage detonations. Buildup bonuses respect Stun/Freeze immunity and enemy resistance. Blood Feast doubles player Leech across direct hits, status ticks, and Companion effects, never enemy healing. Restorative heals at player turn end before the enemy acts. Starting Phoenix Feather is battle-local; Dodge still uses its normal cap.
- **Labyrinth enemy rules** — Entrenched, Unbreakable, and Whitehot preserve only their corresponding enemy resource. Second Wind triggers once on a surviving downward half-Health crossing, including DoTs, detonations, crowd-control gear damage, and Profane Blood; it cannot revive an enemy. When Second Wind and Divine Aegis share a crossing, both use Health before either reaction; Second Wind healing cannot cancel Divine Aegis. Crowd-control gear and Thunderstone damage also trigger Divine Aegis on its half-Health crossing; Thunderstone respects Second Wind even when Stun comes from multiplying buildup. Thick Hide reuses the existing enemy Physical resistance. Ravenous grants Leech to attack packets and queues Bleed healing from those attacks; blocked and Dodged damage cannot fund it.

### Engine invariants

Simulation-only instrumentation and measurement semantics live in [Balance simulation](./SIMULATION.md#balance-simulation).

#### State, turns, and randomness

- **State and arithmetic** — treat `BattleState` as immutable. Combat magnitudes use nearest-integer `Math.round()`, never `Math.floor()`; the battle-engine lint boundary enforces this convention.
- **Turn presentation** — [committed playback](./RUN_STATE.md#committed-battle-playback) owns publication before animation. Autoplay and automatic End Turn are separate preferences: autoplay ends when no safe card remains, while manual automatic End Turn leaves playable lethal cards for the player. Live defensive selection includes the active Companion’s immediate healing and Block from commanded actions. Immediate battle estimates exclude scheduled future pulses; stateless drafting estimates retain their total authored value.
- **Battle RNG** — live combat draws the persisted `world` run stream through `BattleResolutionContext` (see [run randomness](./RUN_STATE.md#run-randomness) for command wiring). Engine consumers use `getBattleRng(state)`, never direct `state.rng` access or `Math.random()`; RNG setup helpers own the execution-only callback seam; committed and saved `BattleSnapshot` values never contain it. Tests use `createRunStreamRng`; the balance simulator uses `createRunStateRng` over a local `RunRngState` (both use the same mixer as `stepRunRng`). Simulator card and Wish decisions use a separate seed-derived policy RNG and never advance combat counters. `createBattleState` may pass explicit RNG in unit tests. All dice draw from `@/lib/rng` and stay in `[0, 1)`; out-of-range draws and empty ranges throw instead of biasing. Chance helpers share one probability core (`rollChance`; `rollPercent` is the 0–100 wrapper). Small math lives in `@/lib/math` (`clamp`, `clamp01`, `lerp`).

#### Action admission

`resolveBattleAction` validates phase, defeat, pending Wishes, offered choice,
payment and optional turn budget before execution. Rejection preserves snapshot
identity and consumes no RNG; live XP, discovery and resource settlement follow
acceptance. Card previews reuse its validation. Pending Wishes can settle after
enemy defeat or while controlled; explicit Card options allow victory-grace plays.
Neither permits another enemy turn. Convenience resolvers delegate to this boundary
and return data-only results; low-level mechanics remain internal to the engine.

#### Card classification

A card counts as an attack if any effect deals direct damage, rolls random damage, or converts a cleansed status into damage. Check both chance branches and scheduled effects. An explicit damage pool contributes its listed types. Unrestricted random damage contributes all eight types, and a conditional hit also contributes its alternative type against a Frozen target.

Damage-only replays keep those attack effects inside their original branches. Targeting follows the first effect with a target. A card can also gain keywords from its tags or from Consume. A damage tag alone does not make it an attack. See [battle classification](../src/lib/battle/card-classification.ts) and [card keywords](../src/lib/game-data/keywords.ts).

#### Hit resolution and pacing

- **Damage outcomes** — enemy hit results distinguish attempted damage before defenses, resolved damage after defenses, actual Health loss after death prevention, Dodge, contact, and defeat. Contact is independent of defensive absorption. Player Health-hit results capture resolved damage, actual Health loss, and defeat before threshold healing or secondary reactions; DoT and Companion damage rewards use that captured Health loss. These results are execution-only and do not change saves.
- **Status ownership** — `addPlayerStatus` delegates assignment to `setPlayerStatus`, so both absolute updates and deltas cap pending enemy Bleed Leech when changing Bleed. Explicit Armor loss uses `removePlayerArmor` so Reactive Guard cannot be skipped. Initialization and hydration retain raw state construction.
- **Card damage and rounding** — Start with base damage, Forge and flat bonuses. Combine the additive bonuses into one multiplier (minimum 0.1×), multiply by any encounter first-hit bonus, Last Word and Blood Hunger, then round to the nearest whole point. Apply fight pacing next. Round again after applying a damage repeat’s multiplier or Concussion’s reduction. These stages are shared by combat and damage inspection.
- **Critical hits** — Card-style attacks have a base 5% chance to double their attack power. Gear can raise that chance at Death’s Door. A guaranteed critical skips the roll. Each Sparring Grounds tier increases the Physical critical multiplier by 10% of its base, up to 2.8×. Add Kingbreaker’s scaled Armor damage and Cracked Halo’s flat bonus after the critical multiplier, then round before Block and Armor. Card descriptions show offensive power before criticals and defenses. See [battle inspection](./UI_BATTLE.md#damage-values-in-battle-inspection).
- **Prepared criticals** — A Dodge or full mitigation preserves next-hit critical charges. When a Holy hit spends the Gilded Seal, it preserves Hawk Eye and the general next-hit charge. Other damaging hits spend each applicable charge. Talent eligibility is listed under [attack bonuses](./TALENT_RULES.md#attack-bonuses).
- **Damage module ownership** — `player-damage-base.ts` builds the base hit, `player-damage-multipliers.ts` combines additive bonuses, and `damage-calc.ts` orders pacing, criticals and mitigation. `damage-modifiers.ts` maps flat bonuses, reductions and resistances to damage types. `enemy-mitigation-state.ts` owns enemy Block and Armor. Incoming hits use `enemy-attack-damage.ts` and `player-defensive-reactions.ts`.
- **Armor gain limits** — Layered adds its flat Armor bonus only to the first positive Armor grant each player turn, including opening grants and reactions. Ironroot grants Armor only for the first Nature card played each player turn, including automatic plays. Each limit has its own persisted combat flag and resets at the next player turn; save/resume cannot refresh either allowance.
- **Meteor** — its Mana-loss effect is additional to its card cost; it neither removes a Mana Crystal nor triggers Mana Flare. Its effects and magnitudes belong to the [card catalog](../src/lib/game-data/cards/library/core.ts).
- **Resource scaling** — Talent bonuses from Forge, Armor, and Block, including below-half-Health Armor gains, use percentage fields in the talent manifest. Retired boolean overrides are absent from defaults and ignored during load. Forge conversions follow [Persistent Forge](#persistent-forge).
- **Homestead** — Wheat Field restores purchased-tier Health after each combat, stacking with post-combat recovery and clamping to maximum Health in every mode. Orchard adds purchased-tier starting Thorns alongside gear/encounter grants; resume never repeats starting grants. Crystal Garden scales Freeze damage from current Mana, stacking with talents at normal damage-resolution timing; its tier magnitudes belong to the [Homestead catalog](../src/lib/homestead/data.ts). Sparring Grounds also improves Iron finds. Its Physical critical bonus follows the owned tier on upgrade and resume. Homestead resource bonuses increase eligible reward quantities by 10 percentage points per node tier; they never grant per-room or run-end resources.
- **Typed hit resolution** — `typed-hit-resolution.ts` owns the shared Health → Armor decay → buildup → combat text → threshold → kill-payout order for player follow-up and talent hits. Card attack riders retain their distinct ordering, including recursive Archery hits and persistent Forge. `follow-up-hit-resolution.ts` declares recurring damage-conversion reactions in ordered data; changing that order changes RNG consumption. Talent manifest types derive from their current defaults; retired fields follow the [save baseline](../src/features/alchemy/shared/storage/MIGRATIONS.md#supported-baseline).
- **Fight pacing** — hidden combat scaler for damage, Block, Mana and healing; player Forge, Armor and Gold bypass it. Attack and triggered damage also receive a capped quadratic ramp, configured by enemy type and side in [FIGHT_PACING](../src/lib/game-constants/combat-rules.ts) and applied by [fight-pacing.ts](../src/lib/battle/fight-pacing.ts). The boss ramp is symmetric. This ramp is separate from the resource clock and does not affect healing or defensive/resource grants; derived hits and status ticks retain inherited pacing without applying it twice. [Pacing tests](../tests/lib/battle/fight-pacing.test.ts) protect these permissions. In the balance simulation, `ALCHEMY_BALANCE_PACING=off` disables both pacing components while retaining enemy progression scaling.

### Non-card reaction eligibility

- **Card and enemy hit stages** — `hit-resolution.ts` captures pre-purge conditions and resolves status reactions, Leech/Frozen reactions, Archery reactions, typed rewards, then feedback/thresholds/payout. `enemy-attack-damage.ts` captures Health loss and Block spending before defensive reactions, then resolves crowd control, Leech, retaliation, and trait follow-ups. Captured hit outcomes never include later healing. These paths deliberately retain distinct ordering; RNG draws and combat-text order are behavior.

Resolution remains explicit and depth-first. Card and enemy hit handlers capture
pre-hit facts separately from the changing battle snapshot. Triggered damage
finishes before the outer hit pays its rewards. Do not replace this order with
a queued reaction pipeline.

| Origin                            | Card-only benefits                                                                       | Other reactions                                               |
| --------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Played card                       | Eligible; consume first-use and next-card benefits normally                              | Resolve in the owning card/hit order                          |
| Companion                         | Ineligible through `action.source = "companion"`                                         | Companion bonuses and ordinary damage reactions still resolve |
| Unique repeat                     | Ineligible; `action.source = "repeat"` also disables potion scaling and repeat readiness | Keep the repeated effect's explicit source/context rules      |
| Delayed card, retaliation, reward | Delayed cards use the delayed-card scope. Retaliation hits use the reward scope.         | Keep eligible status, healing and follow-up reactions         |

`action-context.ts` owns execution scope. `readCombatFlag` consults the central
eligibility policy in `combat-flags.ts`; `writeCombatFlag` prevents secondary
actions from spending or replacing protected card bonuses. The underlying flags
are never temporarily rewritten. A number written during a secondary action never
lowers a protected card bonus. Nested scopes inherit repeat suppression and restore only execution metadata.
`battleSnapshot` strips that metadata alongside RNG; saved flag names, including
the legacy `uniqueRepeatActive` field, remain readable.

`stun-leech-resolution.ts` owns Leech rewards; `damage-status-riders.ts` and
`elemental-hit-reactions.ts` own Poison, Nature, and Holy hit riders. Shared
Gold/Mana and crowd-control grants live in `bonus-effects.ts`. `battle-sequence.ts` owns ordered step
execution and defeat cutoffs for card sequences, enemy abilities, status ticks,
and Wish rewards. An explicit reaction boundary selects settlement after each
step or in the enclosing hit. Card Wishes settle between Wishes; triggered Holy
Wishes settle with their enclosing hit. `wish.ts` selects the cards on offer,
and `wish-rewards.ts` resolves per-Wish rewards. Oracle’s Mirror appends its
choice after the ordinary card Wish offer is complete. `companion-effects.ts` retains Companion action scope,
Bond scaling, captured damage facts, and fatal cutoffs.

Battle inspection replays production resolution with isolated inputs. Its
[execution and uncertainty contract](../src/lib/game-data/effects/BATTLE_HANDLERS.md#battle-inspection-ownership)
owns observation boundaries and projection limits; [battle inspection UI](./UI_BATTLE.md#damage-values-in-battle-inspection)
owns displayed values. Projections are transient: never execute or save them.

Pending Cinder Skin and Emberwake settlement remains in `enemy-attack-damage.ts`,
using the existing damage path. Hit-specific preconditions and depth-first ordering
remain unchanged.

### Effect origins and flag lifetimes

`CardEffectResolutionContext.origin` distinguishes played cards, triggered cards,
and Companions. Card healing applies to the two card origins; first-play bonuses
apply only to played cards. The execution-only secondary action scope separately
protects next-card bonuses during repeats, retaliation, and delayed effects.

`combat-flags.ts` owns defaults, secondary-action eligibility, and lifetime for
every flag. Player-turn flags reset through `resetTurnFlags`; combat and
until-consumed flags survive that reset. Save field names and values are unchanged.

Attack packet ordering remains attempt bonuses, Dodge, contact-only flag
consumption, magnitude and mitigation, riders, follow-up hits, then settled
reactions. `damage.ts` spends the action-local Coordinated Strike bonus on the
Companion's first attempted damage packet, including a Dodge; utility actions
retain it. Next-hit flags commit only after the packet passes Dodge. This
ordering is separate from the detailed
hit-stage ordering above and must not reorder RNG or feedback.

---

### General-pool ability timing

- **Preparation** — For Slow Fuse and Poison Trap timing, see [turn order and resources](#turn-order-and-resources). Gut Punch weakens one landed enemy attack packet. Fester preserves the next natural Poison tick’s remaining stacks while ordinary tick rewards still resolve.
- **Retention and recovery** — Stand Firm skips one ordinary Block-halving step and holds through Haste. It grants 2 Armor at the start of the next player turn. Reserve carries up to 2 unspent Mana to the next refill and draws one additional card on that turn. The Armor and draw resolve even with zero retained Block or Mana. Soothing Balm heals after a surviving hit removes actual Health. A voluntary Health cost leaves the healing armed.
- **Smelling Salts** — consumes the card and guards against one incoming Stun or Freeze. A protected packet spends no Block or Armor, deals no damage or buildup, and triggers no landed-hit rewards. Dodge takes priority and preserves the protection. Stun or Freeze from a buildup-only effect also spends the protection. Save/resume keeps an armed use.
- **Thorn Whip** — deals 2 base Nature damage plus half your current Thorns, rounded, before attack multipliers. It neither grants nor spends Thorns. Enemies share the card and read their own Thorns.
- **Thorn Volley** — pays up to 3 Thorns and uses twice the amount paid as base Nature damage. It needs at least one Thorn to play.
- **Card selection** — Each Rekindle cast offers the eligible Burn instances in the discard pile when its effect fires, including separate copies and their upgrades. Reshuffles leave those instances in the discard pile while recovery is pending. Repeated casts offer separate choices from the remaining eligible instances. The selected instance moves to the hand or its overflow queue. Saved choices share the battle selection UI and grant no Wish rewards. Smith’s Kit uses the seeded keyword draw rules.
- **Hit and status rewards** — Claim Bounty pays only on its direct lethal hit. Purifying Light uses ordinary Purge order and rewards before attacking. Pass the Flame cleanses the hero’s Burn and adds the removed stacks to the enemy through status application.
- **Companions** — Decoy Consumes to Dodge the next attack. Hedgehog grants 1 Thorn whenever it acts, including actions granted by other cards. Its Homestead Bond adds one Thorn per tier.

## Shops

`runShopTransaction` guards validation, payment, acquisition and visit writes.
A purchase identifies a card or Trinket by its ID and shelf index, or equipment by its rolled instance ID. The command reads the offered item and current discounts from the active visit and spends Gold in that session. Gear and Trinket acquisition share the open transaction. Purchase sounds play after success. See [Armory write paths](./ARMORY.md#write-paths).

Merchant’s Favor discounts the first successful shelf purchase of each visit, even if the final price is zero. Services and refreshes leave that discount available. Card removal combines the Talent and Homestead removal discounts. Brewing, mixing, and distilling share the Alchemist service price and its Talent and Homestead discounts. Clean Slate makes card removal free. Open Kitchen makes all three Alchemist services free.

Refreshes use `createShopRefreshAction` and a `shop-state-init.ts` sampler:

- Activity selects pricing and write target. Before RNG, validate remaining
  refreshes and affordability at the displayed price.
- Restock rolls only for affordable positive-price refreshes with its free refresh
  unused. A success waives payment but still spends a refresh slot.
- The sampler applies offering modifiers, including potency, before returning a
  typed shelf that preserves service/purchase flags. Only success clears purchased
  slots and consumes a refresh; rejection never samples.
- Avoid current offers when alternatives permit. Equipment compares bases across
  rarities and preserves room themes. A Trinket shelf can be shorter than usual when few unowned Trinkets remain. Collecting the last one disables refreshes.

## Corruption altars

- Choose a deck card that has neither Corruption nor Transmutation. A successful altar visit saves the original and corrupted cards together. Its `delta` is −1 for weakening and +1 for beneficial or mixed outcomes. Leaving an unused altar returns to the same Campaign destination choices or leaves the Labyrinth chamber open.
- Normally the altar rolls a 10% chance to transform the card if the library contains a different eligible card. If the selected card has no legal mutation, the altar tries a transformation directly. Replacements must pass the same Corruption eligibility check and have a legal mutation. Mixed Potions are eligible only on the selected-card side. The replacement keeps the selected card’s deck-slot UID and gains Corruption. Local mutations preserve Mana cost.
- Pick an eligible mutation family by weight, then a variant within that family. Each family keeps its relative weight regardless of how many variants it offers. [Corruption tuning](../src/lib/game-constants/corruption.ts)
- Strengthening adds 50% (nearest integer, minimum one) to plain Physical/Holy/Nature damage, healing, or flat Block; weakening removes 25% with the same rounding. Other editable magnitudes change by one. Lower Health/Mana losses count as improvements. Numbers cannot go below zero or violate the effect schema’s stricter minimum, random-damage bounds cannot cross, and unchanged results are excluded. Companion summon summaries are not numeric card-effect targets; upgrades such as Powerful Wish edit any added effect's own description.
- Secondary additions grant 2 Block, restore 2 Health, or deal 1 Poison/Burn damage, skipping already-present matching effects. Block can coexist with Armor, Forge, or Thorns. A gift can add a line when the card has fewer than four effect lines. Trailing keywords stay at the end. New numbers carry the same saved magnitude marks as numerical mutations.
- Simple single-effect damage, healing, and flat-Block cards without Consume may double their magnitude for a 2 Health loss paid first, gain Draw 1 or Restore 1 Mana, or triple their magnitude and gain Consume. Existing resource generators, conditional/scaling attacks, and recursive effects cannot receive these bargains or jackpots. Unleeched simple damage cards without Consume may gain Leech.
- Damage conversion keeps the same simple damage card and its non-damage keywords. Multiply damage by the new type’s baseline divided by the old type’s baseline, then round to the nearest integer (minimum one). Highlight the conversion even when the amount stays the same. The baselines are in [Corruption tuning](../src/lib/game-constants/corruption.ts).
- Consume removal requires one self-contained effect: healing up to 8, flat Block/Armor/Thorns up to 2, or simple damage no larger than its type baseline. Haste, Wishes, Mana generation, Companions, recursive effects, and conditional/scaling effects are excluded. Save an explicit `consume: false` override and remove the Consume line.
- Each Labyrinth altar has one modifier. Pure Altar always keeps the card’s identity, so a card with no local mutation yields no result. Steady Sigil excludes weakening. Echoing Altar limits secondary gifts and conversions to matching card keywords when the family has a match. Blood Rite favors Leech and conversion, with extra weight for Bleed conversions.
- Twin Offering applies a second mutation to the first result when a compatible family remains. It excludes the first family and its opposite (strengthen/weaken or add/remove Consume). Both gifts use one visit.

Numeric corruption also updates matching delayed repeats of the changed effect, so the later turn agrees with the card description. A shared damage number, such as Serrated Edge's Physical-or-Bleed amount, updates both alternatives without consuming the numeric target for a separately described effect. Wishing Well's visible Gold number maps to its Gold branch while its unnumbered Wish remains fixed; Powerful Wish uses the same numeric mapping. Unrelated repeated effects retain their values.

## Content systems

### Saved runs and shared progression

Players keep one unfinished run. The main menu offers Continue when it exists,
otherwise Play opens the existing mode/hero setup. Continue restores the exact
activity, including pending battle results, rewards, events, shops, and drafts.
Menu and meta visits preserve that location. The existing red End Run menu action
ends the run immediately without confirmation and always shows Journey’s End.
Continue reveals newly unlocked heroes before Main Menu; when no hero was
unlocked, Main Menu returns directly (see [run recap UI](./UI_BROWSING.md#run-journey-recap)). Earned progression is kept and
unclaimed choices are not granted. Normal defeat and victory retain their outcome screens. Drafting is part of the run, not setup
for a second run. Gold, Talents, Homestead progress, and equipment remain permanent
profile data. A current battle still protects its equipped items during meta visits.

### Run recap

Mode selection is titled **Start a Run**. Death and voluntary endings show **Journey’s End**;
victory keeps its own title. The ending recap preserves the run deck and Boons for
ordinary read-only inspection. Its resource row includes Gold earned during the run,
including committed combat and encounter rewards after multipliers, excluding starting
Gold and prior savings. Spending does not subtract from this earned total.

The recap omits the room progression trail. Existing menu upgrade highlights
continue to guide between-run progression.

The first claimed Campaign Act I boss reward tops up the resulting stockpile to
at least 4 Wood and 4 Stone when no Homestead upgrade or Companion Bond has
been purchased. Ordinary reward Materials count first. This one-time grant and
its receipt settle together; purchases also resolve eligibility, and Homestead
reset cannot renew it. The reward row previews the actual payout.
Campaign boss rewards mark the current act cleared. Boss destination labels
include the current act; ordinary destination headers say Choose Destination.
Final victory and demo completion keep their existing endings.

Wildwood uses the shared boss Gold and Material rewards with its own reward choices
and next-boss flow. The run recap includes collected Materials and crafting currencies.
See [reward handoffs](./RUN_STATE.md#reward-handoffs) for payout timing.

### Mystery visits

A Mystery choice that offers a Boon names the specific Boon. Each choice checks the player's run Boons and equipped Trinket. An owned Boon or a repeat within the same choice becomes Astral Gear. Before Astral Gear unlocks, that excludes the whole event. Two alternatives can offer the same unowned Boon because the player picks only one.

Save the resolved offer after Boon substitution and Labyrinth modifiers. Resume restores the choices as displayed. Only a choice from the current visit can grant its effects. A rejected choice or card pick keeps the screen open and shows an error. The chosen choice separately records the Gold, Materials, and healing actually received, including bonuses and the Health cap. The reward summary and resumed visit use those amounts.

### Labyrinth exploration

Each Open Field floor contains twenty rooms in rows of 4 / 6 / 6 / 4: a 4×4
core with one extra room on each side of both middle rows. A completed entrance
starts in the top row; one boss occupies the bottom row, at least two columns
away. The encounter pool and Trait rules supply the other eighteen rooms.

An uncleared room is enterable when it shares a north/south/east/west edge with
any completed room on the current floor. Players can select any such frontier
room without manually walking through completed rooms. `currentNodeId` records
the last completed room; inspecting completed rooms does not move it or replay
encounters. Completing a pending reachable room marks it cleared and updates
that location atomically. Entering, inspecting, or leaving an unfinished room
does not extend discovery.

Discovery derives from completion: completed rooms, their cardinal neighbors,
and the boss are visible. Unknown room types, artwork, Traits, and interaction
themes remain concealed. The boss can be inspected from the start but requires
a completed adjacent room before fighting. Boss victory leaves the floor open
for exploration; activating the completed boss descends without backtracking
under the [map interaction contract](./UI_LABYRINTH.md#labyrinth-map).
Descent advances once and generates the next floor only when needed;
already-generated next floors are reused. Prior floors cannot be entered.

Resume preserves geography, completion, and pending encounters. Invalid location
references fall back to the floor's completed entrance. Discovery is derived,
not separately saved. Map-version recovery follows the
[save compatibility contract](../src/features/alchemy/shared/storage/MIGRATIONS.md#supported-baseline).

### Labyrinth room modifiers

Red modifiers strengthen the enemy; green modifiers include battle benefits and
destination services. Normal Combat rolls one red and one green, Elites/Bosses
two compatible reds and one green, support rooms one matching green, and Entrance
none. Native enemy Traits participate in compatibility checks. Stronger red
modifiers are restricted to Elites/Bosses. Campaign and Wildwood ignore these
room rules. Combat-specific effects follow [Labyrinth exceptions](#labyrinth-exceptions).

Shielded Arrival gives the enemy 6 starting Block. Sundered Guard removes 2
additional Block before each landed ability attack resolves damage. Unbinding Strike
Purges one random beneficial player status after each landed ability attack.
Bonus hits and periodic pulses trigger neither modifier. Self-Sacrifice also
requires a landed hit, including fully Blocked hits; Dodged hits cost no Health.
Soul Harvest's Purge outcome preserves any Leech authored on the ability. Ravenous
already grants attack Leech, and Thick Hide already halves Physical damage;
they remain the Labyrinth entries for those effects. Cinder Ward reuses the
native half-Burn rule. The other wards halve Poison, Bleed, Holy, Freeze,
Stun, or Nature damage.
Wards combine with existing native defenses and follow the ordinary damage
pipeline, including its status-buildup behavior.

Arms, Armor, Ring, and Amulet Hoards make all Gear reward choices match the
named family and use normal Basic/Astral relative weights. Astral, Unique,
and Trinket Hoards make the entire reward choice set the named tier. Premium
Hoards only roll on depth-eligible nodes; if their tier or unowned pool is
unavailable at victory, the reward uses the ordinary roll. Gold and material
bonuses remain the Generous, Scavenger, and Herbalist rules. Generous adds
50% of the victory Gold after its elite or boss bonus.

Card Shop themes survive refreshes. Gear specialties constrain ordinary and
Unique offers and fallbacks. Shop displays and transactions share prices; free
services retain their visit limits. Strong Spirits doubles Potion amounts and
matching description numbers while preserving probabilities, cost, and Consume.
Purchases use the actual shelf card; modifications survive acquisition, mixing,
and restoration. Trinket Shops draw from the unowned catalog. Collector’s
Favor discounts purchases and Fresh Curios waives refresh costs.

Golden Omen, Bountiful, and Enlightening select a Mystery event with at least
one choice that grants Gold, Materials, or XP respectively, then double the
matching amounts. Restful Discovery adds healing worth 15% of maximum Health
to each choice. The [Mystery visit rules](#mystery-visits) govern selection and resume.

Corruption chambers use the [altar rules](#corruption-altars) for their modifier and exit behavior.

## Brewing and Transmutation

[Visit interaction](./UI_BROWSING.md#campfire-and-transmutation) owns layout,
selection, feedback and completion presentation.

Campfires offer one free action, Rest or Brew, even at full Health. With at least
two Potions in the deck, Brew mixes two chosen Potion instances. Otherwise, choose one
of three standard Potions fixed for the visit, including a recovery or defense
option. Camp Kettle heals on either successful Brew. Hidden Purse and Herbal
Hearth grant their bonuses on Rest. Consumed Potions stay in the run deck.

The Alchemist sells Potions and offers three services, each usable once per visit.
Brew uses the same three-offer recipe as the Campfire. Mix combines two Potions,
and Distill strengthens one. Each service costs 40 Gold before discounts, charged
on confirmation. All standard Potions can be distilled. Mixed and previously
strengthened Potions remain eligible for brewing at later visits. Refreshing or
reloading preserves the Brew offers and spent services.

Potion mixing scales amounts in every chance branch, preserving probabilities and
all alternative descriptions. Same-ID ingredients double only with matching effects;
different-potency copies retain both effect lists so ingredient order cannot change
potency.

Distill adds 1 to supported beneficial numerical magnitudes, including Wishes;
cost, Consume, probabilities, draw counts, durations, and percentage effects stay
unchanged. Panacea restores 2 Health alongside its full cleanse; each distillation
adds 1 Health. A full-cleanse Potion without healing gains Restore 1 Health when
distilled. The Distillation talent's combat potency bonus is separate from the
Distill service.

Transmutation grants one free alteration per visit. Each eligible card rolls up to
three keywords from its own compatible pool, regardless of Hero class. Damage,
Buffs/Restoration (including Health and Leech), and Resources/Additions each
contribute one keyword when possible. When a group has no compatible keyword,
another group can fill its slot. A card with fewer than three compatible keywords offers each once.
Back and reload preserve the exact previews, including the source keyword chosen
for each conversion. A saved Companion addition still requires a summon in the
current deck.

Each new Labyrinth Transmutation node has one room modifier. Prismatic Crucible offers every compatible keyword for each card. A keyword Crucible guarantees its keyword within the normal three choices for each compatible card, preserving the other supported groups. Keyword Crucibles are eligible only when the deck can use that alteration as the floor is generated; later deck changes do not reroll the room or bypass card eligibility. All Crucibles retain one free alteration per visit and fixed saved previews. Campaign Transmutation keeps its normal offers.

Damage converts to another damage type; Block, Armor, Forge, and Thorns convert among themselves; positive Health restoration, Mana restoration, and Gold gains convert among themselves. Every occurrence of the randomly chosen compatible source keyword changes, including nested branches and repeats. Existing magnitudes, costs, probabilities, durations, and targeting remain unchanged. Conversions with unsupported conditions or scaling are excluded. Other keywords add their native mechanic: Wish 1, Leech on damage, Archery on attacks, Consume, a 50% chance to Dodge the next attack, or one Companion action when the deck contains a summon. Added effect lines respect Corruption's four-effect-line limit. Existing destination keywords are excluded.

Transmute commits the exact saved preview once. Cards keep their identity and artwork, gain the keyword's title prefix, and can be altered only once. Transmutation and Corruption are mutually exclusive. Strengthened standard Potions remain eligible; Mixed Potions are excluded.

## Universal reactions

A card action can release one reaction across all its hits, nested effects and full-card repeats. Either copy can release it. Direct attacks from played cards, eligible automatic plays and Companions can trigger attack finishers. Secondary damage repeats, retaliation, delayed pulses and extra ticks cannot initiate an attack finisher. Toxic Shock can trigger on a successful new Stun from any source.

**Setup** counts only the enemy's current stacks. Frostfire needs Burn, and Toxic Shock needs Poison, equal to 5% of the enemy's maximum Health; Venomflash needs Poison, and Bloodboil needs Burn, equal to 8% (rounded, minimum 1). Elites and bosses are judged by the Health they would have as ordinary enemies, so the requirement does not grow with their extra Health. Shatter and Rupture need only the control. Consecration needs any Bleed.

**Control bonuses** equal one eighth of the enemy's maximum Health (rounded, minimum 1), including the extra Health of elites and bosses. Freeze prepares separate bonuses for Shatter and Frostfire. Stun prepares Rupture and supplies Toxic Shock's bonus. Extending control does not refresh a spent bonus. Unused bonuses expire when control ends. Finishers preserve control duration.

| Reaction     | Trigger                                                                            | Effect                                                                                                                                                                                                                                                                          |
| ------------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shatter      | A positive, undodged Physical attack hits a Frozen enemy with Shatter ready.       | Strip all Block before mitigation, then deal the control bonus as Physical damage even if Armor absorbed the hit.                                                                                                                                                               |
| Frostfire    | A Freeze attack, even by multiplying, newly Freezes an enemy with enough Burn.     | Detonate Burn, deal the control bonus as Burn damage and strip all Armor. Quench Tongs ticks Burn first without spending it.                                                                                                                                                    |
| Rupture      | A Bleed attack deals Health damage to an already Stunned enemy with Rupture ready. | Detonate Bleed, including the Bleed just applied, deal the control bonus as Bleed damage and halve enemy healing for two enemy turns. The timer advances after regeneration, including on skipped turns. Haste does not advance it.                                             |
| Toxic Shock  | A new Stun lands on an enemy with enough Poison.                                   | Detonate Poison, deal the control bonus as Poison damage and halve every hit of the enemy's next attack. Utility actions and skipped turns preserve the penalty.                                                                                                                |
| Consecration | A Holy attack deals Health damage to an enemy that was already Bleeding.           | Detonate Bleed and gain Block equal to the Health the Holy hit removed, with normal Block rewards but without fight pacing a second time.                                                                                                                                       |
| Venomflash   | A Burn attack deals Health damage to an enemy with enough Poison.                  | Detonate Poison and Burn together, assigning Health loss to Poison first. Deal 25% of the enemy Health lost to scheduled Poison ticks as Burn damage (minimum 1) and Purge one enemy benefit with normal Purge rewards.                                                         |
| Bloodboil    | A Bleed attack deals Health damage to an enemy with enough Burn.                   | Detonate Burn and restore hero Health equal to the enemy's Bleed, including the Bleed just applied and any the same card detonates. The reaction itself leaves Bleed in place. The heal uses the Bleed shown, without fight pacing. Rupture takes priority when both are ready. |

Venomflash's tick total carries across phases and gaps in Poison. Scheduled ticks on skipped enemy turns count. Haste, extra ticks and detonations do not. Any reaction that detonates Poison clears it.

Tooltips on the enemy's status icons explain the reactions that status can set up, with the stacks and bonus for that enemy. Frozen and Stunned drop Shatter and Rupture once spent.

Attack finishers pay out after normal follow-ups and retaliation if both combatants survive. Each detonation pays all remaining ticks with their usual damage modifiers and rewards, including draw, Mana, Gold and pending Bleed Leech. Bonus damage rounds to the nearest whole point, with a minimum of 1. It bypasses Block and Armor and cannot critically hit, add buildup or trigger another reaction. Kill rewards pay once. See [status ticks and detonation](#status-ticks-and-detonation) for how combined damage and rewards are calculated.

Battle saves preserve earned preparation, spent control bonuses and pending reaction effects. See [reaction save compatibility](../src/features/alchemy/shared/storage/MIGRATIONS.md#reaction-finishers) for older saves.
