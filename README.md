# Sora · 个人主页

首页汇总公开作品和研究项目。节拍器、黑夜君临工具和实验室主页链接到各自的 GitHub Pages，桌宠和研究项目链接到公开仓库。

`/sora/gallery/` 展示当前角色设定画，[sora-atelier](https://github.com/soraaa013-ops/sora-atelier) 保存编辑源。推送到 main 后，GitHub Actions 分别打包首页、互动立绘和画集。画集发布目录只包含索引中 `collection/` 作品及其预览。

本地预览使用临时输出目录。

```bash
preview_dir=$(mktemp -d)
python3 .github/scripts/build_showcase.py "$preview_dir/site"
python3 -m http.server 8000 --directory "$preview_dir/site"
```

伴奏库位于 `/practice/`，供访客搜索、试听和下载。后台直接维护 [曲目目录](practice/library.json) 和 `practice/` 下的音频文件。新增时使用唯一的 `id`，填写曲名、版本、倍速、时长（秒）以及音频相对路径。修改或替换时保留原 ID；删除时移除对应记录。通过现有 Pages 流程发布目录和音频变更。
