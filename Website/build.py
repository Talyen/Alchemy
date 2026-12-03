"""Build the public static site from the reviewed game copy and press assets."""
import json
import re
import shutil
import subprocess
import sys
from html import escape
from pathlib import Path
from PIL import Image, ImageOps

root = Path(__file__).resolve().parent
dist = root / "dist"
repo = root.parent
optimized = repo / "src/assets/optimized"
domain = "https://alchemythegame.com"
email = "rymcintire@gmail.com"
video_path = "/media/knight-and-blood-countess.mp4"
author = "Ryan McIntire"
locales = repo / "src/lib/localization/locales"
languages = json.loads((locales / "languages.json").read_text())
catalog = json.loads((locales / "runtime.json").read_text())
hero_ids = ("knight", "rogue", "ranger", "wizard", "alchemist", "warlock", "druid", "wildcard")
companion_ids = ("wolf", "lizard-scout", "frost-whelp", "bear", "panther", "phoenix", "skeleton",
                 "pixie", "mana-moth", "will-o-wisp", "golden-retriever", "shield-scarab", "library-owl", "fox", "hedgehog")
roster = {
    "heroes": [(f"catalog.characters.{hero}.name", hero) for hero in hero_ids],
    "companions": [(f"catalog.cardLibrary.{companion}-companion.title",
                    ("risen-skeleton" if companion == "skeleton" else companion) + "-companion")
                   for companion in companion_ids],
}
other_trailers = (
    ("ranger-and-blight-treant", "trailerRanger"),
    ("warlock-and-seraph", "trailerWarlock"),
)
soundtrack = (
    ("blood-countess", "The Blood Countess - Boss Track.mp3", "One More Heartbeat"),
    ("blight-treant", "The Blight Treant.mp3", "A Second Scar"),
    ("seraph", "The Seraph - Be Not Afraid - Boss Song.mp3", "Be Not Afraid"),
    ("forge-golem", "The Forge Golem.mp3", "Rust Is My Crown"),
    ("frostwarden", "The Frostwarden.mp3", "What Freezes You"),
    ("iron-bear", "The Iron Bear.mp3", "A Stronger Shape"),
    ("stone-titan", "The Stone Titan - Stone Reclaims - Boss Song.mp3", "Stone Reclaims"),
)
boss_art = {key: optimized / ((key if key == "iron-bear" else "the-" + key) + ".webp") for key, _, _ in soundtrack}
press_art = (
    ("logo", "alchemy-logo.webp", "logo", "png"),
    ("wordmark", "wordmark.webp", "wordmark", "png"),
    ("keyArt", "hero.webp", "key-art", "png"),
    ("storeHeader", "press/store-header.webp", "store-header", "png"),
    ("verticalArt", "press/vertical-art.webp", "vertical-art", "png"),
    ("appIcon", "press/app-icon.webp", "app-icon", "png"),
)
copy = json.loads((root / "copy.json").read_text())
screens = {int(k): v for k, v in json.loads((root / "gallery-crops.json").read_text()).items()}
featured = (2, 10, 8, 7, 12, 13)
press_gallery = (
    ("combat", "galleryCombat", (2, 10, 11, 1, 15)),
    ("gear", "galleryGear", (7, 6, 8, 9, 16)),
    ("homestead", "homestead", (12, 13, 14, 5)),
)
press_order = tuple(number for _, _, group in press_gallery for number in group)
home_detail_shots = (12, 13)
catalog_keys = catalog["messages"].keys() | catalog["aliases"].keys()
card_count = sum(key.startswith("catalog.cardLibrary.") and key.endswith(".title") for key in catalog_keys)
trinket_count = sum(key.startswith("catalog.trinketLibrary.") and key.endswith(".title") for key in catalog_keys)
stats = ((card_count, "cards"), (6, "reactions"), (200, "talents"), (len(hero_ids), "heroes"), (trinket_count, "trinkets"), (len(companion_ids), "companions"))
press_stat_groups = (
    ("combat", ("cards", "reactions"), ("fireball", "frostbolt", "blackjack")),
    ("progression", ("talents", "trinkets"), ("talent-forge", "lucky-clover")),
    ("party", ("heroes", "companions"), ("ranger", "wolf-companion")),
)
homestead_features = (
    ("Buildings", "alchemy-lab"),
    ("Farm", "wheat-field"),
    ("Research", "detect-magic"),
    ("Bonds", "companion-sanctuary"),
)
damage_types = ("Burn", "Freeze", "Stun", "Poison", "Bleed", "Physical", "Holy", "Nature")
example_cards = (
    "fireball", "frostbolt", "blackjack", "poison-dagger", "mana-potion",
    "fangs", "stab", "blessed-aegis", "lightning-bolt", "hedgehog-companion",
)
other_keywords = ("Mana", "Health", "Block", "Armor", "Forge", "Dodge", "Thorns",
                  "Archery", "Consume", "Wish", "Leech", "Gold", "Companion")
