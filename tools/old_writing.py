"""Turns writing saved in the editor's old format into the new one, which keeps spaces, blank lines and alignment.

Safe to run any time: anything already in the new format is left alone. Run it with: python3 tools/old_writing.py
"""
import html
import re
from pathlib import Path


def words(t):
    kept = []
    t = re.sub(r"\\([\\`*_{}\[\]()#+.!~>-])", lambda m: kept.append(m[1]) or f"\0{len(kept) - 1}\0", t)
    t = html.escape(t, quote=False)
    t = re.sub(r"!\[([^\]]*)\]\(([^)\s]+)\)", r'<img src="\2" alt="\1">', t)
    t = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", r'<a href="\2">\1</a>', t)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t, flags=re.S)
    t = re.sub(r"(?<!\w)([_*])(?!\s)(.+?)(?<!\s)\1(?!\w)", r"<em>\2</em>", t, flags=re.S)
    t = re.sub(r"\0(\d+)\0", lambda m: html.escape(kept[int(m[1])], quote=False), t)
    return re.sub(r"[ \t]*\\?\n", "<br>", t)


def block(b):
    if m := re.match(r"(#{2,3}) +(.+)", b):
        return f"<h{len(m[1])}>{words(m[2])}</h{len(m[1])}>"
    if b.startswith(">"):
        return f"<blockquote>{words(re.sub(r'(?m)^> ?', '', b))}</blockquote>"
    if all(re.match(r"[-*+] ", x) for x in b.split("\n")):
        return "<ul>" + "".join(f"<li>{words(x[2:])}</li>" for x in b.split("\n")) + "</ul>"
    if all(re.match(r"\d+\. ", x) for x in b.split("\n")):
        return "<ol>" + "".join(f"<li>{words(x.split(' ', 1)[1])}</li>" for x in b.split("\n")) + "</ol>"
    return f"<p>{words(b)}</p>"


for f in sorted((Path(__file__).parent.parent / "content/writing").glob("*.md")):
    top = f.read_text("utf-8").split("+++", 2)
    if len(top) < 3 or not top[2].strip() or top[2].lstrip().startswith("<"):
        continue
    body = "".join(block(b.strip("\n")) for b in re.split(r"\n[ \t]*\n+", top[2].strip()) if b.strip())
    f.write_text(f"+++{top[1]}+++\n\n{body}\n", "utf-8")
    print("Converted", f.name)
