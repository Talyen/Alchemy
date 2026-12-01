"""Build the public static site from the reviewed game copy and press assets."""
import json
import shutil
import subprocess
import sys
from html import escape
from pathlib import Path

root = Path(__file__).resolve().parent
dist = root / "dist"
domain = "https://alchemythegame.com"
email = "rymcintire@gmail.com"
video_path = "/media/knight-and-blood-countess.mp4"
author = "Ryan McIntire"
languages = json.loads((root.parent / "src/lib/localization/locales/languages.json").read_text())
copy = json.loads((root / "copy.json").read_text())
screens = {int(p.name[:2]): p.stem for p in sorted((root / "media/screens").glob("*.webp"))}
featured = (10, 1, 7, 5)
press_order = (10, 2, 11, 1, 5, 6, 7, 8, 9)
assert set(languages) == set(copy) and set(press_order) == screens.keys()
assert all(set(t) == set(copy["en"]) and len(t["screenshotCaptions"]) == 11 for t in copy.values())

icons = {
    "play": '<path d="M8 4.5v15L20 12Z" fill="currentColor" stroke="none"/>',
    "arrow": '<path d="M4 12h15m-6-6 6 6-6 6"/>',
    "expand": '<path d="M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7"/>',
    "download": '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
    "close": '<path d="m6 6 12 12M18 6 6 18"/>',
    "previous": '<path d="m14.5 5-7 7 7 7"/>',
    "next": '<path d="m9.5 5 7 7-7 7"/>',
    "globe": '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
    "chevron": '<path d="m6 9 6 6 6-6"/>',
    "steam": '<circle cx="16.2" cy="7.8" r="4.6"/><circle cx="16.2" cy="7.8" r="2.3"/><path d="m12 9-4.3 5.1 3.5 2.5 5.3-4.4M2 14l5.6 2.4m-2.9.9a4 4 0 1 0 4.5-5"/>',
    "mail": '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="m4 7 8 6 8-6"/>',
}

def icon(name):
    return f'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">{icons[name]}</svg>'


def route(lang, press=False):
    return ("/" if lang == "en" else f"/{lang}/") + ("press/" if press else "")


def caption(t, n):
    return escape(t["screenshotCaptions"][n - 1])


def facts(t, lang):
    lines = [
        "Alchemy", t["factsDescription"], "",
        f'{t["platform"]}: Windows (Steam)', f'{t["status"]}: {t["statusValue"]}',
        f'{t["format"]}: {t["singlePlayer"]}', f'{t["genreLabel"]}: {t["genre"]}',
        f'8 {t["heroes"]} / 14 {t["companions"]} / 6 {t["reactions"]}',
        "", t["campaign"] + ": " + t["campaignDesc"], t["labyrinth"] + ": " + t["labyrinthDesc"],
        t["wildwood"] + ": " + t["wildwoodDesc"], "",
        t["credit"] + ": " + author, t["contactLabel"] + ": " + email,
        domain + route(lang), domain + route(lang, True), "", t["rights"],
    ]
    return "\n".join(lines) + "\n"


def img(src, alt="", **attrs):
    tags = " ".join(f'{k}="{escape(str(v), quote=True)}"' for k, v in attrs.items())
    return f'<img src="{src}" alt="{alt}" {tags}>'


def brand(home):
    return f'<a class="brand" href="{home}" aria-label="Alchemy"><svg class="sigil" aria-hidden="true" viewBox="0 0 34 36" fill="none" stroke="currentColor"><path d="M17 2 31 29H3L17 2ZM9 22h16M17 10v24M8 32h18"/><circle cx="17" cy="19" r="5.5"/></svg>Alchemy</a>'


def header(t, lang, press):
    home = route(lang)
    press_url = route(lang, True)
    options = "".join(f'<li><a href="{route(k, press)}" lang="{k}" hreflang="{k}" {"aria-current=page" if k == lang else ""}>{v["name"]}</a></li>' for k, v in languages.items())
    current = ' aria-current="page"' if press else ""
    return f'''<a class="skip" href="#main">{t['skip']}</a><header class="mast"><div class="shell mast-inner">
{brand(home)}<nav class="main-nav" aria-label="{t['navGame']}"><a href="{home}#game">{t['navGame']}</a><a href="{home}#screens">{t['navGallery']}</a><a href="{press_url}"{current}>{t['pressKit']}</a></nav>
<details class="language"><summary aria-label="{t["language"]}">{icon("globe")}<span>{lang.split("-")[0].upper()}</span>{icon("chevron")}</summary><ul>{options}</ul></details></div></header>'''