keyword_ids = {name: name.lower() for name in (*damage_types, *other_keywords)} | {"Stunned": "stun"}
# Order the ingredients for the illustrated example; the description explains the trigger.
reactions = (
    ("Frostfire", "Burn", "Freeze"),
    ("Shatter", "Freeze", "Physical"),
    ("Rupture", "Stun", "Bleed"),
    ("ToxicShock", "Poison", "Stun"),
    ("Consecration", "Bleed", "Holy"),
    ("Venomflash", "Poison", "Burn"),
)
assert set(languages) == set(copy) and len(press_order) == len(screens) and set(press_order) == screens.keys()
assert set(hero_ids) == {key.split(".")[2] for key in (*catalog["messages"], *catalog["aliases"]) if key.startswith("catalog.characters.") and key.endswith(".name")}
assert set(companion_ids) == {key.split(".")[2] for key in catalog["aliases"] if key.startswith("catalog.companionLibrary.") and key.endswith(".title")}
assert all(set(t) == set(copy["en"]) and len(t["screenshotCaptions"]) == max(screens) for t in copy.values())

icons = {
    "arrow": '<path d="M4 12h15m-6-6 6 6-6 6"/>',
    "download": '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
    "close": '<path d="m6 6 12 12M18 6 6 18"/>',
    "previous": '<path d="m14.5 5-7 7 7 7"/>',
    "next": '<path d="m9.5 5 7 7-7 7"/>',
    "menu": '<path d="M3 6h18M3 12h18M3 18h18"/>',
    "globe": '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
    "chevron": '<path d="m6 9 6 6 6-6"/>',
    "mail": '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="m4 7 8 6 8-6"/>',
    "film": '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m10 8 6 4-6 4z"/>',
    "image": '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1"/><path d="m3 17 5-4 4 3 4-6 5 7"/>',
    "music": '<path d="M9 18V5l11-2v13"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/>',
    "zoom": '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/>',
    "play": '<polygon points="7 4 20 12 7 20 7 4" fill="currentColor" stroke="none"/>',
    "pause": '<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>',
    "copy": '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    "check": '<path d="M5 13l4 4L19 7"/>',
}

def icon(name):
    return f'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">{icons[name]}</svg>'


def format_duration(seconds):
    total = max(0, round(seconds))
    minutes, secs = divmod(total, 60)
    return f"{minutes}:{secs:02d}"


def audio_duration(path):
    for cmd in (
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        ["afinfo", str(path)],
    ):
        try:
            out = subprocess.check_output(cmd, text=True, stderr=subprocess.DEVNULL)
        except (OSError, subprocess.CalledProcessError):
            continue
        match = re.search(r"estimated duration:\s*([0-9.]+)", out) if cmd[0] == "afinfo" else re.search(r"([0-9.]+)", out)
        if match:
            secs = float(match.group(1))
            return secs, format_duration(secs)
    return 0.0, "0:00"


def route(lang, press=False):
    return ("/" if lang == "en" else f"/{lang}/") + ("press/" if press else "")


def caption(t, n):
    return escape(t["screenshotCaptions"][n - 1])


def facts(t, lang):
    lines = [
        "Alchemy", t["factsDescription"], "",
        f'{t["platform"]}: Windows (Steam)', f'{t["status"]}: {t["statusValue"]}',
        f'{t["releaseLabel"]}: {t["releaseValue"]}',
        f'{t["format"]}: {t["singlePlayer"]}', f'{t["genreLabel"]}: {t["genre"]}',
        f'{t["languagesLabel"]}: {t["languagesValue"]}',
        " / ".join(f"{number} {t[key]}" for number, key in stats),
        "", t["keyFeaturesTitle"] + ":",
        *(f"- {item}" for item in t["keyFeatures"]),
        "", t["campaign"] + ": " + t["campaignDesc"], t["labyrinth"] + ": " + t["labyrinthDesc"],
        t["wildwood"] + ": " + t["wildwoodDesc"], "",
        t["developer"] + ": " + author, t["contactLabel"] + ": " + email,
        domain + route(lang), domain + route(lang, True), "", t["rights"],
    ]
    return "\n".join(lines) + "\n"


def img(src, alt="", **attrs):
    tags = " ".join(f'{k}="{escape(str(v), quote=True)}"' for k, v in attrs.items())
    return f'<img src="{src}" alt="{alt}" {tags}>'


def brand(home):
    return f'<a class="brand" href="{home}">{img("/media/wordmark.webp", "Alchemy", width=1100, height=359)}</a>'


