# 项目博客

公开稿件位于工作区的 `MoonLake/Work/Blog/<项目名>/<文件名>.md`。此目录内每个项目的 Markdown 都会发布。每篇文章用 YAML 写标题和 Obsidian 标签，正文使用 CommonMark，也支持表格。

```markdown
---
title: 一次选型的来由
tags: [工程验证, 平台工程]
---

正文从这里开始。
```

网页地址是 `/blog/posts/<项目名>/<文件名>.html`。修改标题保留链接；同目录的 Markdown 文件可用相对链接互引。图片使用公开 URL。

编辑后在主页项目目录运行以下命令。读取原稿需要 Python 3、markdown-it-py 和 PyYAML，工作区的系统 Python 已安装。

```sh
/usr/bin/python3 .github/scripts/blog.py
```

脚本刷新 `blog/articles.json`，只保存公开文章的展示字段和已渲染正文。将快照更新发布到主页仓库 main，现有 GitHub Pages 工作流会构建索引、标签和文章页。删除或新增文章也通过同一次刷新生效。没有知识库的 CI 从快照构建。有知识库的本地预览直接读取当前 Markdown：

```sh
preview=$(mktemp -d)
/usr/bin/python3 .github/scripts/build_showcase.py "$preview/site"
python3 -m http.server 3000 --directory "$preview/site"
```
