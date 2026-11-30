"""Regression checks for publishing boundaries and stable reader links."""
import json
from pathlib import Path
import tempfile
import unittest
import xml.etree.ElementTree as ET

from blog import compile_blog, build_blog
from blog_site import group_path


class BlogBuild(unittest.TestCase):
    def test_render_public_and_preview(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            project = root / "notes" / "example"
            images = project / "assets"
            images.mkdir(parents=True)
            (images / "plot.png").write_bytes(b"test public image bytes")
            (images / "unused.png").write_bytes(b"unused")
            common = "---\ntitle: A & B\ntags: [a/b, index]\n"
            (project / "paper.md").write_text(common + "date: 2026-11-30\n---\n\n"
                "## One\n\n![figure](assets/plot.png)\n\n## One\n\n[Notes](notes.md)")
            (project / "notes.md").write_text(common + "---\n\nEarlier article")
            (project / "draft.md").write_text(common + "draft: true\n---\n\nUnpublished content")
            public = compile_blog(project.parent)
            self.assertEqual(len(public["articles"]), 2)
            self.assertEqual(len(public["media"]), 1)
            self.assertNotIn("Unpublished content", json.dumps(public))
            self.assertEqual(len(compile_blog(project.parent, include_drafts=True)["articles"]), 3)
            out = root / "site"
            build_blog(out, **public)
            page = (out / "posts/example/paper.html").read_text()
            self.assertIn('href="notes.html"', page)
            self.assertIn('href="#one-2"', page)
            self.assertIn('id="one-2"', page)
            self.assertIn("同项目文章", page)
            self.assertIn('src="/blog/media/', page)
            self.assertEqual(next((out / "media").iterdir()).read_bytes(), b"test public image bytes")
            self.assertTrue((out / group_path("tags", "index")).is_file())
            self.assertIn("未标日期", (out / "archive/index.html").read_text())
            self.assertEqual(len(ET.parse(out / "feed.xml").findall(".//item")), 2)

    def test_reject_private_image_path(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "test").mkdir()
            (root / "test/post.md").write_text("---\ntitle: Test\ntags: [test]\n---\n![x](../other.png)")
            with self.assertRaisesRegex(ValueError, "assets"):
                compile_blog(root)


if __name__ == "__main__":
    unittest.main()