def header(t, lang, press):
    home = route(lang)
    press_url = route(lang, True)
    options = "".join(f'<li><a href="{route(k, press)}" lang="{k}" hreflang="{k}" {"aria-current=page" if k == lang else ""}>{v["name"]}</a></li>' for k, v in languages.items())
    destinations = (
        [(home, "navHome"), ("#trailer", "navTrailer"), ("#overview", "navOverview"),
         ("#content", "navContent"), ("#screenshots", "navGallery"), ("#artwork", "artwork"), ("#contact", "contact")]
        if press else [("#modes", "navModes"), ("#heroes", "heroes"), ("#game", "cardsTitle"), ("#homestead", "homestead"), ("#screens", "navGallery"), (press_url, "pressKit")]
    )
    links = "".join(f'<a href="{url}">{t[key]}</a>' for url, key in destinations)
    return f'''<a class="skip" href="#main">{t['skip']}</a><header class="mast"><div class="shell mast-inner">
{brand(home)}<nav class="main-nav" aria-label="{t['navMain']}">{links}</nav>
<details class="compact-nav"><summary aria-label="{t['navMain']}">{icon("menu")}</summary><nav aria-label="{t['navMain']}">{links}</nav></details>
<details class="language"><summary aria-label="{t["language"]}">{icon("globe")}<span>{lang.split("-")[0].upper()}</span>{icon("chevron")}</summary><ul>{options}</ul></details></div></header>'''


def archive_link(url, label, variant="outline"):
    return f'<a href="{url}" class="button {variant}" download>{icon("download")}<span>{label}<small class="file-spec">ZIP / {size(url)}</small></span></a>'


def player(t, url=video_path, poster="/media/trailer-poster.webp", title_key="trailerKnight", *, priority=False):
    captions = "/media/trailer.en.vtt" if url == video_path else url.removesuffix(".mp4") + ".en.vtt"
    preload = "metadata" if priority else "none"
    priority_attr = ' data-preload="priority"' if priority else ' data-preload="lazy"'
    return f'''<div class="video-frame"><video controls playsinline preload="{preload}"{priority_attr} poster="{poster}" aria-label="Alchemy: {t[title_key]}">
<source src="{url}" type="video/mp4"><track kind="captions" src="{captions}" srclang="en" label="English">
<a href="{url}">{t['downloadTrailer']}</a></video>
<button type="button" class="video-play" aria-label="{t['play']}: {t[title_key]}" hidden>{icon("play")}</button></div>'''


def home_trailer_switcher(t):
    items = (
        (video_path, "/media/trailer-poster.webp", "/media/trailer.en.vtt", "trailerKnight"),
        *(
            (f"/media/trailers/{slug}.mp4", f"/media/trailers/{slug}.webp", f"/media/trailers/{slug}.en.vtt", title_key)
            for slug, title_key in other_trailers
        ),
    )
    buttons = "".join(
        f'<button type="button" class="trailer-tab" data-src="{url}" data-poster="{poster}" data-captions="{captions}" '
        f'data-title="{t[title_key]}" aria-pressed="{"true" if index == 0 else "false"}">{t[title_key]}</button>'
        for index, (url, poster, captions, title_key) in enumerate(items)
    )
    return f'<div class="trailer-switcher" role="group" aria-label="{t["moreTrailers"]}">{buttons}</div>'


def gallery_dialog(t):
    return f'''<dialog id="viewer" closedby="any" aria-label="{t['gallery']}">
<div class="dialog-head"><span id="position"></span><div class="controls">
<button class="icon-button" data-step="-1" aria-label="{t['previous']}">{icon("previous")}</button>
<button class="icon-button" data-step="1" aria-label="{t['next']}">{icon("next")}</button>
<button class="icon-button" data-close autofocus aria-label="{t['close']}">{icon("close")}</button>
</div></div>
<img id="view-image" alt="">
<div class="dialog-foot"><p id="view-caption" role="status"></p><a id="original" download>{t['downloadOriginal']} (PNG)</a></div>
</dialog>'''


def shot(t, lang, n):
    screen = screens[n]
    name = screen["stem"]
    left, top, right, bottom = screen["box"]
    cap = caption(t, n)
    preview = f'/media/screens/{name}.webp'
    source = f'/media/screens/{screen["thumb"]}.webp' if "thumb" in screen else preview
    width, height = screen.get("thumbSize", (right-left, bottom-top))
    return f'''<figure class="shot"><a class="open-shot hover-frame" href="/downloads/details/{name}.png" data-preview="{preview}" aria-label="{cap} {t['fullSize']}">{img(source, cap, loading='lazy', width=width, height=height)}<span class="shot-zoom" aria-hidden="true">{icon("zoom")}</span></a><figcaption>{keyword_text(t, lang, cap)}</figcaption></figure>'''

def keyword_art(name):
    return img(f"/media/keywords/{name.lower()}.webp", loading="lazy", width=320, height=320)


def keyword_icon(name):
    return f'<svg class="keyword-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><use href="/media/keyword-icons.svg#{name.lower()}"></use></svg>'


def keyword_label(t, name):
    return f'<span class="keyword kw-{name.lower()}">{keyword_icon(name)}{t["keyword"+name]}</span>'


def keyword_text(t, lang, text):
    labels = {t["keyword" + name]: name.lower() for name in (*damage_types, *other_keywords)}
    labels.update({escape(form): keyword for keyword, forms in t["keywordForms"].items() for form in forms})
    colors = {label.casefold(): keyword for label, keyword in labels.items()}
    alternatives = "|".join(re.escape(label) for label in sorted(labels, key=len, reverse=True))
    pattern = alternatives if lang in {"ja", "zh-Hans"} else r"(?<!\w)(?:" + alternatives + r")(?!\w)"

    def highlight(match):
        word = match[0]
        color = colors.get(word.casefold())
        return f'<span class="keyword-term kw-{color}">{word}</span>' if color else word

    return re.sub(pattern, highlight, text, flags=re.IGNORECASE)


