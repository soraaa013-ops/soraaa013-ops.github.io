# Sora 看板娘的原画与验收

博客首页右下角使用 Cubism Core 5.1。七张原画共用 520 × 920 的画幅。护发带的顺序是 collar → lift → cheek → temple → guard，回点访客是 collar → offer → touch。烘焙时按指尖、手腕、手肘定位，沿衣袖外轮廓配准相邻原画，每段生成 11 张过渡画。浏览器在一张 WebP 纹理内按连续进度取样，Cubism 驱动眼神、呼吸和发尾。无 WebGL 时用 Canvas 2D 读取同一张图集；减少动态时使用完整的接触姿势。许可见 [LICENSE.md](../../blog/sora-corner/LICENSE.md)。

## 怎样审图

1. **先锁定不动的部分。** 以 collar 对照脸型、侧马尾、缎带、裙长和放在裙前的手。只让这次动作需要的部位变化。把候选和相邻两张原画来回切换，看领口、肩宽和另一只手会不会跳动。
2. **看动作经过哪里。** 顺着肩、肘、腕看袖褶的走向，把手指伸向镜头时要看前后遮挡。看一次原速，再逐帧看抬手、接触、收手和被打断的瞬间。原画可以保留作参考，进入模型的版本单独选择。reach.png 曾因另一只手滑动被退回，新画 touch.png 进入成片。
3. **在博客里验收。** 查看三个样片，记录具体看到了什么。双手重影、关节翻折、静止部位跳动、手机裁切都退回对应的原画或绑定重做。指尖接触时可以停留。抬手和收手途中须连续，重点比较每个原画切换位置前后的袖口。分拍和相邻帧检查可参见 [Cubism Editor 的 Frame Step 与 Onion Skin](https://docs.live2d.com/en/cubism-editor-manual/new-function4-0/)。

| 样片 | 看什么 |
| --- | --- |
| [原画与分镜](review/poses.webp) | 七个中性关键姿势，以及从浏览器按时间取出的护发带、回点和打断帧 |
| [原速回放](review/motion.webp) | 三个动作并排播放，每秒 24 帧 |
| [实际网页](review/widget.webp) | 桌面浅色、手机深色、减少动态、无 WebGL，以及手机静态降级 |

## 重建与采样

在项目根目录执行。模型编译使用 PSD2Live 3.8.4、Kotlin 2.4.10、JVM 17。以下为 Bash 命令，PSD2LIVE_DIR 指向包含 lib/app 的安装目录。

```bash
jars=("$PSD2LIVE_DIR"/lib/app/*.jar)
classpath=$(IFS=:; echo "${jars[*]}")
build_dir=$(mktemp -d)
kotlinc -jvm-target 17 -classpath "$classpath" authoring/sora-corner/SoraModel.kt -d "$build_dir/rig.jar"
java -Djava.awt.headless=true -cp "$build_dir/rig.jar:$classpath" SoraModelKt authoring/sora-corner blog/sora-corner
```

修改原画或动作轮廓后，先重建浏览器纹理。arm-guides.json 保存指尖、袖口与肘部在 260 × 460 工作图上的坐标。bake_motion.py 用 NumPy、OpenCV 和 Pillow 提取手臂，补全露出的衣服与头发，生成七张完整姿势和 73 张手臂局部图。普通网页构建直接复制成品。

```bash
OPENBLAS_NUM_THREADS=1 python3 authoring/sora-corner/bake_motion.py
```

采样使用 Python 3、Pillow、Node.js、Playwright 和 Chromium。在一个终端启动博客预览。在另一个终端执行 capture。Node 须能加载 playwright 包；使用已有 Chrome 时可用 CHROME_BIN 指定可执行文件。

```bash
python3 blog/manage.py preview --port 3000
```

```bash
python3 authoring/sora-corner/review.py capture http://127.0.0.1:3000/blog/
```

采样会核对本地文件与预览资源，检查可见轮廓数量、三角形翻面和压缩、实际渲染与原画的轮廓和颜色差异、裙前手的位置，以及动作经过的姿势。还会跨过原画切换位置逐像素检查袖口是否突跳，并检查中间姿势是否真的区别于两个端点。通过后生成静态降级素材和样片。

## 发布判定

capture 只写采样结果。看片后更新 [decision.json](review/decision.json)，填写实际审查者、accept 或 rework，以及角色一致性、解剖、动作和页面表现四项观察。记录里的 inputs 和 evidence 来自本次 [capture.json](review/capture.json)。需要返工时在观察里指明动作、时刻和部位。修好后重新采样。

```bash
python3 authoring/sora-corner/review.py check
```

Pages 在打包前执行同一检查。原画、模型、动效、组件或样片改变后，旧判定失效。审查只覆盖博客看板娘。文章更新可沿用当前判定。
