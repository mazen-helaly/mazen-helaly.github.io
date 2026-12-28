#!/usr/bin/env python3
"""Turns the words and pictures in this folder into the website, in _site.

    python build.py            build it once
    python build.py --serve    build it, open it, and rebuild whenever something changes

You never need to edit this file. Use the editor at /admin instead.
"""
import base64, datetime as dt, email.utils, functools, hashlib, html, io, json, re, shutil, subprocess, sys, tomllib, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
import markdown
from jinja2 import Environment, FileSystemLoader, select_autoescape
from markupsafe import Markup
from PIL import Image, ImageFont, ImageOps, ImageStat

ROOT = Path(__file__).parent
OUT = ROOT / "_site"
env = Environment(loader=FileSystemLoader(ROOT / "templates"), autoescape=select_autoescape(["html"]), trim_blocks=True, lstrip_blocks=True)


class Problem(Exception):
    """Something in the content that stops the site being built."""


def load(path):
    try:
        return tomllib.loads(path.read_text("utf-8"))
    except (tomllib.TOMLDecodeError, UnicodeDecodeError) as e:
        raise Problem(f"{path.relative_to(ROOT)} can't be read: {e}")


def page(name):
    f = ROOT / "content" / "pages" / f"{name}.toml"
    return load(f) if f.exists() else {}


def folder(name):
    return [(f, load(f)) for f in sorted((ROOT / "content" / name).glob("*.toml"))]


def day(value):
    """Dates arrive as dates, times or text, depending on who wrote them."""
    if isinstance(value, dt.datetime):
        return value.date()
    if isinstance(value, dt.date):
        return value
    try:
        return dt.date.fromisoformat(str(value or "")[:10])
    except ValueError:
        return None


def paras(text, n):
    """The first n paragraphs, then everything after them."""
    cut = [m.end() for m in re.finditer("</p>", str(text))][:n]
    at = cut[-1] if cut else len(str(text))
    return Markup(str(text)[:at]), Markup(str(text)[at:])


def md(text):
    """Plain writing to HTML. @@ stands for the top of the site and is filled in by each page."""
    out = markdown.markdown(str(text or "").strip(), extensions=["smarty", "footnotes", "fenced_code", "tables", "sane_lists"], extension_configs={"smarty": {"smart_dashes": False}})
    return finish(out)


def typed(text):
    """Writing the editor has already saved as HTML. Every space and blank line stays, and straight quotes become curly."""
    out, before = [], " "
    for bit in re.split(r"(<[^>]*>)", text.strip()):
        if bit.startswith("<"):
            before = before if re.match(r"</?(strong|em|b|i|u|s|a|del|code|span)\b", bit) else " "
            out.append(bit)
            continue
        for c in bit.replace("&quot;", '"').replace("&#39;", "'").replace("&nbsp;", "\xa0"):
            opens = before.isspace() or before in "([{\u2014\u2013-\u201c\u2018"
            c = {'"': "\u201c" if opens else "\u201d", "'": "\u2018" if opens else "\u2019"}.get(c, c)
            out.append(c)
            before = c
    return finish("".join(out))


# Where a long line of a poem may break on a phone: after its punctuation first, then in front of a joining word, so a phrase is never cut in the middle.
JOINS = r"(?:and|or|but|nor|when|while|where|which|who|that|because|though|if|as|for|from|in|into|on|upon|onto|unto|to|with|within|without|by|at|of|behind|between|through|against|across|amidst|like|than)"


def lines(out):
    """A poem keeps its own lines. Several in one paragraph each get a block, and every line is marked up into its phrases for narrow screens."""
    def mark(row):
        letters, open_tags = [], []  # every letter, with the bold or italics around it
        for bit in re.split(r"(<[^>]*>)", row):
            if bit.startswith("</"):
                open_tags = open_tags[:-1]
            elif bit.startswith("<"):
                if re.match(r"<(br|img|hr)\b", bit):
                    return row
                open_tags = open_tags + [bit]
            else:
                letters += [(c, open_tags) for c in re.findall(r"&\w+;|&#\d+;|.", bit, re.S)]
        text = "".join(c if len(c) == 1 else "x" for c, _ in letters)
        fixed = lambda n: any(re.match(r"<(u|s|del|a|code)\b", t) for t in letters[n][1])  # a line under some words would break up
        cut = lambda pattern, lo, hi: [m.start() for m in re.finditer(pattern, text) if lo < m.start() < hi and not fixed(m.start())]

        def show(lo, hi):
            html_, now, end = "", [], lambda tags: "".join("</" + re.match(r"<(\w+)", t)[1] + ">" for t in reversed(tags))
            for c, tags in letters[lo:hi]:
                if tags is not now and tags != now:
                    html_ += end(now) + "".join(tags)
                    now = tags
                html_ += c
            return html_ + end(now)

        def split(cuts, lo, hi):
            ends = [lo] + cuts + [hi]
            return [(x + (n > 0 and len(text[x:y]) - len(text[x:y].lstrip())), y) for n, (x, y) in enumerate(zip(ends, ends[1:]))]

        def small(lo, hi):
            some = []
            for x, y in split(cut(rf"(?<=\w)(?<!\blight)\s+(?={JOINS}\b)|(?<=\blight on)\s+", lo, hi), lo, hi):  # nothing tiny is left to stand on its own
                if some and (re.fullmatch(JOINS, text[some[-1][0]:some[-1][1]].strip()) or some[-1][1] - some[-1][0] < 4):
                    some[-1] = (some[-1][0], y)
                else:
                    some.append((x, y))
            if len(some) > 1 and some[-1][1] - some[-1][0] < 11:
                some[-2:] = [(some[-2][0], some[-1][1])]
            return " ".join(f'<span class="ph">{show(x, y)}</span>' for x, y in some) if len(some) > 1 else show(lo, hi)
        lo, hi = len(text) - len(text.lstrip()), len(text.rstrip())
        big = split(cut(r"(?<=[,;:.!?\u2026\u2014])\s+|(?<=[,;:.!?\u2026][\u201d\u2019])\s+|\s+(?=[-\u2013]\s)", lo, hi), lo, hi)
        return show(0, lo) + (" ".join(f'<span class="ph">{small(x, y)}</span>' for x, y in big) if len(big) > 1 else small(lo, hi)) + show(hi, len(text))

    def part(m):
        bits = m[2].split("<br>")
        whole = all(len(re.findall(r"<(?!/)", x)) == len(re.findall(r"</", x)) for x in bits)
        if "<img" in m[2] or not re.sub(r"<[^>]+>|\s", "", m[2]):
            return m[0]
        if whole and sum(bool(x.strip()) for x in bits) > 1:
            return m[1] + "".join(f'<span class="ln">{mark(x) if x else "<br>"}</span>' for x in bits) + "</p>"
        return m[1] + mark(m[2]) + "</p>"
    return re.sub(r"(<p\b[^>]*>)((?:(?!</p>).)*)</p>", part, out, flags=re.S)