def button(url, label, symbol, variant="red", args=""):
    return f'<a href="{url}" class="button {variant}" {args}>{icon(symbol)}<span>{label}</span></a>'


def player(t):
    return f'''<video controls playsinline preload="none" poster="/media/trailer-poster.webp" aria-label="Alchemy: Knight and Blood Countess">
<source src="{video_path}" type="video/mp4"><track kind="captions" src="/media/trailer.en.vtt" srclang="en" label="English">
<a href="{video_path}">{t['downloadTrailer']}</a></video>'''


def gallery_dialog(t):
    return f'''<dialog id="viewer" aria-label="{t['gallery']}"><div class="dialog-head"><span id="position"></span><button class="icon-button" data-close aria-label="{t['close']}">{icon("close")}</button></div><img id="view-image" alt=""><div class="dialog-foot"><div><p id="view-caption"></p><a id="original" download>{t['downloadOriginal']} (PNG)</a></div><div class="controls"><button class="icon-button" data-step="-1" aria-label="{t['previous']}">{icon("previous")}</button><button class="icon-button" data-step="1" aria-label="{t['next']}">{icon("next")}</button></div></div></dialog>'''


def shot(t, n):
    name = screens[n]
    cap = caption(t, n)
    return f'''<figure class="shot"><a class="open-shot" href="/downloads/screenshots/{name}.png" data-preview="/media/screens/{name}.webp" aria-label="{cap} {t['fullSize']}">{img('/media/screens/'+name+'.webp', cap, loading='lazy', width=1920, height=1080)}<span class="expand">{icon("expand")}</span></a><figcaption>{cap}</figcaption></figure>'''


def home_page(t, lang):
    press = route(lang, True)
    return f'''<main id="main"><section class="hero">
<img class="hero-art" src="/media/hero.webp" alt="" fetchpriority="high" width="2400" height="775">
<div class="shell hero-inner"><div class="hero-copy"><h1>{img("/media/alchemy-logo.webp","Alchemy",width=1200,height=896)}</h1><p class="genre">{t['genre']}</p><p class="pitch">{t['heroPitch']}</p>
<span class="steam">{icon("steam")}{t['steamSoon']}</span></div>
<figure class="feature-film" id="trailer"><div class="video-wrap">{player(t)}<button type="button" class="film-play" data-play hidden>{icon("play")}{t["playTrailer"]}</button></div><figcaption><span>Knight and Blood Countess</span><span>1:44</span></figcaption></figure></div></section>
<section class="stat-band" aria-label="{t['gameHeading']}"><div class="shell stats">{''.join(f'<div><b>{n}</b><span>{t[k]}</span></div>' for n,k in [(8,'heroes'),(14,'companions'),(6,'reactions')])}</div></section>
<section class="charcoal block" id="game"><div class="shell"><div class="section-title"><h2>{t['modesHeading']}</h2><i></i></div><div class="modes">
{''.join(f'<article><div class="mode-image">{img("/media/mode-"+file+".webp",loading="lazy",width=900,height=672)}</div><h3>{t[key]}</h3><p>{t[key+"Desc"]}</p></article>' for file,key in [('campaign','campaign'),('labyrinth','labyrinth'),('wildwood','wildwood')])}</div></div></section>
<section class="ink block" id="screens"><div class="shell"><div class="section-title"><h2>{t["gameGallery"]}</h2><i></i><a class="text-link" href="{press}#screenshots">{t["seeAll"]}{icon("arrow")}</a></div>
<div class="home-shots">{''.join(shot(t,n) for n in featured)}</div></div></section></main>{gallery_dialog(t)}'''


def size(url):
    return f'{(root / url.lstrip("/")).stat().st_size / 1_000_000:.1f} MB'


