# Sora Blog

原稿保存在 `MoonLake/Blog/<项目>/<文件名>.md`。目录名决定所属项目，文件名决定永久链接。标题、标签和显示顺序都可以在 Markdown 里维护。

## 写作与预览

在主页仓库根目录运行。写作工具使用 Python 3、markdown-it-py 和 PyYAML，工作区的系统 Python 已安装这些依赖。

```sh
/usr/bin/python3 blog/manage.py new metronome audio-clock --title '音频时钟与界面刷新' --tag 音乐 --tag Web音频
/usr/bin/python3 blog/manage.py preview --drafts
```

打开终端显示的本地地址。保存笔记后刷新浏览器即可看到修改。省略 `--drafts` 可检查公开版本。也可以在 Obsidian 中直接新建文章：

```markdown
---
title: 音频时钟与界面刷新
tags: [音乐, Web音频]
date: 2026-11-30
draft: true
---

正文……

## 音频时钟

![调度时间线](assets/timing.png)
```

- `title` 和 `tags` 必填。可选的 `summary` 控制列表、搜索描述和 RSS 摘要，默认截取正文首段。
- `date` 是发布日期，`updated` 是修订日期，均使用 YYYY-MM-DD。缺少日期的旧稿归入「未标日期」。新草稿发布前可以调整日期。
- `draft: true` 只用于本地草稿预览。准备好后改为 `false`。省略该字段的稿件按公开文章处理。
- 正文支持 CommonMark、表格、代码块和相对 Markdown 链接。两个及以上二、三级标题会生成可折叠目录。图片可用公开 URL，或放在当前项目的 `assets/` 下，以标准 Markdown 图片语法引用 PNG、JPEG、GIF 或 WebP。发布时只打包公开文章引用的本地图片。

## 发布

```sh
/usr/bin/python3 .github/scripts/blog.py
git diff --stat -- blog/articles.json
```

将更新后的 `blog/articles.json` 提交并推送到主页仓库 main。Pages 从该快照生成网站。快照包含渲染正文、公开元数据和引用的图片；源 Markdown 留在 MoonLake。索引、项目页、标签页、归档和 RSS 会随新增、修改或删除文章一起更新。文章原网址为 `/blog/posts/<项目>/<文件名>.html`。

## 扩展

- `.github/scripts/blog.py` 将 Markdown 编译成快照。新元数据和 Markdown 处理放在这里。
- `.github/scripts/blog_site.py` 将同一份快照渲染为静态页面与 RSS。路由、公共页面布局和文章视图放在这里。
- `blog/blog.css` 管理字体、颜色和响应式布局。`blog/blog.js` 增强搜索和分批显示。关闭 JavaScript 时所有文章和分类仍可访问。
- `blog/manage.py` 只负责本地写作。GitHub Actions 构建网页只依赖 Python 标准库。

## 专题阅读

在文章 front matter 中设置 `series: 模型调用与评测` 和 `part: 1` 即可加入专题。相同专题内的序号必须唯一。构建器生成首页入口、按序阅读页以及篇末的上一篇和下一篇。不同项目的原稿可以加入同一专题。

首页按最近修订或首发日期排列。实质性改写时设置 `updated`，归档仍按首次发表日期排列。