def card_example(t, card, lang):
    key = f"catalog.cardLibrary.{card}"
    title = catalog_name(key + ".title", lang)
    locale = catalog["languages"].index(lang)
    effects = []
    for alias, message in catalog["aliases"].items():
        if alias.startswith(key + ".line"):
            translations = catalog["messages"][message["id"]]
            # The tag numbers identify the same keywords even when the translation reorders or inflects them.
            colors = {index: keyword_ids[word] for index, word in re.findall(r"<keyword(\d+)>(.*?)</keyword\1>", translations[0])}
            line = escape(translations[locale])
            line = re.sub(r"\{\{(\w+)\}\}", lambda match: escape(str(message["values"][match[1]])), line)
            effects.append(re.sub(
                r"&lt;keyword(\d+)&gt;(.*?)&lt;/keyword\1&gt;",
                lambda match: f'<strong class="keyword-term kw-{colors[match[1]]}">{match[2]}</strong>',
                line,
            ))
    assert effects, f"Missing card effects: {card}"
    description = "".join(f"<p>{line}</p>" for line in effects)
    with Image.open(optimized / f"{card}.webp") as original:
        width, height = original.size
    art = img(f"/media/cards/{card}.webp", loading="lazy", width=width, height=height)
    tooltip = f"card-tooltip-{card}"
    return f'''<article class="card-example">
<button type="button" class="card-example-trigger hover-frame" aria-label="{title}" aria-describedby="{tooltip}">{art}</button>
<span class="card-example-name" aria-hidden="true">{title}</span>
<div class="card-tooltip" id="{tooltip}" role="tooltip" hidden><div class="card-tooltip-copy">
<p class="card-tooltip-title" aria-hidden="true">{keyword_text(t, lang, title)}</p>{description}</div></div></article>'''


def cards_section(t, lang):
    examples = "".join(card_example(t, card, lang) for card in example_cards)
    intro = t["cardsIntro"].format(cards=card_count, examples=len(example_cards))
    tiles = "".join(
        f'''<article class="damage hover-frame kw-{name.lower()}">{keyword_art(name)}<div class="damage-copy">
<h4>{keyword_label(t, name)}</h4><p>{keyword_text(t, lang, t["keyword"+name+"Desc"])}</p></div></article>'''
        for name in damage_types
    )
    glossary = "".join(
        f'<div><dt>{keyword_label(t, name)}</dt><dd>{keyword_text(t, lang, t["keyword"+name+"Desc"])}</dd></div>'
        for name in other_keywords
    )
    choices = []
    for index, (name, first, second) in enumerate(reactions):
        radio = "reaction-" + name.lower()
        title = t["reaction"+name]
        first_type = f'<div class="ingredient"><span class="ingredient-icon kw-{first.lower()}">{keyword_icon(first)}</span><strong class="keyword-term kw-{first.lower()}">{t["keyword"+first]}</strong></div>'
        second_type = f'<div class="ingredient"><span class="ingredient-icon kw-{second.lower()}">{keyword_icon(second)}</span><strong class="keyword-term kw-{second.lower()}">{t["keyword"+second]}</strong></div>'
        choices.append(f'''<div class="reaction-choice" style="--slot:{index+1};--mobile-row:{index//3+1};--mobile-slot:{index%3+1}">
<input type="radio" id="{radio}" name="reaction" aria-controls="{radio}-panel" {"checked" if index == 0 else ""}>
<label for="{radio}">{title}</label>
<div class="reaction-panel" id="{radio}-panel" role="region" aria-label="{title}"><div class="ingredients">{first_type}<span class="join" aria-hidden="true">+</span>{second_type}</div>
<span class="reaction-arrow" aria-hidden="true">→</span><div class="payoff"><h4>{title}</h4><p>{keyword_text(t, lang, t["reaction"+name+"Desc"])}</p></div></div></div>''')
    return f'''<section class="charcoal block" id="game" aria-labelledby="cards-heading"><div class="shell">
<div class="section-title"><h2 id="cards-heading">{t["cardsTitle"]}</h2></div>
<p class="section-intro">{keyword_text(t, lang, intro)}</p>
<div class="card-examples">{examples}</div>
<h3 class="keyword-heading">{t["mechanicsTitle"]}</h3>
<p class="section-intro">{keyword_text(t, lang, t["mechanicsIntro"])}</p><div class="damage-grid">{tiles}</div>
<details class="glossary"><summary>{t["otherKeywords"]}{icon("chevron")}</summary><dl>{glossary}</dl></details>
<div class="reaction-guide"><h3 id="reaction-heading">{t["reactionTitle"]}</h3><p class="section-intro">{keyword_text(t, lang, t["reactionIntro"])}</p>
<div class="reaction-board" role="radiogroup" aria-labelledby="reaction-heading">{"".join(choices)}</div></div>
</div></section>'''


