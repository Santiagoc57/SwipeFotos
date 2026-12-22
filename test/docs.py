"""Offline checks for relative links, simple heading anchors and product images."""
from html.parser import HTMLParser
from pathlib import Path
import re
import struct
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
PAGES = [ROOT / name for name in (
    "README.md", "docs/README.es.md", "docs/guide.md", "docs/guide.es.md",
    "CHANGELOG.md", "CONTRIBUTING.md", "EMPIEZA-AQUI.html",
)]


class References(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.anchors = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.anchors.add(attrs["id"])
        if tag == "img":
            assert "alt" in attrs, "Missing image alt attribute"
        for name in ("src", "href"):
            if name in attrs:
                self.links.append(attrs[name])


def parse(page):
    text = page.read_text(encoding="utf-8")
    refs = References()
    refs.feed(text)
    if page.suffix == ".md":
        for heading in re.findall(r"^#{1,6} (.+)$", text, re.M):
            slug = re.sub(r"[^\w -]", "", heading.lower()).replace(" ", "-")
            refs.anchors.add(slug)
        for match in re.finditer(r"\]\(([^)\s]+)\)", text):
            refs.links.append(match.group(1))
        assert "![](" not in text, f"Describe screenshots in {page}"
    return refs


pages = {path: parse(path) for path in PAGES}
count = 0
for source, refs in pages.items():
    for href in refs.links:
        link = urlsplit(href)
        if link.scheme == "https":
            continue
        assert not link.scheme and not link.netloc, href
        path = (source.parent / unquote(link.path)).resolve() if link.path else source
        assert ROOT in path.parents and path.exists(), f"{source.name} has a broken link to {href}"
        if link.fragment:
            assert path in pages and unquote(link.fragment) in pages[path].anchors, href
        count += 1

preview = ROOT / "docs/assets/social-preview.png"
data = preview.read_bytes()
assert data.startswith(b"\x89PNG\r\n\x1a\n") and len(data) < 1_000_000
assert struct.unpack(">II", data[16:24]) == (1280, 640)
print(f"{len(pages)} pages, {count} local references and social preview OK")
