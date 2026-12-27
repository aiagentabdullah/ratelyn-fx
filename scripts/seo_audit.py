#!/usr/bin/env python3
"""Static SEO and internal-link audit for Ratelyn FX. Uses only Python stdlib."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://aiagentabdullah.github.io/ratelyn-fx/"
EXPECTED_LANGS = {"en", "ar", "es", "hi", "fr", "pt", "de", "zh", "x-default"}
SKIP_HREF_SCHEMES = {"mailto", "tel", "javascript", "data"}

class PageParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.title = []
        self.in_title = False
        self.description = ""
        self.canonical = ""
        self.hreflang = []
        self.links = []
        self.lang = ""
        self.has_rate_api = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "html":
            self.lang = a.get("lang", "")
        if tag == "title":
            self.in_title = True
        if tag == "meta" and a.get("name", "").lower() == "description":
            self.description = a.get("content", "").strip()
        if tag == "link" and a.get("rel", "").lower() == "canonical":
            self.canonical = a.get("href", "")
        if tag == "link" and a.get("rel", "").lower() == "alternate" and a.get("hreflang"):
            self.hreflang.append((a["hreflang"], a.get("href", "")))
        if tag == "a" and a.get("href"):
            self.links.append(a["href"])

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title.append(data)

def url_to_file(url):
    parsed = urlparse(url)
    base = urlparse(BASE)
    if parsed.netloc != base.netloc or not parsed.path.startswith(base.path):
        return None
    rel = parsed.path[len(base.path):]
    if not rel:
        rel = "index.html"
    elif rel.endswith("/"):
        rel += "index.html"
    return ROOT / rel

def fail(message):
    errors.append(message)

errors = []
sitemap_path = ROOT / "sitemap.xml"
try:
    xml = ET.parse(sitemap_path)
except Exception as exc:
    print(f"FAIL: sitemap.xml is not valid XML: {exc}")
    sys.exit(1)

ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
urls = [node.text.strip() for node in xml.findall(".//sm:loc", ns) if node.text]
if not urls:
    fail("sitemap.xml contains no <loc> URLs")
if len(urls) != len(set(urls)):
    fail("sitemap.xml contains duplicate URLs")

for url in urls:
    path = url_to_file(url)
    if path is None:
        fail(f"Sitemap URL is outside the canonical site: {url}")
    elif not path.is_file():
        fail(f"Sitemap URL has no matching file: {url} -> {path.relative_to(ROOT)}")
    if url.endswith("/privacy.html"):
        continue
    if path is None or not path.is_file():
        continue

    parser = PageParser()
    content = path.read_text(encoding="utf-8")
    parser.feed(content)
    page_url = url if url.endswith("/") or url.endswith(".html") else url + "/"

    if not "".join(parser.title).strip():
        fail(f"Missing title: {path.relative_to(ROOT)}")
    if not parser.description:
        fail(f"Missing meta description: {path.relative_to(ROOT)}")
    if parser.canonical.rstrip("/") != page_url.rstrip("/"):
        fail(f"Canonical mismatch: {path.relative_to(ROOT)} -> {parser.canonical}")
    if not parser.lang:
        fail(f"Missing html lang attribute: {path.relative_to(ROOT)}")

    tags = [lang for lang, _ in parser.hreflang]
    missing_langs = EXPECTED_LANGS - set(tags)
    duplicates = {lang for lang in tags if tags.count(lang) > 1}
    if missing_langs:
        fail(f"Missing hreflang values {sorted(missing_langs)}: {path.relative_to(ROOT)}")
    if duplicates:
        fail(f"Duplicate hreflang values {sorted(duplicates)}: {path.relative_to(ROOT)}")

    for lang, alt_url in parser.hreflang:
        alt_path = url_to_file(alt_url)
        if alt_path is None or not alt_path.is_file():
            fail(f"Broken hreflang target ({lang}): {path.relative_to(ROOT)} -> {alt_url}")

    for href in parser.links:
        target = urlparse(urljoin(page_url, href))
        if target.scheme in SKIP_HREF_SCHEMES or target.netloc not in ("", urlparse(BASE).netloc):
            continue
        if not target.path.startswith(urlparse(BASE).path):
            continue
        target_url = target._replace(query="", fragment="").geturl()
        target_path = url_to_file(target_url)
        if target_path is not None and not target_path.is_file():
            fail(f"Broken internal link: {path.relative_to(ROOT)} -> {href}")

    if path.name == "index.html" and path.parent.name not in ("",):
        if path.parent.name in {"usd-to-sar", "eur-to-usd", "gbp-to-sar", "aed-to-sar"}:
            if "api.frankfurter.dev/v2/rate/" not in content:
                fail(f"Missing Frankfurter rate endpoint: {path.relative_to(ROOT)}")
            for token in ('id="amount"', 'id="value"', 'id="rate"'):
                if token not in content:
                    fail(f"Missing converter element {token}: {path.relative_to(ROOT)}")

main = (ROOT / "index.html").read_text(encoding="utf-8")
if 'id="languages"' not in main:
    fail("Main homepage is missing the visible language selector")
for code in ("ar", "es", "hi", "fr", "pt", "de", "zh"):
    if f'href="{code}/"' not in main:
        fail(f"Main homepage is missing the {code} language link")

print(f"Checked {len(urls)} sitemap URLs.")
if errors:
    print(f"SEO audit failed with {len(errors)} issue(s):")
    for item in errors:
        print(f" - {item}")
    sys.exit(1)
print("SEO audit passed: sitemap targets, metadata, canonicals, hreflang clusters, rate endpoints and internal links are valid.")