def stat_band(t, lang):
    items = "".join(
        f'<li class="stat-{key}">{img("/media/stats/"+key+".webp", width=192, height=192)}'
        f'<b>{number}</b><span>{t[key]}</span></li>' for number, key in stats
    )
    return f'<section id="content" class="stat-band" aria-label="{t["gameHeading"]}"><div class="shell"><ul class="stats">{items}</ul></div></section>'


def press_stats(t, lang):
    counts = {key: count for count, key in stats}
    panels = []
    for group, keys, artwork in press_stat_groups:
        values = "".join(f'<li class="stat-{key}"><b>{counts[key]}</b><span>{t[key]}</span></li>' for key in keys)
        art = "".join(img(f"/media/editorial/{name}.webp", loading="lazy") for name in artwork)
        panels.append(f'<div class="press-stat press-stat-{group}"><div class="press-stat-art">{art}</div><ul>{values}</ul></div>')
    return f'''<section id="content" class="ink block" aria-labelledby="content-title"><div class="shell">
<div class="section-title"><h2 id="content-title">{t["pressContent"]}</h2></div>
<div class="press-stats-grid">{"".join(panels)}</div></div></section>'''


def homestead_section(t, lang):
    cards = []
    for name, art in homestead_features:
        title = keyword_text(t, lang, t["homestead" + name])
        detail = keyword_text(t, lang, t["homestead" + name + "Desc"])
        cards.append(f'''<article class="homestead-feature hover-frame homestead-{name.lower()}">
{img("/media/editorial/"+art+".webp", loading="lazy")}
<div><h3>{title}</h3><p>{detail}</p></div></article>''')
    return f'''<section class="ink block" id="homestead" aria-labelledby="homestead-title"><div class="shell">
<div class="section-title"><h2 id="homestead-title">{t["homestead"]}</h2></div>
<p class="section-intro">{keyword_text(t, lang, t["homesteadIntro"])}</p><div class="homestead-grid">{"".join(cards)}</div>
</div></section>'''


def steam_status(t):
    before, platform, after = t["steamSoon"].partition("Steam")
    assert platform, "The localized Steam status must include the platform name."
    logo = img("/media/steam-logo.png", "Steam", width=890, height=269)
    prefix = f'<span>{before.strip()}</span>' if before else ""
    suffix = f'<span>{after.strip()}</span>' if after else ""
    return f'<span class="steam">{prefix}{logo}{suffix}</span>'


def catalog_name(key, lang):
    if key in catalog["aliases"]:
        key = catalog["aliases"][key]["id"]
    text = catalog["messages"][key][catalog["languages"].index(lang)]
    return escape(re.sub(r"</?keyword[0-9]+>", "", text), quote=True)


def roster_section(t, lang):
    groups = []
    for group, people in roster.items():
        items = []
        for name, art in people:
            role = (
                f'<small class="roster-role">{catalog_name(f"catalog.characters.{art}.role", lang)}</small>'
                if group == "heroes" else ""
            )
            items.append(
                f'<li><div class="hover-frame">'
                f'{img("/media/roster/"+art+".webp", width=288, height=360, loading="lazy")}'
                f'</div><span>{catalog_name(name, lang)}</span>{role}</li>'
            )
        grid = f'<ul class="roster-grid">{"".join(items)}</ul>'
        intro = f'<p class="section-intro">{keyword_text(t, lang, t["companionsIntro"])}</p>' if group == "companions" else ""
        if group == "companions":
            grid = f'<div class="companion-strip-frame"><div class="companion-strip" role="group" aria-labelledby="companions-title" tabindex="0">{grid}</div></div>'
        groups.append(f'''<section class="roster-group roster-{group}" id="{group}" aria-labelledby="{group}-title">
<div class="section-title"><h2 id="{group}-title">{t[group]}</h2></div>
{intro}{grid}</section>''')
    return f'<div class="ink block roster-section"><div class="shell">{"".join(groups)}</div></div>'


def closing_band(t, lang):
    press = route(lang, True)
    return f'''<section class="charcoal block closing-band" aria-labelledby="closing-title"><div class="shell closing-inner">
<div class="section-title"><h2 id="closing-title">{t["closingHeading"]}</h2></div>
<p class="section-intro">{t["closingIntro"]}</p>
<div class="closing-actions">{steam_status(t)}<a class="button outline" href="{press}">{icon("film")}<span>{t["pressKit"]}</span></a><a class="button outline" href="mailto:{email}">{icon("mail")}<span>{t["contactAction"]}</span></a></div>
</div></section>'''