def phone_size(out, look):
    """The size of a poem's words on a phone, in px at 390 wide: smaller only when that saves lines from breaking."""
    file = {"desert": "lora-latin", "hare": "eb-garamond-latin", "balloon": "eb-garamond-latin", "dandelion": "eb-garamond-latin"}.get(look, "stix-two-text-latin-400-normal")
    try:
        font = ImageFont.truetype(ROOT / "static" / "fonts" / f"{file}.woff2", 100)
    except OSError:
        return 17.5
    rows = [html.unescape(re.sub(r"<[^>]+>", "", x)).strip() for x in re.split(r"</p>|<br>|</span><span class=\"ln\">", str(out).split("<figure")[0])]
    wide = [font.getlength(x) / 100 for x in rows if x]
    cost = lambda px: sum(max(0, -(-w * px // 350) - 1) for w in wide) / max(1, len(wide)) + (18 - px) * .06
    return min((n / 4 for n in range(72, 63, -1)), key=cost)


def finish(out):
    """Photos and documents in the middle of some writing. Press a photo or a page to see it big."""
    def photo(m):
        x = picture(m[2], BIG)
        if not x:
            return ""
        alt = (re.search(r'alt="([^"]*)"', m[0]) or ["", ""])[1]
        img = sharp(m[2], alt)
        return f"{m[1]}{img}" if m[1] else f'<a data-photo data-caption="{alt}" href="@@{x["large"]}">{img}</a>'

    out = re.sub(r'(<a [^>]*>\s*)?<img [^>]*?src="(/media/[^"]+)"[^>]*>', photo, out)
    out = re.sub(r'<aside class="file">.*?</aside>', lambda m: attached(m[0]), out, flags=re.S)
    return Markup(re.sub(r'(href|src)="/(?!/)', r'\1="@@', out))


BIG = (900, 1500, 2400)


def sharp(path, alt="", cls=""):
    """A picture in the middle of some writing. A tiny blurred copy shows at once, then the browser picks the size that's sharp on that screen."""
    x = picture(path, BIG)
    im = ImageOps.exif_transpose(Image.open(ROOT / str(path).lstrip("/"))).convert("RGB")
    im.thumbnail((24, 24))
    tiny = io.BytesIO()
    im.save(tiny, "webp", quality=40)
    sizes = ", ".join(f'@@{f} {w}w' for f, w in x["all"])
    return f'<img{cls} src="@@{x["small"]}" srcset="{sizes}" sizes="(max-width:800px) 100vw, 760px" width="{x["w"]}" height="{x["h"]}" alt="{alt}" loading="lazy" style="background:url(data:image/webp;base64,{base64.b64encode(tiny.getvalue()).decode()}) 0 0/100% 100%">'


@functools.cache
def picture(path, sizes=(900, 1800)):
    """Shrink a photo, strip its hidden data (including where it was taken) and save it as webp."""
    src = ROOT / str(path).lstrip("/")
    if not path or not src.is_file():
        if path:
            print(f"  Missing picture, left out: {path}")
        return None
    try:
        im = ImageOps.exif_transpose(Image.open(src))
        im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
    except Exception as e:
        print(f"  Couldn't open {path}, left out: {e}")
        return None
    if src.suffix == ".webp" and path.startswith("/static/"):
        u = str(path).lstrip("/")
        return {"small": u, "large": u, "w": im.width, "h": im.height, "ratio": round(im.width / im.height, 4), "stem": src.stem, "src": path}
    where = Path("photos") / src.relative_to(ROOT).parent.relative_to(Path("media") if path.startswith("/media") else Path("."))
    (OUT / where).mkdir(parents=True, exist_ok=True)
    made = []
    for s in sizes:
        c = im.copy()
        c.thumbnail((s, s), Image.LANCZOS)
        name = f"{re.sub(r'[^a-z0-9]+', '-', src.stem.lower()).strip('-')}-{s}.webp"
        c.save(OUT / where / name, quality=82, method=4)
        made.append(((where / name).as_posix(), c.width, c.height))
    return {"small": made[0][0], "large": made[-1][0], "all": list(dict((w, (f, w)) for f, w, _ in made).values()), "w": made[0][1], "h": made[0][2], "ratio": round(im.width / im.height, 4), "stem": src.stem, "src": path}


def attached(block):
    """Photos and files put in the middle of some writing. A PDF shows its pages, and anything else is a link."""
    name = (re.search(r"<p>(.*?)</p>", block, re.S) or ["", ""])[1].strip()
    show, links, words_in = [], [], ""
    for path in map(html.unescape, re.findall(r'href="([^"]+)"', block)):
        src, kind = ROOT / path.lstrip("/"), Path(path).suffix.lower()
        if not src.is_file():
            print(f"  Missing file, left out: {path}")
            continue
        page = lambda big, small, w, h, alt: f'<a data-photo data-caption="{alt}" href="@@{big}"><img src="@@{small}" width="{w}" height="{h}" alt="{alt}" loading="lazy"></a>'
        if kind in (".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"):
            if x := picture(path, BIG):
                show.append(f'<a data-photo data-caption="{name}" href="@@{x["large"]}">{sharp(path, name)}</a>')
            continue
        (OUT / "files").mkdir(parents=True, exist_ok=True)
        shutil.copy(src, OUT / "files" / src.name)
        links.append(f'<a class="go" href="@@files/{urllib.parse.quote(src.name)}">Open {"the PDF" if kind == ".pdf" else html.escape(src.name)}</a>')
        text = src.with_suffix(".html")
        if kind == ".pdf" and text.is_file():  # the words themselves, kept beside the PDF, read better than pictures of its pages
            words_in = text.read_text("utf-8")
        elif kind == ".pdf":
            try:
                import pypdfium2
                pdf = pypdfium2.PdfDocument(src)
                (OUT / "photos/files").mkdir(parents=True, exist_ok=True)
                for n in range(min(len(pdf), 40)):
                    im = pdf[n].render(scale=1800 / max(pdf[n].get_size())).to_pil().convert("RGB")
                    out = f"photos/files/{src.stem}-{n + 1}.webp"
                    im.save(OUT / out, quality=84, method=4)
                    show.append(page(out, out, im.width, im.height, f"{name or 'Page'}{f', page {n + 1}' if len(pdf) > 1 else ''}").replace("<img", '<img class="sheet-page"', 1))
            except Exception as e:
                print(f"  Couldn't show the pages of {path}, so it's a link: {e}")
    words = f"<span>{name}</span>" if name else ""
    inside = "".join(show)
    if words_in or len(show) > 3:  # real words run down the page like any other writing. A long run of page pictures gets a box to scroll
        inside = f'<div class="written">{words_in}</div>' if words_in else f'<div class="reader" tabindex="0" role="region" aria-label="{name or "Document"}">{inside}</div>'
    return f'<figure class="doc{" long" if words_in or len(show) > 3 else ""}">{inside}{f"<figcaption>{words}{chr(32).join(links)}</figcaption>" if words or links else ""}</figure>' if inside or links else ""


@functools.cache
def video(path):
    """Make a small silent copy of a clip and take a still from it. Uses ffmpeg if it's there."""
    src = ROOT / str(path).lstrip("/")
    if not path or not src.is_file():
        if path:
            print(f"  Missing video, left out: {path}")
        return None
    out = OUT / "photos" / "videos"
    out.mkdir(parents=True, exist_ok=True)
    name = re.sub(r"[^a-z0-9]+", "-", src.stem.lower()).strip("-")
    clip, still = out / f"{name}.mp4", next((src.with_suffix(x) for x in (".webp", ".jpg", ".png") if src.with_suffix(x).exists()), None)
    ready = src.suffix == ".mp4" and still and src.stat().st_size < 4e6
    if ready or not shutil.which("ffmpeg"):
        if not ready:
            print(f"  Using {path} as it is. (With ffmpeg installed it would be made smaller.)")
        shutil.copy(src, out / (name + src.suffix.lower()))
        clip = out / (name + src.suffix.lower())
    else:
        run = lambda *a: subprocess.run(["ffmpeg", "-v", "error", "-y", *a], check=True)
        run("-i", str(src), "-an", "-map_metadata", "-1", "-vf", "scale='min(1100,iw)':-2", "-c:v", "libx264", "-crf", "25", "-preset", "fast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(clip))
        run("-ss", "0.4", "-i", str(clip), "-frames:v", "1", str(out / f"{name}.jpg"))
        still = out / f"{name}.jpg"
    w, h = (800, 500)
    if still:
        im = Image.open(still).convert("RGB")
        w, h = im.size
        im.save(out / f"{name}.webp", quality=80)
        (out / f"{name}.jpg").unlink(missing_ok=True)
    rel = lambda f: f.relative_to(OUT).as_posix()
    return {"src": rel(clip), "poster": rel(out / f"{name}.webp") if still else "", "w": w, "h": h, "ratio": round(w / h, 4)}


@functools.cache
def film(path, cover=""):
    """A video for the gallery: it keeps its sound and quality, loses its hidden data (including where it was filmed), and gets a still for the page."""
    src = ROOT / str(path).lstrip("/")
    if not src.is_file():
        print(f"  Missing video, left out: {path}")
        return None
    out, name, tools = OUT / "photos/clips", re.sub(r"[^a-z0-9]+", "-", src.stem.lower()).strip("-"), shutil.which("ffmpeg") and shutil.which("ffprobe")
    out.mkdir(parents=True, exist_ok=True)
    clip, still = out / f"{name}.mp4", picture(cover) if cover else None
    try:
        if not tools:
            raise OSError("ffmpeg isn't installed")
        run = lambda *a: subprocess.run(["ffmpeg", "-v", "error", "-y", *a], check=True, stdout=subprocess.PIPE).stdout
        info = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(src)], check=True, stdout=subprocess.PIPE).stdout)
        v, a = (next((s for s in info["streams"] if s["codec_type"] == k), {}) for k in ("video", "audio"))
        clean, long = ["-map", "0:v:0", "-map", "0:a:0?", "-map_metadata", "-1", "-map_chapters", "-1", "-movflags", "+faststart", str(clip)], max(v["width"], v["height"])
        fine = v["codec_name"] == "h264" and v.get("pix_fmt") in ("yuv420p", "yuvj420p") and long <= 1920 and float(info["format"].get("bit_rate") or 9e9) < 9e6 and a.get("codec_name", "aac") == "aac"
        if fine:  # every browser can already play it, so it's copied without losing anything
            run("-i", str(src), "-c", "copy", *clean)
        else:
            bright = "zscale=t=linear:npl=100,tonemap=hable,zscale=p=bt709:t=bt709:m=bt709:r=tv," if v.get("color_transfer") in ("arib-std-b67", "smpte2084") else ""  # iPhone HDR
            run("-i", str(src), "-vf", f"{bright}scale=w='if(gte(iw,ih),min(1920,iw),-2)':h='if(gte(iw,ih),-2,min(1920,ih))',format=yuv420p", "-c:v", "libx264", "-crf", "21", "-maxrate", "8M", "-bufsize", "16M", "-preset", "fast", "-c:a", "aac", "-b:a", "160k", *clean)
        if not still:  # no cover was picked: try eight moments and keep the one with the most in it
            secs = float(info["format"]["duration"])
            shots = [Image.open(io.BytesIO(p)).convert("RGB") for n in range(8) if (p := run("-ss", f"{secs * (n + .6) / 8:.2f}", "-i", str(clip), "-frames:v", "1", "-c:v", "png", "-f", "image2pipe", "-"))]
            best, made = max(shots, key=lambda im: ImageStat.Stat(im.convert("L")).stddev[0]), []
            for s in (900, 1800):
                c = best.copy()
                c.thumbnail((s, s), Image.LANCZOS)
                c.save(out / f"{name}-{s}.webp", quality=82, method=4)
                made.append((f"photos/clips/{name}-{s}.webp", c.width, c.height))
            still = {"small": made[0][0], "large": made[1][0], "w": made[0][1], "h": made[0][2], "ratio": round(best.width / best.height, 4), "stem": src.stem, "src": path}
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as e:
        clip = out / (name + src.suffix.lower())
        shutil.copy(src, clip)
        if not still:
            print(f"  No still for {path}, left out: {e}")
            return None
    # A much lighter copy for bad connections. The editor makes it when a video goes up. Otherwise it's made here.
    thin, light = src.parent / "light" / f"{src.stem}.mp4", out / "light" / f"{name}.mp4"
    light.parent.mkdir(exist_ok=True)
    if thin.is_file():
        shutil.copy(thin, light)
    elif tools and clip.suffix == ".mp4":
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(clip), "-vf", "scale=w='if(gte(iw,ih),min(854,iw),-2)':h='if(gte(iw,ih),-2,min(854,ih))'", "-c:v", "libx264", "-crf", "27", "-maxrate", "700k", "-bufsize", "1400k", "-preset", "slow", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", str(light)])
    return still | {"video": clip.relative_to(OUT).as_posix(), "light": light.relative_to(OUT).as_posix() if light.is_file() else ""}


def sheet(i):
    """An engineering drawing: a picture for the page, a PDF to download and, if there's an SVG beside the picture, that for sharp zooming."""
    pic = picture(i.get("image") or "", (1200, 2400))
    if not pic:
        return None
    src, out = ROOT / str(i["image"]).lstrip("/"), OUT / "photos/drawings"
    out.mkdir(parents=True, exist_ok=True)
    keep = lambda f: (shutil.copy(f, out / f.name), f"photos/drawings/{f.name}")[1] if f.is_file() else ""
    return pic | {"name": i.get("name") or "Drawing", "svg": keep(src.with_suffix(".svg")) or pic["large"], "pdf": keep(ROOT / str(i.get("pdf") or "none").lstrip("/"))}


def blocks(items, project):
    """Each block of a project page: writing, photos and videos, lessons, drawings, or one of the built-in interactive figures."""
    out = []
    for b in items:
        kind, cap = b.get("type"), str(b.get("caption") or "").strip()
        if kind == "text" and str(b.get("text") or "").strip():
            out.append(md(b["text"]))
        elif kind == "photos":
            shots = []
            for i in b.get("items") or []:
                v, p = video(i.get("video") or ""), picture(i.get("image") or "")
                if v or p:
                    shots.append((v or p) | {"video": bool(v), "caption": i.get("caption") or cap or project["title"]})
            if shots:
                out.append(figure("photos", cap, project, shots=shots))
        elif kind == "lessons":
            rows = [x for i in b.get("items") or [] if (x := {"pic": picture(i.get("image") or ""), "heading": i.get("heading") or "", "text": i.get("text") or ""})["pic"] and x["heading"]]
            if rows:
                out.append(figure("lessons", cap, project, rows=rows))
        elif kind == "drawings":
            rows = [x for i in b.get("items") or [] if (x := sheet(i))]
            if rows:
                out.append(figure("drawings", cap, project, rows=rows))
        elif kind == "built_in" and (ROOT / "templates" / "figures" / f"{b.get('name')}.html").exists():
            out.append(figure(b["name"], cap, project, arg=project["slug"]))
        elif kind == "note" and env.globals["preview"]:
            out.append(figure("note", "", project, note=b.get("text")))
    return out


def figure(name, caption, project, **more):
    inner = Markup(env.get_template(f"figures/{name}.html").render(p=project, cap=caption, **more))
    return Markup(env.get_template("figures/_wrap.html").render(inner=inner, caption=caption, name=name))


def for_pdf(items, skip):
    """The PDF uses the same words as the page, without the figures."""
    taught = lambda b: "\n".join(f"- **{i.get('heading')}.** {i.get('text')}" for i in b.get("items") or [])
    text = "\n\n".join(taught(b) if b.get("type") == "lessons" else b.get("text") or "" for b in items if b.get("type") in ("text", "lessons"))
    parts = re.split(r"^(?=## )", text, flags=re.M)
    return md("\n\n".join(p for p in parts if p.strip() and p.split("\n")[0].lstrip("# ").strip() not in skip))


def small(path):
    """A smaller JPEG for the PDF, so it stays easy to email."""
    path = str(path).lstrip("/")
    f = next((d / path for d in (OUT, ROOT) if (d / path).is_file()), None)
    if not f:
        return ""
    im = ImageOps.exif_transpose(Image.open(f)).convert("RGBA")
    flat = Image.new("RGB", im.size, "white")
    flat.paste(im, mask=im.getchannel("A"))
    flat.thumbnail((1100, 1100))
    o = OUT / "static/img/print" / (re.sub(r"\W+", "-", path.rsplit(".", 1)[0]) + ".jpg")
    o.parent.mkdir(parents=True, exist_ok=True)
    flat.save(o, quality=84)
    return o.relative_to(OUT).as_posix()


def substack(site, words):
    """Fetch the latest posts. If Substack can't be reached, reuse the last good copy."""
    cache = ROOT / "content" / "substack.json"
    try:
        req = urllib.request.Request(site["substack"] + "/feed", headers={"User-Agent": "Mozilla/5.0 (personal site build)"})
        chan = ET.fromstring(urllib.request.urlopen(req, timeout=20).read()).find("channel")
        posts = [{"title": html.unescape(i.findtext("title") or "").strip().rstrip("*,"), "subtitle": html.unescape(i.findtext("description") or "").strip(), "url": i.findtext("link"),
                  "date": email.utils.parsedate_to_datetime(i.findtext("pubDate")).date().isoformat()} for i in chan.findall("item")]
        if posts:
            cache.write_text(json.dumps(posts, indent=1, ensure_ascii=False), "utf-8")
    except Exception as e:
        print("  Substack can't be reached, using the saved list:", e)
    posts = json.loads(cache.read_text("utf-8")) if cache.exists() else []
    poems = [x for x in words.get("poems") or [] if x]
    hide, lines = [h for h in words.get("hide") or [] if h], [x for x in words.get("lines") or [] if x.get("post")]
    tail = lambda x: str(x).rstrip("/").split("/")[-1]
    out = []
    for p in posts:
        if any(tail(h) in p["url"] for h in hide):
            continue
        sub = next((x["line"] for x in lines if tail(x["post"]) in p["url"]), p["subtitle"])
        out.append(p | {"date": dt.date.fromisoformat(p["date"]), "here": False, "kind": "Poem" if any(tail(x) in p["url"] for x in poems) else "Essay", "subtitle": sub})
    return out


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (personal site build)"}), timeout=20).read()


def shelf(about):
    """What I'm reading on Goodreads and the last films I reviewed on Letterboxd. If either can't be reached, the last good copy is used."""
    cache = ROOT / "content" / "shelf.json"
    saved = json.loads(cache.read_text("utf-8")) if cache.exists() else {"books": [], "films": []}
    stamp_now = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")  # when each list last came through, for the "Updated 5 hours ago" line
    now, plain = dict(saved), lambda x: html.unescape(re.sub(r"<[^>]+>", "", x or "")).strip()
    if about.get("reading") and about.get("goodreads"):
        try:
            who = re.search(r"\d+", str(about["goodreads"]))[0]
            raw = get(f"https://www.goodreads.com/review/custom_widget/{who}.widget?shelf=currently-reading&num_books=20&show_author=1&show_cover=1&show_title=1").decode("utf-8")
            if "gr_custom_container_" not in raw:
                raise ValueError("Goodreads sent something else")
            raw = raw.replace('\\"', '"').replace("\\/", "/").replace("\\'", "'").replace("\\n", "\n")
            news, books = get(f"https://www.goodreads.com/widgets/user_update_widget?height=400&num_updates=20&user={who}&width=250").decode("utf-8"), []
            for b in raw.split("gr_custom_each_container_")[1:]:
                link, cover = re.search(r'gr_custom_title_">\s*<a[^>]*href="([^"?]+)[^"]*"[^>]*>(.*?)</a>', b, re.S), re.search(r'<img[^>]*src="([^"]+/books/[^"]+)"', b)
                book = {"title": plain(link[2]), "author": plain((re.search(r'gr_custom_author_">(.*?)</div>', b, re.S) or ["", ""])[1]).removeprefix("by").strip(), "url": link[1], "cover": re.sub(r"\._S[XY]\d+_", "._SY475_", cover[1]) if cover else ""}
                # The newest progress update about this book, if there's been one.
                for m in re.finditer(r'is (?:on page (\d+) of (\d+) of|(\d+)% done with)\s*<a[^>]*>(.*?)</a>', news, re.S):
                    if plain(m[4]).split(" (")[0] == book["title"].split(" (")[0]:
                        book |= {"page": int(m[1]), "pages": int(m[2])} if m[1] else {"percent": int(m[3])}
                        break
                books.append(book)
            now["books"], now["books_at"] = books, stamp_now
        except Exception as e:
            print("  Goodreads can't be reached, using the saved list:", e)
    if about.get("watching") and about.get("letterboxd"):
        try:
            ns, films = "{https://letterboxd.com}", []
            for i in ET.fromstring(get(f"https://letterboxd.com/{str(about['letterboxd']).strip('/').split('/')[-1]}/rss/")).iter("item"):
                name, poster = i.findtext(ns + "filmTitle"), re.search(r'<img src="([^"]+)"', i.findtext("description") or "")
                if name and poster and (i.findtext("guid") or "").startswith("letterboxd-review"):
                    films.append({"title": name, "year": i.findtext(ns + "filmYear") or "", "stars": float(i.findtext(ns + "memberRating") or 0), "url": i.findtext("link"), "cover": html.unescape(poster[1])})
            if films:
                now["films"], now["films_at"] = films[:4], stamp_now
        except Exception as e:
            print("  Letterboxd can't be reached, using the saved list:", e)
    if any(now[k] != saved[k] for k in ("books", "films")):
        cache.write_text(json.dumps(now, indent=1, ensure_ascii=False), "utf-8")
    (OUT / "photos/shelf").mkdir(parents=True, exist_ok=True)

    def dress_up(x):  # a small copy of the cover kept on this site
        name = f"photos/shelf/{re.sub(r'[^a-z0-9]+', '-', x['title'].lower()).strip('-')}.webp"
        try:
            im = Image.open(io.BytesIO(get(x["cover"]))).convert("RGB")
            im.thumbnail((320, 480), Image.LANCZOS)
            im.save(OUT / name, quality=82)
            return x | {"cover": "@@" + name, "w": im.width, "h": im.height}
        except Exception as e:
            print(f"  No cover for {x['title']}: {e}")
            return x | {"cover": "", "w": 200, "h": 300}
    def public(b):  # the book's own page. The link Goodreads gives is to a review, and that one asks visitors to sign in
        edition = re.search(r"/books/\d+\w*/(\d+)\.", b.get("cover") or "")
        return b | {"url": f"https://www.goodreads.com/book/show/{edition[1]}" if edition else b["url"]}
    when = lambda k: dt.datetime.fromisoformat(now[k]).astimezone(dt.timezone(dt.timedelta(hours=8))) if now.get(k) else None  # Perth time
    return {"books_at": when("books_at"), "films_at": when("films_at"), "books": [dress_up(public(b)) for b in now["books"]] if about.get("reading") else [], "films": [dress_up(f) for f in now["films"]] if about.get("watching") else []}


# The poems with their own design. The first four follow a picture Mazen made of the whole page, so their labels go underneath.
PAGES, LOOKS = ("hare", "balloon", "notes", "dandelion"), ("dawn", "seeds", "desert", "gallery", "garden", "bite", "lab", "clay")
DARK = PAGES + ("seeds", "desert")


def drawing(name):
    return (ROOT / "templates/art" / f"{name}.svg").read_text("utf-8")


def heading(title, look):
    """The titles of the poems that have their own design."""
    t = html.escape(title)
    if look == "hare":
        t = re.sub(r"\bme\b", f'<span class="perch">me<i aria-hidden="true">{drawing("hare")}</i></span>', t, count=1)
    if look == "balloon":
        t = t.replace("Rubber", f'<span class="rubber"><span class="hush">Rubber</span>{drawing("rubber")}</span>', 1).replace("Tethered-", '<span class="nobr"><span class="tethered">Tethered</span>-', 1).replace("Souls", "Souls</span>" if "Tethered-" in title else "Souls", 1)
    if look == "bite":
        *most, last = t.split(" ")
        t = " ".join(most + [f'<span class="nobr">{last}<i class="bitten" aria-hidden="true"><svg viewBox="0 0 60 60"><path d="M16 0c-4 6-1 12 5 13-3 7 3 13 9 11 0 8 8 11 13 7 3 6 10 7 17 5V0z"/></svg><i class="crumbs">{drawing("crumbs")}</i></i></span>'])
    if look == "dawn" and t.endswith(","):
        t = t[:-1] + '<span class="comma">,</span>'
    return Markup(t)


def dress(out, look):
    """The poems with their own design. The words stay ordinary writing, so they can be edited. This adds the drawings around them."""
    lines = [x for x in re.split(r"(?<=</p>)|(?<=</h2>)|(?<=</h3>)|(?<=</blockquote>)|(?<=</figure>)", str(out)) if x.strip()]
    empty = lambda x: not re.sub(r"<[^>]+>|&nbsp;|\s", "", x)
    if look == "hare":
        gaps = [n for n, x in enumerate(lines) if empty(x)]
        at = next((n for n, x in enumerate(lines) if "All of it drowned" in x), gaps[1] + 1 if len(gaps) > 1 else 0)
        lines.insert(at, f'<div class="art running" aria-hidden="true">{drawing("hare-run")}</div>')
        lines.append(f'<div class="art leopard" aria-hidden="true">{drawing("leopard")}</div>')
    if look == "balloon":  # the words grow as the balloon lets go
        size = lambda n: 1 + .5 * max(0, (n / max(1, len(lines) - 1) - .5) / .5)
        lines = [re.sub(r"^\s*<(p|h2|h3|blockquote)\b(?: style=\"([^\"]*)\")?", lambda m: f'<{m[1]} style="{m[2] or ""}{"" if not m[2] or m[2].rstrip().endswith(";") else ";"}--k:{size(n):.3f}"', x) for n, x in enumerate(lines)]
    if look == "notes":
        lines = ["<hr>" if re.fullmatch(r"<p[^>]*>\s*[-\u2013\u2014_]{3,}\s*</p>", x.strip()) else x for x in lines] + ['<i class="caret" aria-hidden="true"></i>']
    art = lambda name, cls="": f'<div class="art {name.split("-")[0]} {cls or name}" aria-hidden="true">{drawing(name)}</div>'
    words = lambda x: html.unescape(re.sub(r"<[^>]+>", "", x)).lower()
    first = next((n for n, x in enumerate(lines) if words(x).strip()), 0)
    find = lambda *some: next((n for n, x in enumerate(lines) if any(t in words(x) for t in some)), None)  # a drawing sits beside its line, wherever that line ends up
    end = next((n for n, x in enumerate(lines) if "<figure" in x), len(lines))
    if look == "dawn":  # the night, its teeth, and the morning underneath
        turn = find("then plant your feet")
        if turn is None:
            blank = [n for n, x in enumerate(lines[:end]) if empty(x)]
            turn = blank[len(blank) // 3] + 1 if blank else first
        lines = ['<div class="night">'] + lines[:turn] + [f'<i class="teeth" aria-hidden="true">{drawing("teeth")}</i></div><div class="day">'] + lines[turn:end] + ["</div>"] + lines[end:]
    if look == "seeds":  # the breaks grow: seeds, sprouts, and the tree at the end
        stars = [n for n, x in enumerate(lines) if re.fullmatch(r"\s*[*\u2217]\s*[*\u2217]\s*[*\u2217]\s*", words(x))]
        for k, n in enumerate(stars[:2]):
            lines[n] = art(f"apple-{k + 1}")
        lines.insert(end, art("apple-3") + '<p class="by">Mazen Helaly</p>')
    if look == "desert":
        lines = [f'<div class="verse"><div class="dunes" aria-hidden="true">{drawing("desert-dunes")}</div><div class="sky-path" aria-hidden="true">{drawing("desert-sky")}</div>'] + lines[:end] + ['<p class="by">~ mazen helaly</p></div>'] + lines[end:]
    if look == "gallery":  # one frame around the poem. The definition underneath it is the label on the wall
        last = next((n for n, x in enumerate(lines) if x.lstrip().startswith("<blockquote")), end)
        after = last
        while last and empty(lines[last - 1]):
            last -= 1
        lines = [f'<div class="hung"><i class="nail" aria-hidden="true">{drawing("nail")}</i>'] + lines[:last] + ["</div>"] + lines[after:]
    if look == "garden":  # a line of small flowers above it, and two more at the end
        while end and empty(lines[end - 1]):
            end -= 1
        lines.insert(end, art("garden-end", "sprig"))
        lines.insert(0, art("garden", "vine"))
    if look == "lab":  # a molecule by the title, a measure of meaning, and a sum with no answer at the end
        while end and empty(lines[end - 1]):
            end -= 1
        lines.insert(end, art("hate-soul", "unsolved"))
        n = find("yearn for meaning")
        if n is not None:
            lines.insert(n, art("hate-meaning", "aside"))
        lines.insert(0, art("hate-dopamine", "molecule"))
        lines = [re.sub(r"\bunseen\b", '<span class="unseen">unseen</span>', x) if "<figure" not in x else x for x in lines]
    if look == "clay":  # left is the clay, right is the wind, and the middle is ash
        side = lambda x: "wind" if "right" in x[:60] else "ember" if "center" in x[:60] else "clay"
        lines = [re.sub(r"^\s*<p", f'<p class="{side(x)}"', x) if x.lstrip().startswith("<p") and not empty(x) else x for x in lines]
        lines = [re.sub(r"\bred\b", '<b class="red">red</b>', re.sub(r"\bblue\b", '<b class="blue">blue</b>', x)) if "<figure" not in x else x for x in lines]
        lines.insert(end, art("phoenix") + '<p class="by">Mazen Helaly</p>')
        lines.insert(first, art("ash"))
    return Markup("".join(lines))


def own_writing(check=False):
    """Essays and poems written in the editor."""
    out = []
    for f in sorted((ROOT / "content" / "writing").glob("*.md")):
        parts = f.read_text("utf-8").split("+++", 2)
        if len(parts) < 3:
            raise Problem(f"{f.name} is missing its settings at the top.")
        try:
            head = tomllib.loads(parts[1])
        except tomllib.TOMLDecodeError as e:
            raise Problem(f"{f.name} can't be read: {e}")
        if check or head.get("hidden"):
            continue
        poem, new = head.get("kind") == "Poem", parts[2].lstrip().startswith("<")
        look = head.get("look") if head.get("look") in PAGES + LOOKS else ""
        body = re.sub(r"(?<=\S)[ \t]*\n(?=\S)", "  \n", parts[2]) if poem else parts[2]
        out.append({"title": head.get("title") or f.stem, "subtitle": head.get("line") or "", "date": day(head.get("date")) or dt.date.min, "dated": bool(day(head.get("date"))), "wide": bool(head.get("wide")), "slug": f.stem, "url": f"writing/{f.stem}/", "here": True, "kind": head.get("kind") or "Essay", "poem": poem, "typed": new, "html": Markup(lines(typed(parts[2])) if poem else typed(parts[2])) if new else md(body),
                    "look": look, "heading": heading(head.get("title") or f.stem, look), "split": bool(head.get("divider")), "pinned": bool(head.get("pinned")), "order": head.get("order"), "time": head.get("time") or "", "page": look in PAGES, "dark": look in DARK})
        if poem and new:
            out[-1]["phone"] = phone_size(out[-1]["html"], look)
            out[-1]["html"] = Markup(str(out[-1]["html"]).replace('sizes="(max-width:800px) 100vw, 760px"', 'sizes="380px"'))  # the pictures under a poem are small
        if look:
            out[-1]["html"] = dress(out[-1]["html"], look)
    # The order on the Writing page: pinned first, then the order set in the editor. Anything that hasn't been given a place yet goes above the rest, newest first.
    return sorted(out, key=lambda p: (not p["pinned"], p["order"] if isinstance(p["order"], (int, float)) else -1, -p["date"].toordinal()))


def youtube(link):
    m = re.search(r"(?:v=|youtu\.be/|shorts/|embed/)([\w-]{11})", str(link or ""))
    return m[1] if m else None


def build(preview=False, serve=False):
    for f in (picture, video, film):
        f.cache_clear()
    site = load(ROOT / "site.toml")
    home, words = page("home"), page("writing")
    site |= {k: v for k, v in home.items() if v}
    site["url"] = f"https://{site['domain']}"
    site["social"] = [s for s in page("links").get("links") or [] if s.get("show", True) and s.get("url")]
    site["youtube"] = next((s["url"] for s in site["social"] if s.get("icon") == "youtube"), "")
    site["linkedin"] = next((s["url"] for s in site["social"] if s.get("icon") == "linkedin"), "")
    env.globals |= {"preview": preview, "bottom": page("bottom"), "art": lambda n: Markup(drawing(n)), "study": page("beam-tests").get("beams") or [], "small": small,
                    "icon": lambda n: Markup((ROOT / "templates" / "icons" / f"{n}.svg").read_text("utf-8")) if (ROOT / "templates" / "icons" / f"{n}.svg").exists() else Markup((ROOT / "templates/icons/link.svg").read_text("utf-8"))}
    work = home.get("work") or {}
    work = dict(work) if work.get("name") and work.get("show", True) else {}
    site["work"] = work

    def named(text, root, paper=False):
        """Wherever the company I work for is mentioned, its logo sits beside the name and takes you to it."""
        t = html.escape(str(text or ""), quote=False)
        if work and not paper:
            n = html.escape(work["name"], quote=False)
            logo = "".join(f'<img{c} src="{root}{p["small"]}" width="{p["w"]}" height="{p["h"]}" alt="">' for p, c in ((work["pic"], ' class="by-day"' if work["night"] else ""), (work["night"], ' class="by-night"')) if p)
            t = t.replace(n, f'<a class="firm" href="{html.escape(work.get("link") or "")}">{logo}{n}</a>' if work.get("link") else f'<span class="firm">{logo}{n}</span>', 1)
        return Markup(t)

    def logos(resume):
        """The small logo beside a title on the Resume page. It stays out of the PDF."""
        for i in (i for s in resume.get("sections") or [] for i in s.get("entries") or []):
            i["pic"] = picture(i.get("logo") or "", (160,))
        return resume

    def linked(text, root):
        """One line that can have a [link](/work/arcade/) in it."""
        return Markup(re.sub(r"^<p>|</p>$", "", str(md(text)).strip()).replace("@@", root))
    env.filters |= {"named": named, "linked": linked, "nice": lambda d: f"{d.day} {d:%B %Y}", "month": lambda d: f"{d:%B %Y}", "md": md, "root": lambda h, r: Markup(str(h).replace("@@", r)), "paras": paras}
    folder("photos"), folder("projects"), own_writing(check=True)  # anything unreadable stops here, before the old site is cleared away
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(ROOT / "static", OUT / "static")
    if work:
        work["pic"] = picture(work.get("logo") or "", (96,))
        work["night"] = work["pic"] and picture(work.get("logo_dark") or "", (96,))

    projects = []
    for f, d in folder("projects"):
        if d.get("hidden"):
            continue
        p = {k: d.get(k) or "" for k in ("title", "stage", "line", "summary")} | {"slug": f.stem, "url": f"work/{f.stem}/", "order": d.get("order") or 99, "later": bool(d.get("later"))}
        p["title"] = p["title"] or f.stem.replace("-", " ").capitalize()
        p["facts"] = [(x["label"], x["text"]) for x in d.get("facts") or [] if x.get("label") and x.get("text")]
        p["photos"] = [x | {"caption": p["title"]} for x in (picture(f"/media/projects/{f.stem}/{i.name}") for i in sorted((ROOT / "media/projects" / f.stem).glob("*.[jp][pn]g"))) if x]
        items = d.get("blocks") or []
        p["game"] = f.stem == "arcade" and (ROOT / "static/game/index.html").exists()
        p["blocks"] = blocks(items, p)
        shots = [i["image"] for b in items if b.get("type") == "photos" for i in b.get("items") or [] if i.get("image")]
        clips = [i["video"] for b in items if b.get("type") == "photos" for i in b.get("items") or [] if i.get("video")]
        p["cover"] = picture(d.get("cover") or next(iter(shots), ""))
        if not p["cover"] and clips and (v := video(clips[0])) and v["poster"]:
            p["cover"] = v | {"small": v["poster"]}
        p["pdf"] = [x for x in (small(i) for i in d.get("pdf_pictures") or shots[:2]) if x][:3]
        p["text"] = for_pdf(items, d.get("pdf_skip") or [])
        projects.append(p)
    projects.sort(key=lambda p: (p["order"], p["title"]))

    gallery = []
    for f, d in folder("photos"):
        # One entry can hold a single photo or a whole batch that shares a title, place and month.
        paths, when = d.get("image") or [], day(d.get("date"))
        paths = [paths] if isinstance(paths, str) else paths
        title, taken = d.get("title") or "", f.stem if re.match(r"\d{4}-\d\d-\d\d-", f.stem) else ""
        # A video is one entry. The first photo in it, if there is one, is its cover.
        pics = [] if d.get("hidden") else [film(d["video"], next(iter(paths), ""))] if d.get("video") else map(picture, paths)
        for x in filter(None, pics):
            gallery.append(x | {"id": f.stem if d.get("video") or len(paths) == 1 else f"{f.stem}-{x['stem']}", "title": title, "front": bool(d.get("front")), "taken": taken, "kind": "Video" if d.get("video") else "Sketch" if d.get("kind") == "Sketch" else "Photograph", "added": str(d.get("added") or taken or when or ""), "place": d.get("place") or "", "date": when or dt.date.min, "caption": ", ".join(t for t in (title, d.get("place"), f"{when:%B %Y}" if when else "") if t)})
    gallery.sort(key=lambda x: (x["date"], x["taken"]), reverse=True)

    own, about, kit = own_writing(), page("about"), {"name": "Gallery"} | {k: v for k, v in page("films").items() if v}
    for w in own:  # the ones of the same kind written just before and just after it
        line = sorted((x for x in own if x["kind"] == w["kind"] and x["dated"]), key=lambda x: x["date"], reverse=True)
        n = line.index(w) if w in line else None
        w["older"], w["newer"] = (line[n + 1] if n + 1 < len(line) else None, line[n - 1] if n else None) if n is not None else (None, None)
    writing = sorted(own + substack(site, words), key=lambda p: p["date"], reverse=True)
    # Something different at the end of each piece: an essay or research after a poem, and a poem after anything else. They take turns, but a piece that shares its name with an essay gets that one.
    for n, w in enumerate(x for x in writing if x["here"]):
        pool = [x for x in writing if (x["kind"] == "Poem") != (w["kind"] == "Poem")]
        w["other"] = next((x for x in pool if w["slug"] in x["url"]), pool[n % len(pool)]) if pool else None
    # What the front page shows: the writing picked in the editor first, then the newest, four in all.
    key = lambda w: w.get("slug") or w["url"].rstrip("/").split("/")[-1]
    picked = [w for k in home.get("front_writing") or [] for w in writing if key(w) == k]
    picked = list({key(w): w for w in picked}.values())
    how, chosen = home.get("front_photos") or "random", [x for x in gallery if x["front"]]
    shown = gallery if how != "picked" else chosen if len(chosen) > 3 else (chosen + [x for x in gallery if x not in chosen])[:4]
    front = dict(writing=(picked + [w for w in writing if w not in picked])[:max(4, len(picked))], mix=how != "newest", photos=shown)
    films = [x | {"id": youtube(x.get("link"))} for x in kit.get("films") or [] if youtube(x.get("link"))]
    portrait = picture(site.get("portrait"))
    ctx = dict(site=site, projects=projects, writing=writing, front=front, words=words, gallery=gallery, films=films, kit=kit, portrait=portrait, own=own, shelf=shelf(about), about_intro=about.get("intro") or "", about=[x | {"pic": picture(x.get("image") or "")} for x in about.get("sections") or []],
               serve=serve, resume=logos(page("resume")), reach=page("contact"),
               pdf=(ROOT / "static/Mazen_Helaly_Portfolio.pdf").exists() and not preview, cv=(ROOT / "static/Mazen_Helaly_Resume.pdf").exists())
    # Tells search engines who the site is about and which other profiles are his.
    def who(url):
        home_url = site["url"] + "/"
        person = {"@type": "Person", "@id": home_url + "#me", "name": site["name"], "url": home_url, "description": site["description"], "jobTitle": "Engineering student",
                  "affiliation": {"@type": "CollegeOrUniversity", "name": "University of Western Australia", "url": "https://www.uwa.edu.au/"}, "sameAs": [s["url"] for s in site["social"]]}
        if portrait:
            person["image"] = home_url + portrait["large"]
        first = {"@type": "WebSite", "@id": home_url + "#site", "name": site["name"], "url": home_url, "publisher": {"@id": home_url + "#me"}}
        page_ = {"@type": "ProfilePage", "@id": home_url + "about/", "url": home_url + "about/", "mainEntity": person}
        return Markup(json.dumps({"@context": "https://schema.org", "@graph": [page_] if url else [first, person]}, ensure_ascii=False).replace("<", "\\u003c"))
    ctx["who"] = who
    pages = [("", "home.html", {"title": site["name"], "desc": site["description"], "nav": "home"})]
    for i, p in enumerate(projects):
        pages.append((p["url"], "project.html", {"title": p["title"], "desc": p["summary"], "p": p, "next": projects[(i + 1) % len(projects)], "nav": "projects"}))
    for u, t, d in (("writing", "Writing", "Essays, poems and research by Mazen Helaly."), ("photos", kit["name"], "Photographs, sketches and short videos by Mazen Helaly."), ("about", "About", site["description"]), ("resume", "Resume", "Resume of Mazen Helaly, automation and robotics engineering student at the University of Western Australia.")):
        pages.append((u + "/", u + ".html", {"title": t, "desc": d, "nav": u}))
    pages.append(("contact/", "contact-page.html", {"title": "Contact", "desc": "How to reach Mazen Helaly.", "nav": "contact"}))
    for p in own:
        pages.append((p["url"], "post.html", {"title": p["title"], "desc": p["subtitle"] or p["title"], "p": p, "nav": "writing"}))
    new_tab, ours = page("links").get("new_tab", True), re.compile(rf'<a (?![^>]*\btarget=)(?=[^>]*\bhref="https?://(?!{re.escape(site["domain"])}))')
    outward = lambda h: ours.sub('<a target="_blank" rel="noopener" ', h) if new_tab else h
    where = page("dark-mode").get("where") or "poems"  # the editor: Dark mode button
    for _, _, extra in pages:
        writing_, poem = extra["nav"] == "writing", (extra.get("p") or {}).get("kind") == "Poem"
        extra["switch"] = where == "site" or writing_ and (where == "writing" or poem and where == "poems")
    if preview:
        return pages, ctx
    for url, tpl, extra in pages:
        write(url + "index.html", outward(env.get_template(tpl).render(**ctx, **extra, url=url, root="../" * url.count("/"))))
    write("404.html", env.get_template("404.html").render(**ctx, title="Page not found", desc="", url="404.html", root="/", nav="", switch=where == "site"))
    if ctx["pdf"]:
        write("print.html", env.get_template("print.html").render(**ctx, title="Portfolio", root=""))
    write("resume-print.html", env.get_template("resume-print.html").render(**ctx, title="Resume", root=""))
    write("CNAME", site["domain"])
    shutil.copy(ROOT / "static/img/favicon.ico", OUT / "favicon.ico")  # where search engines look first
    write(".nojekyll", "")
    write("robots.txt", f"User-agent: *\nAllow: /\nDisallow: /resume-print.html\nDisallow: /admin/\nSitemap: {site['url']}/sitemap.xml\n")
    write("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + "".join(f"<url><loc>{site['url']}/{u}</loc></url>" for u, *_ in pages) + "</urlset>\n")
    shutil.copytree(ROOT / "admin", OUT / "admin")
    # The editor's list of writing for the front page, Substack posts included.
    cfg = OUT / "admin" / "config.yml"
    cfg.write_text(cfg.read_text("utf-8").replace("['filled in by build.py']", json.dumps([{"label": w["title"], "value": key(w)} for w in writing], ensure_ascii=False)), "utf-8")
    stamp()
    print(f"Built {len(pages)} pages, {len(gallery)} photos, sketches and videos, and {len(writing)} pieces of writing.")


def stamp():
    """Browsers keep styles and scripts for ten minutes. This puts a code made from their contents in every address, so a new page never loads an old copy."""
    files = sorted(f for d in ("css", "js", "models") for f in (OUT / "static" / d).glob("*.*") if f.suffix in (".css", ".js"))
    code = hashlib.sha1(b"".join(f.read_bytes() for f in files)).hexdigest()[:8]
    for f in files:
        if f.parent.name == "js":
            f.write_text(re.sub(r"((?:from |import\()')(\./[\w-]+\.js|\.\./models/[\w-]+\.js)'", rf"\1\2?v={code}'", f.read_text("utf-8")), "utf-8")
    for f in OUT.rglob("*.html"):
        if "admin" not in f.relative_to(OUT).parts and "game" not in f.relative_to(OUT).parts:
            f.write_text(re.sub(r'(static/(?:css|js)/[\w-]+\.(?:css|js))"', rf'\1?v={code}"', f.read_text("utf-8")), "utf-8")


def write(path, text):
    f = OUT / path
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(text, "utf-8")


def serve():
    """Show the site on this computer and rebuild it whenever a file changes."""
    import http.server, threading, time, webbrowser
    state = {"v": 0}

    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **k):
            super().__init__(*a, directory=str(OUT), **k)

        def do_GET(self):
            if self.path.startswith("/__version"):
                self.send_response(200)
                self.end_headers()
                self.wfile.write(str(state["v"]).encode())
            else:
                super().do_GET()

        def end_headers(self):
            self.send_header("Cache-Control", "no-store")
            super().end_headers()

        def log_message(self, *a):
            pass

    look = lambda: max((f.stat().st_mtime for d in ("content", "media", "static", "templates", "admin") for f in (ROOT / d).rglob("*") if f.is_file() and f.name not in ("substack.json", "shelf.json")), default=0)
    files = lambda: sum(1 for d in ("content", "media") for f in (ROOT / d).rglob("*"))
    threading.Thread(target=http.server.ThreadingHTTPServer(("127.0.0.1", 8000), Handler).serve_forever, daemon=True).start()
    print("\nYour site:    http://localhost:8000\nThe editor:   http://localhost:8000/admin/\n\nLeave this window open. Press Ctrl+C to stop.\n")
    webbrowser.open("http://localhost:8000/admin/" if "--edit" in sys.argv else "http://localhost:8000")
    seen = (look(), files())
    while True:
        time.sleep(1)
        now = (look(), files())
        if now != seen:
            time.sleep(.6)
            seen = (look(), files())
            try:
                build(serve=True)
                state["v"] += 1
            except Problem as e:
                print("Not updated:", e)


if __name__ == "__main__":
    try:
        build(serve="--serve" in sys.argv)
    except Problem as e:
        sys.exit(f"\nThe site was not updated.\n{e}\nThe version online stays as it was.")
    if "--serve" in sys.argv:
        try:
            serve()
        except KeyboardInterrupt:
            print("Stopped.")
