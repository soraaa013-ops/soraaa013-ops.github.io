"""Compile public Markdown to a portable snapshot, then render static blog pages."""
import json
from collections import defaultdict
from html import escape
from pathlib import Path
from urllib.parse import quote, urlsplit, urlunsplit

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT.parent.parent / "MoonLake/Blog"
SNAPSHOT = ROOT / "blog/articles.json"


def compile_articles():
    import yaml
    from markdown_it import MarkdownIt

    markdown = MarkdownIt("commonmark", {"html": False}).enable("table")
    original = markdown.renderer.rules.get("link_open")

    def render_link(tokens, idx, options, env):
        token = tokens[idx]
        url = urlsplit(token.attrGet("href"))
        if not url.scheme and not url.netloc and url.path.endswith(".md"):
            token.attrSet("href", urlunsplit(url._replace(path=url.path[:-3] + ".html")))
        if original:
            return original(tokens, idx, options, env)
        return markdown.renderer.renderToken(tokens, idx, options, env)

    markdown.renderer.rules["link_open"] = render_link
    articles = []
    for path in sorted(SOURCE.glob("*/*.md")):
        if path.is_symlink() or path.parent.is_symlink() or path.name.startswith(".") or path.parent.name.startswith("."):
            continue
        lines = path.read_text(encoding="utf-8").splitlines()
        if not lines or lines[0] != "---" or "---" not in lines[1:]:
            raise ValueError(f"{path.name} needs title and tags in YAML front matter")
        end = lines.index("---", 1)
        meta = yaml.safe_load("\n".join(lines[1:end]))
        title, tags = meta["title"], meta["tags"]
        if not isinstance(title, str) or not title.strip() or not isinstance(tags, list) or not tags or not all(isinstance(t, str) and t.strip() for t in tags):
            raise ValueError(f"Invalid title or tags in {path.name}")
        articles.append(dict(project=path.parent.name, slug=path.stem, title=title, tags=tags,
                             body=markdown.render("\n".join(lines[end+1:]))))
    if not articles:
        raise ValueError(f"No public articles in {SOURCE}")
    return articles


def page(title, content):
    return f"""<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(title)} · Sora</title><link rel="stylesheet" href="/blog/blog.css">
<header><nav aria-label="路径"><a href="/">sora</a><span aria-hidden="true">/</span><a href="/blog/">blog</a></nav></header>
<main class="journal">{content}</main></html>"""


def tag_links(tags):
    return " ".join(f'<a href="/blog/tags/{quote(t, safe="")}.html">#{escape(t)}</a>' for t in tags)


def listing(articles):
    rows = []
    for item in articles:
        project, slug = item["project"], item["slug"]
        href = f'/blog/posts/{quote(project)}/{quote(slug)}.html'
        rows.append(f'<tr><td class="project-id">{escape(project)}</td><td><a class="headline" href="{href}">{escape(item["title"])}</a></td><td class="tag-cell"><div class="tags">{tag_links(item["tags"])}</div></td></tr>')
    return ('<table class="entries"><thead><tr><th scope="col">项目</th><th scope="col">文档</th>'
            '<th scope="col">标签</th></tr></thead><tbody>' + "".join(rows) + '</tbody></table>')


def build_blog(output, articles):
    from shutil import copyfile
    output.mkdir()
    copyfile(ROOT / "blog/blog.css", output / "blog.css")
    by_tag = defaultdict(list)
    for item in articles:
        for tag in item["tags"]:
            if "/" in tag or "\\" in tag:
                raise ValueError(f"Tag cannot contain path separators: {tag}")
            by_tag[tag].append(item)
        folder = output / "posts" / item["project"]
        folder.mkdir(parents=True, exist_ok=True)
        content = f'<article><p class="project-id">{escape(item["project"])}</p><h1>{escape(item["title"])}</h1><div class="tags">{tag_links(item["tags"])}</div><div class="prose">{item["body"]}</div></article><a href="/blog/">← 全部文章</a>'
        (folder / (item["slug"] + ".html")).write_text(page(item["title"], content))
    (output / "tags").mkdir()
    for tag, items in by_tag.items():
        title = "#" + tag
        (output / "tags" / (tag + ".html")).write_text(page(title, f'<h1>{escape(title)}</h1>' + listing(items)))
    (output / "index.html").write_text(page("项目文档", "<h1>项目文档</h1>" + listing(articles)))


if __name__ == "__main__":
    import tempfile
    articles = compile_articles()
    with tempfile.TemporaryDirectory(dir=SNAPSHOT.parent) as staging:
        build_blog(Path(staging) / "preview", articles)
        updated = Path(staging) / "articles.json"
        updated.write_text(json.dumps(articles, ensure_ascii=False, indent=2) + "\n")
        updated.replace(SNAPSHOT)