def home_page(t, lang):
    press = route(lang, True)
    return f'''<main id="main"><section class="hero">
<img class="hero-art" src="/media/hero.webp" alt="" fetchpriority="high" width="2400" height="775">
<div class="shell hero-inner"><div class="hero-copy"><h1>{img("/media/alchemy-logo.webp","Alchemy",width=1200,height=896)}</h1><p class="genre">{t['genre']}</p><p class="pitch">{keyword_text(t, lang, t['heroPitch'])}</p>
{steam_status(t)}</div>
<div class="hero-media"><figure class="feature-film" id="trailer">{player(t, priority=True)}</figure>{home_trailer_switcher(t)}</div></div></section>
{stat_band(t, lang)}
<section class="ink block" id="modes"><div class="shell"><div class="section-title"><h2>{t['modesHeading']}</h2></div><div class="modes">
{''.join(f'<article><div class="mode-image hover-frame">{img("/media/mode-"+file+".webp",loading="lazy",width=900,height=672)}</div><h3>{t[key]}</h3><p>{keyword_text(t, lang, t[key+"Desc"])}</p></article>' for file,key in [('campaign','campaign'),('labyrinth','labyrinth'),('wildwood','wildwood')])}</div></div></section>
{roster_section(t, lang)}{cards_section(t, lang)}{homestead_section(t, lang)}
<section class="charcoal block" id="screens"><div class="shell"><div class="section-title"><h2>{t["screenshots"]}</h2></div>
<p class="section-meta"><a class="text-link" href="{press}#screenshots">{t["seeAll"]}{icon("arrow")}</a></p>
<div class="home-shots">{''.join(shot(t, lang, n) for n in featured if n not in home_detail_shots)}</div>
<div class="home-shots portrait-shots">{''.join(shot(t, lang, n) for n in home_detail_shots)}</div></div></section>
{soundtrack_section(t, lang)}{closing_band(t, lang)}</main>{gallery_dialog(t)}'''


def size(url):
    return f'{(root / url.lstrip("/")).stat().st_size / 1_000_000:.1f} MB'


def press_videos(t):
    videos = []
    for slug, title_key in other_trailers:
        url = f"/media/trailers/{slug}.mp4"
        poster = f"/media/trailers/{slug}.webp"
        title = t[title_key]
        videos.append(f'''<article><figure class="feature-film">{player(t, url, poster, title_key)}</figure>
<h3>{title}</h3><div class="small-links"><a href="{url}" download aria-label="{t["downloadTrailer"]} (MP4) / {title}">{t["downloadTrailer"]} (MP4)</a><a href="/media/trailers/{slug}.en.vtt" download aria-label="{t["captions"]} (EN) / {title}">{t["captions"]} (EN)</a></div></article>''')
    return f'''<section class="ink block" id="trailers"><div class="shell">
<div class="section-title"><h2>{t["moreTrailers"]}</h2></div>
<div class="press-trailers">{"".join(videos)}</div></div></section>'''


soundtrack_durations = {}


def get_track_duration(key, filename):
    if key not in soundtrack_durations:
        soundtrack_durations[key] = audio_duration(repo / "public/Music" / filename)
    return soundtrack_durations[key]


def soundtrack_section(t, lang, *, press=False):
    tracks = []
    for key, filename, song in soundtrack:
        name = catalog_name(f"catalog.enemyBestiary.{key}.title", lang)
        subtitle = f'<p lang="en">{song}</p>' if song else ""
        url = f"/media/soundtrack/{key}.mp3"
        duration_sec, duration_label = get_track_duration(key, filename)
        with Image.open(boss_art[key]) as original:
            width, height = original.size
        download = (
            f'<a class="text-link" href="{url}" download aria-label="{t["download"]} MP3 / {name}">'
            f'{icon("download")}{t["download"]} MP3</a>' if press else ""
        )
        tracks.append(f'''<li class="track hover-frame">
{img(f"/media/bosses/{key}.webp", loading="lazy", width=width, height=height)}
<div class="track-body"><div><h3 id="track-{key}">{name}</h3>{subtitle}</div>
<div class="audio-ui" data-duration="{duration_sec:.2f}" data-play-label="{t['play']}" data-pause-label="{t['pause']}" data-track-name="{name}">
<audio aria-labelledby="track-{key}" controls controlslist="nodownload" preload="none" src="{url}"></audio>
<div class="audio-bar" hidden>
<button type="button" class="audio-toggle" aria-label="{t['play']}: {name}"><span class="icon-play">{icon("play")}</span><span class="icon-pause" hidden>{icon("pause")}</span></button>
<input type="range" class="audio-seek" min="0" max="1000" value="0" aria-label="{t['seek']}: {name}">
<span class="audio-time"><span class="audio-current">0:00</span> / <span class="audio-total">{duration_label}</span></span>
</div></div>
{download}</div></li>''')
    tone = "charcoal" if press else "ink"
    return f'''<section class="{tone} block" id="soundtrack" aria-labelledby="soundtrack-title"><div class="shell">
<div class="section-title"><h2 id="soundtrack-title">{t["soundtrack"]}</h2></div>
<p class="section-intro">{t["soundtrackIntro"]}</p>
<ul class="soundtrack">{"".join(tracks)}</ul></div></section>'''