def press_page(t, lang):
    kit = "/downloads/alchemy-press-kit.zip"
    fact_url = route(lang,True)+"facts.txt"
    art = [("logo","alchemy-logo.webp", "logo"),("wordmark","wordmark.webp","wordmark"),("keyArt","hero.webp","key-art")]
    links = "".join(f'<a href="#{target}">{t[key]}</a>' for target,key in [('overview','overview'),('trailer','footage'),('screenshots','screenshots'),('artwork','artwork'),('contact','contact')])
    rows = [("platform","Windows (Steam)"),("genreLabel",t['genre']),("format",t['singlePlayer']),("status",t['statusValue']),("credit",author)]
    facts_rows = "".join(f'<div><dt>{t[key]}</dt><dd>{value}</dd></div>' for key,value in rows)
    return f'''<main id="main"><section class="press-hero"><div class="shell"><h1>{t['pressHeading']}</h1><p>{t['pressIntro']}</p><div class="actions">{button(kit,t["downloadKit"],"download",args="download")}<span class="file-spec">ZIP / {size(kit)}</span></div></div></section>
<nav class="section-nav" aria-label="{t['pressKit']}"><div class="shell">{links}</div></nav>
<section class="charcoal block" id="overview"><div class="shell press-overview"><div><h2>{t['overview']}</h2><p class="intro">{t['factsDescription']}</p><a class="text-link" href="{fact_url}" download>{icon('download')}{t['factSheet']} (TXT)</a></div><dl>{facts_rows}</dl></div></section>
<section class="ink block" id="trailer"><div class="shell film-grid"><div class="film-info"><h2>{t['footage']}</h2><h3>Knight and Blood Countess</h3><p class="file-spec">1:44 / 1080p / 60 fps</p>{button(video_path,t['downloadTrailer'],'download','outline','download')}<p class="file-spec">MP4 / {size(video_path)}</p><p class="small-links"><a href="/media/trailer.en.vtt" download>{t['captions']} (EN)</a><a href="/media/trailer.txt">{t['transcript']} (EN)</a></p></div>{player(t)}</div></section>
<section class="charcoal block" id="screenshots"><div class="shell"><div class="section-title"><h2>{t['screenshots']}</h2><i></i><span class="file-spec">1920 × 1080 / PNG</span></div><div class="press-shots">{''.join(shot(t,n) for n in press_order)}</div></div></section>
<section class="charcoal block art-section" id="artwork"><div class="shell"><div class="section-title"><h2>{t['artwork']}</h2><i></i></div><div class="press-art">{''.join(f'<article><a class="art-frame {key}" href="/downloads/alchemy-{file}.png" download>{img("/media/"+thumb,t[key],loading="lazy")}</a><h3>{t[key]}</h3><a class="text-link" href="/downloads/alchemy-{file}.png" download>{icon("download")}{t["downloadOriginal"]} (PNG)</a></article>' for key,thumb,file in art)}</div></div></section>
<section class="ink block" id="contact"><div class="shell press-overview"><div><h2>{t['contactLabel']}</h2><h3>{author}</h3><a class="text-link" href="mailto:{email}">{icon('mail')}{email}</a></div><div><h3>{t['credit']}</h3><p class="intro">{t['rights']}</p><p>Alchemy / {author}</p></div></div></section></main>{gallery_dialog(t)}'''


def render(lang, press):
    t = {k: escape(v, quote=True) if isinstance(v, str) else v for k,v in copy[lang].items()}
    path = route(lang,press)
    canonical = domain + path
    title = t['pressHeading'] if press else "Alchemy | " + t["genre"]
    desc = t['pressIntro'] if press else t['heroPitch']
    alternates = "".join(f'<link rel="alternate" hreflang="{k}" href="{domain+route(k,press)}">' for k in languages)
    return f'''<!doctype html><html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#171416"><title>{title}</title><meta name="description" content="{desc}"><link rel="canonical" href="{canonical}">{alternates}<link rel="alternate" hreflang="x-default" href="{domain+route("en",press)}"><meta property="og:title" content="{title}"><meta property="og:type" content="website"><meta property="og:description" content="{desc}"><meta property="og:url" content="{canonical}"><meta property="og:image" content="{domain}/media/social.jpg"><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/media/favicon.png"><link rel="stylesheet" href="/site.css"><script type="module" src="/site.js"></script></head><body>{header(t,lang,press)}{press_page(t,lang) if press else home_page(t,lang)}<footer><div class="shell footer-inner">{brand(route(lang))}<span>© {author}</span><a href="{route(lang,True)}">{t['pressKit']}</a><a href="{route(lang,True)}#contact">{t['contact']}</a></div></footer></body></html>'''


def build():
    (root / "facts.txt").write_text(facts(copy["en"], "en"))
    captions = [f'{screens[n]}.png: {copy["en"]["screenshotCaptions"][n-1]}' for n in press_order]
    (root / "captions.txt").write_text("Alchemy / " + author + "\n\n" + "\n".join(captions) + "\n")
    subprocess.run([sys.executable, str(root/"prepare-press.py")], check=True)
    if dist.exists():
        shutil.rmtree(dist)
    dist.mkdir()
    for folder in ["downloads","media"]:
        shutil.copytree(root/folder,dist/folder)
    shutil.copy2(root.parent/"src/assets/optimized/alchemy-logo.webp",dist/"media/alchemy-logo.webp")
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
