"""Author commands: create a draft or preview live content on localhost."""
import argparse
from datetime import date
from functools import partial
from http.server import HTTPServer, SimpleHTTPRequestHandler
import json
from pathlib import Path
import sys
import tempfile
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / ".github/scripts"))
from cubism_runtime import cubism_core
from blog import SOURCE, build_blog, compile_blog


def new_draft(args):
    for name in (args.project, args.slug):
        if not name or name.startswith(".") or Path(name).name != name or "\\" in name:
            raise ValueError(f"Invalid project or file name: {name}")
    folder = SOURCE / args.project
    if folder.is_symlink():
        raise ValueError("Project directory is a symbolic link")
    folder.mkdir(exist_ok=True)
    path = folder / (args.slug + ".md")
    with path.open("x", encoding="utf-8") as out:
        title = json.dumps(args.title, ensure_ascii=False)
        tags = json.dumps(args.tag, ensure_ascii=False)
        out.write(f"---\ntitle: {title}\ntags: {tags}\ndate: {date.today()}\ndraft: true\n---\n\n")
    print(path)


def preview(args):
    # Serve each HTML request from a fresh render; media and CSS use that render.
    from shutil import rmtree
    with tempfile.TemporaryDirectory() as staging:
        root = Path(staging)
        def render():
            with tempfile.TemporaryDirectory(dir=root) as temp:
                built = Path(temp) / "blog"
                build_blog(built, **compile_blog(include_drafts=args.drafts))
                (built / "sora-corner/cubism-core.min.js").write_bytes(cubism_core())
                current = root / "blog"
                if current.exists():
                    rmtree(current)
                built.rename(current)
        render()

        class Handler(SimpleHTTPRequestHandler):
            def do_GET(self):
                path = urlsplit(self.path).path
                if path in ("/", "/blog"):
                    self.send_response(302)
                    self.send_header("Location", "/blog/")
                    self.end_headers()
                    return
                if path.startswith("/blog/") and path.endswith(("/", ".html", ".xml")):
                    try:
                        render()
                    except (ValueError, OSError, KeyError) as error:
                        self.send_error(500, explain=str(error))
                        return
                super().do_GET()

        handler = partial(Handler, directory=root)
        with HTTPServer(("127.0.0.1", args.port), handler) as server:
            print(f"http://127.0.0.1:{server.server_port}/blog/", flush=True)
            server.serve_forever()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(required=True)
    draft = commands.add_parser("new")
    draft.add_argument("project")
    draft.add_argument("slug")
    draft.add_argument("--title", required=True)
    draft.add_argument("--tag", action="append", required=True)
    draft.set_defaults(run=new_draft)
    local = commands.add_parser("preview")
    local.add_argument("--port", type=int, default=3000)
    local.add_argument("--drafts", action="store_true")
    local.set_defaults(run=preview)
    args = parser.parse_args()
    args.run(args)