def press_screenshots(t, lang):
    links = "".join(f'<a href="#screenshots-{section}">{t[key]}</a>' for section, key, _ in press_gallery)
    groups = "".join(f'''<section class="gallery-group" id="screenshots-{section}" aria-labelledby="gallery-{section}-title">
<h3 id="gallery-{section}-title">{t[key]}</h3>
<div class="press-shots">{''.join(shot(t, lang, n) for n in numbers)}</div></section>'''
                     for section, key, numbers in press_gallery)
    return f'''<section class="charcoal block" id="screenshots"><div class="shell">
<div class="section-title"><h2>{t['screenshots']}</h2></div>
<div class="gallery-tools">{archive_link("/downloads/alchemy-screenshots.zip", t["downloadScreenshots"])}
<nav class="gallery-index" aria-label="{t["galleryCategories"]}">{links}</nav></div>
{groups}</div></section>'''


def art_spec(url, extension):
    path = root / url.lstrip("/")
    with Image.open(path) as image:
        dims = f"{image.width}×{image.height}"
    return f"{extension.upper()} · {dims} · {size(url)}"


def press_page(t, lang):
    kit = "/downloads/alchemy-press-kit.zip"
    fact_url = route(lang,True)+"facts.txt"
    rows = [
        ("genreLabel", t["genre"]),
        ("platform", "Windows (Steam)"),
        ("format", t["singlePlayer"]),
        ("status", t["statusValue"]),
        ("releaseLabel", t["releaseValue"]),
        ("languagesLabel", t["languagesValue"]),
        ("developer", author),
        ("websiteLabel", f'<a href="{domain}{route(lang)}">alchemythegame.com</a>'),
    ]
    facts_rows = "".join(f'<div><dt>{t[key]}</dt><dd>{value}</dd></div>' for key,value in rows)
    feature_items = "".join(f'<li>{keyword_text(t, lang, escape(item))}</li>' for item in t["keyFeatures"])
    resources = (
        (fact_url, "factSheet", "download", "download"),
        ("#trailers", "moreTrailers", "film", ""),
        ("#screenshots", "screenshots", "image", ""),
        ("#artwork", "artwork", "image", ""),
        ("#soundtrack", "soundtrack", "music", ""),
        ("#contact", "contactLabel", "mail", ""),
    )
    resource_links = "".join(f'<a href="{url}" {attribute}>{icon(symbol)}<span>{t[key]}</span></a>'
                             for url, key, symbol, attribute in resources)
    artwork = []
    artwork_formats = " / ".join(sorted({item[-1].upper() for item in press_art}))
    for key, thumb, file, extension in press_art:
        url = f"/downloads/alchemy-{file}.{extension}"
        spec = art_spec(url, extension)
        artwork.append(f'''<article><a class="art-download" href="{url}" download aria-label="{t["download"]} / {t[key]} ({spec})">
<span class="art-frame {key}">{img("/media/"+thumb, loading="lazy")}</span>
<h3>{t[key]}</h3><span class="art-spec file-spec">{spec}</span><span class="text-link">{icon("download")}{t["download"]}</span></a></article>''')
    return f'''<main id="main"><section class="press-hero" id="trailer"><div class="shell press-hero-inner">
<div class="press-heading"><h1>{t['pressHeading']}</h1><p>{keyword_text(t, lang, t['pressIntro'])}</p></div>
<figure class="feature-film">{player(t, priority=True)}</figure>
<div class="small-links press-trailer-files"><a href="{video_path}" download aria-label="{t['downloadTrailer']} (MP4)">{t['navTrailer']} (MP4)</a><a href="/media/trailer.en.vtt" download>{t['captions']} (EN)</a><a href="/media/trailer.txt">{t['transcript']} (EN)</a></div>
</div></section>
<div class="press-resource-band"><nav class="shell press-resources" aria-label="{t['pressResources']}">{archive_link(kit, t["downloadKit"], "red")}{resource_links}</nav></div>
<section class="charcoal block" id="overview"><div class="shell">
<div class="section-title"><h2>{t['overview']}</h2></div>
<p class="section-intro intro">{keyword_text(t, lang, t['factsDescription'])}</p>
<div class="press-features"><h3>{t['keyFeaturesTitle']}</h3><ul>{feature_items}</ul></div>
<dl>{facts_rows}</dl></div></section>
{press_videos(t)}{press_stats(t, lang)}{press_screenshots(t, lang)}
<section class="charcoal block art-section" id="artwork"><div class="shell"><div class="section-title"><h2>{t['artwork']}</h2></div>
<p class="section-meta file-spec">{artwork_formats}</p><div class="press-art">{"".join(artwork)}</div></div></section>
{soundtrack_section(t, lang, press=True)}
<section class="ink block" id="contact"><div class="shell">
<div class="section-title"><h2>{t['contactLabel']}</h2></div>
<div class="press-contact-card"><p class="press-contact-author">{author}</p>
<div class="press-contact-actions"><a class="button outline press-email" href="mailto:{email}">{icon('mail')}<span id="press-email-address">{email}</span></a>
<span class="copy"><button type="button" class="button outline copy-button" command="--copy" commandfor="press-email-address" data-copied-label="{t['copied']}" data-failed-label="{t['copyFailed']}" aria-label="{t['copyEmail']}">{icon('copy')}{icon('check')}</button><span class="copy-tip" role="status"></span></span></div></div>
<div class="press-usage"><h3>{t['editorialUse']}</h3><p>{t['rights']}</p></div>
</div></section></main>{gallery_dialog(t)}'''


