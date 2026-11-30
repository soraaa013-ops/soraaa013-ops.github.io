# Sora · 个人主页

首页汇总公开作品和研究项目。节拍器、黑夜君临工具和实验室主页链接到各自的 GitHub Pages，桌宠和研究项目链接到公开仓库。

`/sora/gallery/` 展示当前角色设定画，[sora-atelier](https://github.com/soraaa013-ops/sora-atelier) 保存编辑源。推送到 main 后，GitHub Actions 分别打包首页、互动立绘和画集。画集发布目录只包含索引中 `collection/` 作品及其预览。

本地预览使用临时输出目录。

```bash
preview_dir=$(mktemp -d)
python3 .github/scripts/build_showcase.py "$preview_dir/site"
python3 -m http.server 8000 --directory "$preview_dir/site"
```

伴奏库位于 `/practice/`。访客可以搜索、播放和下载。管理者点击「管理曲库」，输入仅授权本仓库且具备 Contents 读写权限的 GitHub fine-grained token，可新增、编辑、替换音频和删除记录。页面只在内存中使用令牌，刷新或关闭页面后需重新输入。每次保存将曲目目录和音频文件一起提交，沿用现有 Pages 发布流程。公开页面移除文件后，Git 仓库历史仍保留旧版本。
