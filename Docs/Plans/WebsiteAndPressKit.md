---
status: active
updated: 2026-11-30
---

# Alchemy website and press kit

Build two static pages in an Alchemy-owned `Website/` directory and deploy that directory as its own Vercel project. The homepage should let a player watch **Knight and Blood Countess** and **wishlist Alchemy on Steam**. A writer landing directly on `/press/` should be able to describe the game accurately, download a usable image, and find the right credit in under a minute. Browser play is outside the brief.

## What to borrow from Trinket

The [Trinket homepage](https://trinketrpg.com/) pairs footage with an immediate store action, then lets interested players explore screenshots. Its [press kit](https://trinketrpg.com/press/) offers a copyable fact sheet, original images with captions, individual footage downloads, a ZIP, credits and contact. Reuse the accessible gallery, native video and download patterns from the Trinket repository’s `Website/` directory where they fit. Build the layouts around Alchemy’s landscape battles and Steam artwork. Give screenshots enough width to read the cards on desktop and open them at original size on mobile.

## The homepage

1. Open with the Alchemy wordmark, one sentence and a large, click-to-play trailer poster. Keep “Watch the trailer” and “Wishlist on Steam” visible together on a phone. A working pitch for copy review is “Build a deck around elemental reactions, fight alongside a companion, and bring each run’s rewards home.” Use a gameplay frame with the Knight, cards and Countess visible. Use the wide illustrated hero as supporting art and check its crop at phone width.
2. Tell the story in four actual screenshots. Lead with the Warlock and Phoenix triggering reactions, then show a fork in the Labyrinth, the Burn talent tree, and the Hunter’s Lodge. Explain one decision per image. For example, combining Freeze and Burn produces Frostfire. Name the three ways to play in one short section: a three-act Campaign, the branching Labyrinth and Wildwood Draft’s endless boss gauntlet.
3. Use a small row of figures that explain the variety of builds. Current full-game source defines **8 heroes**, **14 companions**, and **6 elemental reactions**. Recount against the public release candidate and confirm player access before using these in finished copy. Close with the Steam action and an easy-to-find press link.
4. Use one verified full-game Steam destination throughout. Keep the preview trailer usable while the public store URL is pending. The checked-in development App ID is 480. Before launch, open the actual product page signed out and check that it is Alchemy and offers wishlisting. Use distinct Steam campaign links for homepage and press referrals if measuring results.

## The press kit

| Section               | What a writer or creator can use                                                                                                                                                                                                                                                                      |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview              | One-line and short-paragraph descriptions, a plain-text fact sheet, and a permanent link to the full-game store page. Include the approved public developer credit, release status, platforms, languages, price when announced, and press email.                                                      |
| What is in the game   | Explain one elemental combo, how companions act in battle, the three modes, and what survives a run. Label full-game figures. If the Steam demo is public, give its own small entry for Act I on Novice with Knight, Rogue and Ranger.                                                                |
| Footage               | Embed the lead trailer and offer an MP4 download with runtime, dimensions and size. Offer the Warlock and Ranger films individually if cleared. Include captions for meaningful speech, lyrics and audio cues, with a downloadable text alternative.                                                  |
| Screenshots           | Include all current selections that pass the freshness review. Group battle and exploration separately from progression. Give each image a caption, an accessible description, an original PNG link and a clean filename.                                                                             |
| Artwork and downloads | Offer the transparent wordmark and text-free key art individually. Provide a press ZIP containing the fact sheet, contact, approved editorial-use terms, credits, captions, screenshots and art. Link video separately so a writer needing one image can skip hundreds of megabytes. Show file sizes. |

## Source material and decisions

- **Trailer.** The owner selected `Alchemy - Knight and Blood Countess - 2026-11-01.mp4` in Google Drive under `My Drive/Alchemy/Video/Trailers/`. The same folder holds `Warlock and Seraph` and `Ranger and Blight Treant` exports. The lead file is about 247 MB. Make a smaller web encode and poster from that master. Keep Drive as the source, and give viewers and press stable public media URLs on the site or its media host. Confirm Alchemy’s picture, music and sound-effect reuse terms before offering a creator download. The [store asset notes](../../steam/store-page/README.md) identify the open sound-effects review.
- **Images.** The [Steam asset inventory](../../steam/store-page/README.md) identifies eleven selected 1920 × 1080 captures, the 3840 × 1240 text-free hero and the transparent wordmark. Compare the selected shots with the current game before export. Recapture outdated UI and keep untouched originals for editorial use.
- **Facts.** Start from the [store descriptions](../../steam/store-copy.source.json), [game overview](../../README.md), [reaction definitions](../../src/lib/battle/reaction-definitions.ts), [hero roster](../../src/lib/game-data/characters.ts), [companion roster](../../src/lib/game-data/companions.ts) and [demo scope](../STEAM_DEMO.md). The [longer store copy](../../steam/store-page/store-copy-review.md) is a discussion draft. Confirm public platform, pricing, timing, languages, developer credit, contact and rights with the owner before release.
- **Maintenance.** Keep one reviewed set of facts and one media manifest with original files, captions, credit, sizes and release scope. Generate both pages, the text fact sheet and the ZIP inventory from those inputs. Review figures and media whenever a Steam store update changes what players can see. Translate settled player-facing copy and review each shipped language under the [localization workflow](../LOCALIZATION.md).

## Domain shortlist

Vercel’s public registrar returned these standard one-year USD quotes on November 30, 2026. Recheck the chosen spelling, registration price and renewal price before purchase. Source: [Vercel Registrar search](https://vercel.com/docs/domains/registrar-api#search-for-domains).

| Domain                 | First year | Annual renewal | Why choose it                                                    |
| ---------------------- | ---------: | -------------: | ---------------------------------------------------------------- |
| alchemydeck.com        |      $6.99 |         $12.03 | Short, easy to dictate and suggests the card game. First choice. |
| alchemydeckbuilder.com |      $6.99 |         $12.03 | Communicates the exact genre in a press link.                    |
| alchemythegame.com     |      $6.99 |         $12.03 | Keeps the title intact and works when spoken.                    |
| playalchemy.net        |      $9.99 |         $13.50 | Short “play Alchemy” address if a .net is preferred.             |
| playalchemy.games      |     $14.99 |         $31.00 | Reads naturally, with a higher recurring cost.                   |

The registrar also quoted alchemy.game at $349.99 for the first year and $366.77 to renew. One inexpensive canonical name is sufficient for both pages.

## Build and launch order

1. **Assemble the content.** Confirm the public credit and contact, Steam destination, claims and rights. Select the trailer poster and four homepage captures. Review plain-text copy first so both pages and the downloadable kit agree.
2. **Build a private preview.** Start from static HTML, CSS and a small gallery script. The existing [game deployment](../../vercel.json) rewrites all routes to the game. Use a dedicated marketing project with its root in `Website/` so direct visits to `/press/` resolve to the kit. Keep high-resolution downloads and masters out of the game bundle. Serve responsive thumbnails and a poster on first load. Load the film on request.
3. **Test two journeys.** On desktop and phone, play, pause, seek, enable captions and reach the correct Steam page. Starting at `/press/` in a signed-out window, copy the description, open an original image, download the ZIP, extract it, and match captions and credits to files. Check links, keyboard and Escape behavior, contrast, alt text, hero crops, file sizes and mobile loading. Verify each page’s title, social preview image and canonical URL.
4. **Publish after owner approval.** Requote and register the selected domain for the agreed term and renewal setting. Attach it to the marketing project, redirect the alternate www/apex hostname, verify HTTPS and repeat both journeys on the public domain. Link the website from the Steam listing when available and use the stable press URL in outreach. Schedule the next content review with the next store-page update.