def render(lang, press):
    t = {k: escape(v, quote=True) if isinstance(v, str) else v for k,v in copy[lang].items()}
    path = route(lang,press)
    canonical = domain + path
    title = t['pressHeading'] if press else "Alchemy | " + t["genre"]
    desc = t['pressIntro'] if press else t['heroPitch']
    alternates = "".join(f'<link rel="alternate" hreflang="{k}" href="{domain+route(k,press)}">' for k in languages)
    footer_nav = (
        f'<a href="{route(lang)}">{t["navHome"]}</a><a href="#contact">{t["contact"]}</a>'
        if press else f'<a href="{route(lang,True)}">{t["pressKit"]}</a><a href="{route(lang,True)}#contact">{t["contact"]}</a>'
    )
    return f'''<!doctype html><html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#171416"><title>{title}</title><meta name="description" content="{desc}"><link rel="canonical" href="{canonical}">{alternates}<link rel="alternate" hreflang="x-default" href="{domain+route("en",press)}"><meta property="og:title" content="{title}"><meta property="og:type" content="website"><meta property="og:description" content="{desc}"><meta property="og:url" content="{canonical}"><meta property="og:image" content="{domain}/media/social.jpg"><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/media/favicon.png"><link rel="preload" href="/media/fonts/Inter.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/site.css"><script type="module" src="/site.js"></script></head><body>{header(t,lang,press)}{press_page(t,lang) if press else home_page(t,lang)}<footer><div class="shell footer-inner">{brand(route(lang))}<span>© {author}</span>{footer_nav}<p class="steam-legal">{t["steamLegal"]}</p></div></footer></body></html>'''


def prepare_site_art():
    fonts = dist / "media/fonts"
    fonts.mkdir()
    shutil.copyfile(repo / "public/fonts/Inter.woff2", fonts / "Inter.woff2")
    cards = dist / "media/cards"
    cards.mkdir()
    for card in example_cards:
        shutil.copyfile(optimized / f"{card}.webp", cards / f"{card}.webp")
    portraits = dist / "media/roster"
    portraits.mkdir()
    for group in roster.values():
        for _, art in group:
            with Image.open(optimized / f"{art}.webp") as original:
                image = ImageOps.fit(original, (288, 360), method=Image.Resampling.LANCZOS, centering=(0.5, 0.35))
                image.save(portraits / f"{art}.webp", quality=84)
    editorial = dist / "media/editorial"
    editorial.mkdir()
    art_names = {art for _, _, artwork in press_stat_groups for art in artwork}
    art_names.update(art for _, art in homestead_features)
    for art in sorted(art_names):
        with Image.open(optimized / f"{art}.webp") as original:
            original.thumbnail((820, 640), Image.Resampling.LANCZOS)
            original.save(editorial / f"{art}.webp", quality=84)
    music = dist / "media/soundtrack"
    music.mkdir()
    bosses = dist / "media/bosses"
    bosses.mkdir()
    for slug, name, _ in soundtrack:
        shutil.copy2(repo / "public/Music" / name, music / f"{slug}.mp3")
        shutil.copyfile(boss_art[slug], bosses / f"{slug}.webp")


def build():
    (root / "facts.txt").write_text(facts(copy["en"], "en"))
    captions = [f'details/{screens[n]["stem"]}.png: {copy["en"]["screenshotCaptions"][n-1]}' for n in press_order]
    (root / "captions.txt").write_text("Alchemy / " + author + "\n\n" + "\n".join(captions) + "\n")
    subprocess.run([sys.executable, str(root/"prepare-press.py")], check=True)
    if dist.exists():
        shutil.rmtree(dist)
    dist.mkdir()
    for folder in ["downloads","media"]:
        shutil.copytree(root/folder, dist/folder, ignore=shutil.ignore_patterns("details") if folder == "media" else None)
    shutil.copy2(optimized/"alchemy-logo.webp",dist/"media/alchemy-logo.webp")
    prepare_site_art()
    for asset in ["site.css","site.js","vercel.json"]:
        shutil.copy2(root/asset,dist/asset)
    for lang in languages:
        for press in (False,True):
            target = dist / route(lang,press).strip("/")
            target.mkdir(parents=True,exist_ok=True)
            (target/"index.html").write_text(render(lang,press))
            if press:
                (target/"facts.txt").write_text(facts(copy[lang],lang))
    (dist/"robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {domain}/sitemap.xml\n")
    urls = [domain+route(k,p) for k in languages for p in (False,True)]
    (dist/"sitemap.xml").write_text('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + ''.join(f'<url><loc>{u}</loc></url>' for u in urls) + '</urlset>')


if __name__ == "__main__":
    build()
