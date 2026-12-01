# Alchemy website

The public [Alchemy homepage](https://alchemythegame.com/) and [press kit](https://alchemythegame.com/press/) are static pages in the eight game languages. The independent Vercel project is `alchemy-marketing-site` under `talyen-s-projects`.

Run `python3 Website/build.py` in a repository checkout containing the selected Steam store assets. This prepares `Website/dist/` with the pages, media, original downloads and press ZIP. Preview that directory with `python3 -m http.server --directory Website/dist`. For an authorized release, build from the dedicated main checkout and deploy the contents of `Website/dist/` to the marketing project. The game has its own deployment.

[copy.json](./copy.json) contains the reviewed website wording. Check roster counts, modes, terminology and the pictured game states against the public build when updating the store page. Screenshot caption indexes correspond to the numeric Steam filenames. The selection omits captures 03 and 04 because their reaction feedback predates the current combat rules. The build writes the downloadable fact sheets, captions and kit from the same copy used by the pages.

The site uses the full illustrated Alchemy main menu logo. The press kit includes its original transparent PNG.

The November 1 Knight and Blood Countess export in the Alchemy Drive trailer folder supplies the film. The site serves a 1080p web copy, synchronized English lyrics and a transcript. The developer cleared the trailer and soundtrack for editorial coverage. Keep the public press address and credit in sync with the downloads. When the full-game Steam page accepts wishlists, replace the current “Coming to Steam” status with the verified store link on both pages and update the localized facts.
