"""Compile public Markdown to a portable snapshot, then render static blog pages."""
import base64
import hashlib
import json
from datetime import date
import re
from blog_site import build_blog, plain_text
from pathlib import Path
from urllib.parse import unquote, urlsplit, urlunsplit

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT.parent.parent / "MoonLake/Blog"
SNAPSHOT = ROOT / "blog/articles.json"


def iso_date(meta, key):
    value = meta.get(key)
    return date.fromisoformat(str(value)).isoformat() if value is not None else ""


def project_image(token, project, media):
    url = urlsplit(token.attrGet("src"))
    if url.scheme or url.netloc or url.path.startswith("/"):
        return
    relative = Path(unquote(url.path))
    if relative.parts[:1] != ("assets",) or ".." in relative.parts:
        raise ValueError(f"Local blog images must be under {project.name}/assets: {url.path}")
    path = project / relative
    if path.resolve() != path.absolute() or path.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp", ".gif"):
        raise ValueError(f"Unsupported image: {relative}")
    raw = path.read_bytes()
    key = hashlib.sha256(raw).hexdigest() + path.suffix.lower()
    media[key] = base64.b64encode(raw).decode("ascii")
    token.attrSet("src", "/blog/media/" + key)


def compile_blog(source=SOURCE, include_drafts=False):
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
    media = {}
    for path in sorted(source.glob("*/*.md")):
        if path.is_symlink() or path.parent.is_symlink() or path.name.startswith(".") or path.parent.name.startswith("."):
            continue
        lines = path.read_text(encoding="utf-8").splitlines()
        if not lines or lines[0] != "---" or "---" not in lines[1:]:
            raise ValueError(f"{path.name} needs title and tags in YAML front matter")
        end = lines.index("---", 1)
        meta = yaml.safe_load("\n".join(lines[1:end]))
        if not isinstance(meta, dict):
            raise ValueError(f"Expected front matter in {path}")
        if not isinstance(meta.get("draft", False), bool):
            raise ValueError(f"draft must be true or false in {path}")
        if meta.get("draft") and not include_drafts:
            continue
        title, tags = meta["title"], meta["tags"]
        if not isinstance(title, str) or not title.strip() or not isinstance(tags, list) or not tags or not all(isinstance(t, str) and t.strip() for t in tags):
            raise ValueError(f"Invalid title or tags in {path.name}")
        published = iso_date(meta, "date")
        updated = iso_date(meta, "updated")
        if updated and published and updated < published:
            raise ValueError(f"updated precedes date in {path}")
        tokens = markdown.parse("\n".join(lines[end+1:]))
        headings = []
        used = set()
        for i, token in enumerate(tokens):
            for child in token.children or []:
                if child.type == "image":
                    project_image(child, path.parent, media)
            if token.type == "heading_open":
                inline = tokens[i+1]
                label = plain_text(markdown.renderer.renderInline(inline.children, markdown.options, {}))
                base = re.sub(r"[^\w-]+", "-", label.lower()).strip("-") or "section"
                anchor = base
                suffix = 1
                while anchor in used:
                    suffix += 1
                    anchor = f"{base}-{suffix}"
                used.add(anchor)
                token.attrSet("id", anchor)
                if token.tag in ("h2", "h3"):
                    headings.append([anchor, label, token.tag])
        body = markdown.renderer.render(tokens, markdown.options, {})
        summary = meta.get("summary")
        if summary is None:
            first = re.search(r"<p>(.*?)</p>", body, re.S)
            excerpt = plain_text(first.group(1) if first else body)
            summary = excerpt[:100] + ("…" if len(excerpt) > 100 else "")
        if not isinstance(summary, str):
            raise ValueError(f"Expected text summary in {path}")
        articles.append(dict(project=path.parent.name, slug=path.stem, title=("[草稿] " if meta.get("draft") else "") + title,
                             tags=list(dict.fromkeys(tags)), date=published, updated=updated,
                             summary=summary, headings=headings, body=body))
        if "series" in meta or "part" in meta:
            name, part = meta.get("series"), meta.get("part")
            if (not isinstance(name, str) or not name.strip() or "/" in name or "\\" in name
                    or name.strip() in {".", ".."} or type(part) is not int or part < 1):
                raise ValueError(f"{path}: expected a series name and positive integer part")
            articles[-1].update(series=name.strip(), part=part)
    return {"articles": articles, "media": media}


if __name__ == "__main__":
    import tempfile
    if not SOURCE.is_dir():
        raise SystemExit(f"Source directory missing: {SOURCE}")
    snapshot = compile_blog()
    with tempfile.TemporaryDirectory(dir=SNAPSHOT.parent) as staging:
        build_blog(Path(staging) / "preview", **snapshot)
        updated = Path(staging) / "articles.json"
        updated.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n")
        updated.replace(SNAPSHOT)
