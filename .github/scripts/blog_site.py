"""Static views shared by the MoonLake preview and the Pages snapshot build."""
import base64
from collections import defaultdict
from datetime import datetime, timezone
from email.utils import format_datetime
from html import escape
from html.parser import HTMLParser
from pathlib import Path
from shutil import copyfile, copytree
from urllib.parse import quote
import xml.etree.ElementTree as ET

ASSETS = Path(__file__).resolve().parents[2] / "blog"
ORIGIN = "https://soraaa013-ops.github.io"
BASE = "/blog/"
SECTIONS = {"文章": "", "项目": "projects/", "标签": "tags/", "归档": "archive/"}


class TextReader(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def plain_text(html):
    reader = TextReader()
    reader.feed(html)
    return " ".join(" ".join(reader.parts).split())


def post_path(item):
    return f"posts/{quote(item['project'])}/{quote(item['slug'])}.html"


def group_path(kind, name):
    # Preserve original tag URLs. Reserve index.html for the tag collection.
    if kind == "projects":
        return f"projects/{quote(name)}/"
    key = name
    if name.casefold() == "index" or "/" in name or "\\" in name or name.startswith("~"):
        key = "~" + name.encode().hex()
    return f"tags/{quote(key)}.html"


def link(path, label, css=""):
    return f'<a class="{css}" href="{BASE}{path}">{escape(label)}</a>'


def tags(item):
    return '<span class="tags">' + " ".join(link(group_path("tags", t), "#"+t) for t in item["tags"]) + "</span>"


def page(title, section, path, content, description="Sora 的项目文章与工程笔记。"):
    nav = []
    for name, dest in SECTIONS.items():
        active = ' aria-current="page"' if name == section and dest == path else (' class="active"' if name == section else '')
        nav.append(f'<a href="{BASE}{dest}"{active}>{name}</a>')
    canonical = ORIGIN + BASE + path
    return f"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(title)} · Sora Blog</title><meta name="description" content="{escape(description)}">
<link rel="canonical" href="{canonical}"><link rel="alternate" type="application/rss+xml" title="Sora Blog" href="/blog/feed.xml">
<link rel="stylesheet" href="/blog/blog.css"><script defer src="/blog/blog.js"></script><script defer src="/blog/particles.js"></script></head>
<body><div class="backdrop" aria-hidden="true"><div class="aurora"></div><canvas></canvas></div><a class="skip" href="#main">跳到正文</a><header><div class="bar"><div class="brand"><a href="/">sora</a> / <a href="/blog/">blog</a></div>
<nav aria-label="博客">{''.join(nav)}</nav><a class="rss" href="/blog/feed.xml">RSS</a><button type="button" class="motion" hidden>暂停动效</button></div></header>
<main id="main">{content}</main><footer><a href="/">Sora 主页</a><a href="#main">回到顶部 ↑</a></footer></body></html>"""


def heading(title, count=None):
    number = f'<span class="count">{count}</span>' if count is not None else ""
    return f'<div class="section-heading"><h1>{escape(title)}</h1>{number}</div>'


def entries(items, searchable=False):
    rows = []
    for item in items:
        data = ""
        if searchable:
            text = " ".join([item["project"], item["title"], item.get("summary",""), *item["tags"], plain_text(item["body"])])
            data = f' data-search="{escape(text)}"'
        project = link(group_path("projects", item["project"]), item["project"], "project-id")
        date = escape(item.get("date", ""))
        if item.get("updated") and item["updated"] != item.get("date"):
            date = "修订 " + escape(item["updated"])
        rows.append(f'<li{data}><div class="row-meta">{project}<time>{date}</time></div>'
                    f'<div class="row-text">{link(post_path(item), item["title"], "headline")}'
                    f'<p>{escape(item.get("summary", ""))}</p>{tags(item)}</div></li>')
    return '<ul class="entries">' + "".join(rows) + "</ul>"


def collection(groups, kind):
    rows = [f'<li>{link(group_path(kind, name), name)}<span>{len(items)} 篇</span></li>'
            for name, items in sorted(groups.items(), key=lambda pair: pair[0].casefold())]
    return '<ul class="collection">' + "".join(rows) + "</ul>"


def article(item, siblings, all_items, series_links=""):
    project = item["project"]
    info = link(group_path("projects", project), project, "project-id")
    if item.get("date"):
        info += f' · <time>{escape(item["date"])}</time>'
    if item.get("updated") and item["updated"] != item.get("date"):
        info += f' · 更新于 <time>{escape(item["updated"])}</time>'
    toc = ""
    headings = item.get("headings", [])
    if len(headings) > 1:
        anchors = "".join(f'<li class="{level}"><a href="#{quote(anchor)}">{escape(label)}</a></li>'
                          for anchor, label, level in headings)
        toc = f'<details class="toc" open><summary>本文目录</summary><ul>{anchors}</ul></details>'
    related = [row for row in siblings if row is not item]
    label = "同项目文章"
    if not related:
        scores = [(len(set(item["tags"]).intersection(row["tags"])), row)
                  for row in all_items if row is not item]
        related = [row for score, row in sorted(scores, key=lambda pair: -pair[0]) if score][:3]
        label = "相关主题"
    more = ""
    if related:
        links = "".join(f'<li>{link(post_path(row), row["title"])}</li>' for row in related)
        more = f'<aside><h2>{label}</h2><ul>{links}</ul></aside>'
    return (f'<article><div class="meta">{info}</div><h1>{escape(item["title"])}</h1>{tags(item)}'
            f'{toc}<div class="prose">{item["body"]}</div>{series_links}{more}</article>')


def feed(items):
    rss = ET.Element("rss", version="2.0")
    channel = ET.SubElement(rss, "channel")
    for key, val in (("title", "Sora Blog"), ("link", ORIGIN+BASE), ("description", "Sora 的项目文章与工程笔记"), ("language", "zh-CN")):
        ET.SubElement(channel, key).text = val
    for item in items:
        entry = ET.SubElement(channel, "item")
        url = ORIGIN + BASE + post_path(item)
        for key, val in (("title", item["title"]), ("link", url), ("guid", url), ("description", item.get("summary", ""))):
            ET.SubElement(entry, key).text = val
        if item.get("date"):
            day = datetime.fromisoformat(item["date"]).replace(tzinfo=timezone.utc)
            ET.SubElement(entry, "pubDate").text = format_datetime(day, usegmt=True)
        for tag in item["tags"]:
            ET.SubElement(entry, "category").text = tag
    return ET.tostring(rss, encoding="utf-8", xml_declaration=True)


def build_blog(output, articles, media):
    from urllib.parse import unquote
    output.mkdir()
    if media:
        folder = output / "media"
        folder.mkdir()
        for name, encoded in media.items():
            (folder / name).write_bytes(base64.b64decode(encoded, validate=True))
    for asset in ("blog.css", "blog.js", "particles.js"):
        copyfile(ASSETS / asset, output / asset)

    copytree(ASSETS / "sora-corner", output / "sora-corner")

    def write(path, title, section, body, **kwargs):
        target = output / unquote(path)
        if not path or path.endswith("/"):
            target /= "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(page(title, section, path, body, **kwargs), encoding="utf-8")

    items = sorted(articles, key=lambda item: item.get("date", ""), reverse=True)
    projects, topics, years = defaultdict(list), defaultdict(list), defaultdict(list)
    for item in items:
        projects[item["project"]].append(item)
        years[item.get("date", "")[:4] or "未标日期"].append(item)
        for tag in item["tags"]:
            topics[tag].append(item)
    series = defaultdict(list)
    for item in items:
        if item.get("series"):
            series[item["series"]].append(item)
    guides, continuations = [], {}
    for name, members in series.items():
        members.sort(key=lambda row: row["part"])
        if len({row["part"] for row in members}) != len(members):
            raise ValueError(f"Duplicate part number in {name}")
        path = f"series/{quote(name, safe='')}/"
        guides.append(f'<li>{link(path, name)}<small>{len(members)} 篇</small></li>')
        write(path, name, "文章", heading(name, len(members))+entries(members))
        for index, row in enumerate(members):
            links = [link(path, name)]
            if index:
                previous = members[index-1]
                links.append(link(post_path(previous), "上一篇 · " + previous["title"]))
            if index+1 < len(members):
                following = members[index+1]
                links.append(link(post_path(following), "下一篇 · " + following["title"]))
            continuations[post_path(row)] = ('<section class="series-nav"><h2>专题阅读</h2>'
                                             + "".join(links) + '</section>')
    guide = ('<section class="guides"><h2>从这里开始</h2><ul>' + "".join(guides)
             + '</ul></section>') if guides else ""
    recent = sorted(items, key=lambda row: row.get("updated") or row.get("date", ""), reverse=True)
    search = ('<form class="search" role="search" hidden><label for="query">搜索</label>'
              '<input id="query" name="q" type="search" placeholder="标题、项目、标签或正文" autocomplete="off">'
              '<kbd>/</kbd></form><p class="result" role="status" hidden></p>')
    masthead = '<div class="index-heading">' + heading("项目手记", len(items)) + '</div>'
    companion = """<aside class="sora-corner" aria-label="Sora 看板娘" hidden>
    <p class="sora-line" role="status" hidden></p>
    <button class="sora-stage" type="button" aria-label="和 Sora 互动，可以点头发或袖口">
      <img src="/blog/sora-corner/rest.webp" alt="" width="520" height="920">
      <canvas aria-hidden="true"></canvas>
    </button>
    <div class="sora-tools"><button class="sora-beat" type="button">打个拍子</button>
    <button class="sora-hide" type="button">收起</button></div>
    <button class="sora-show" type="button" hidden>叫 Sora</button></aside>
    <script type="module" src="/blog/sora-corner/widget.js"></script>"""
    write("", "文章", "文章", masthead+search+guide+entries(recent, True)+
          '<button type="button" class="load-more" hidden>显示更多文章</button>'+companion)
    for kind, title, groups in (("projects", "项目", projects), ("tags", "标签", topics)):
        write(kind+"/", title, title, heading(title, len(groups))+collection(groups, kind))
        for name, members in groups.items():
            write(group_path(kind, name), name, title, heading(name, len(members))+entries(members))
    archive = "".join(f'<section><h2>{escape(year)}</h2><ul class="archive">'+
                      "".join(f'<li><time>{escape(i.get("date",""))}</time>{link(post_path(i), i["title"])}</li>' for i in rows)+
                      "</ul></section>" for year, rows in years.items())
    write("archive/", "归档", "归档", heading("归档", len(items))+archive)
    for item in items:
        write(post_path(item), item["title"], "文章", article(item, projects[item["project"]], items, continuations.get(post_path(item), "")),
              description=item.get("summary", ""))
    (output / "feed.xml").write_bytes(feed(items))
