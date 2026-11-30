# Sora 右下角模型

原画按关节拆件。parts.png 提供脸和马尾；limbs.png 是新绘的单臂躯干、上臂袖、前臂袖和手掌；向镜头伸出的指尖取自 reach.png。guard.png 保留作手势参照。

SoraModel.kt 把手臂分成肩、肘、腕三个连续关节。Lift 和 Extend 的二维参数网格记录 81 组关键形；手掌位置随前臂末端移动。靠近镜头时缩短投影臂长，只在手掌局部切换透视画稿。视线、眉眼、下巴、袖褶、发尾和呼吸分别绑定。编译使用 PSD2Live 3.8.4 的 lib/app JAR、Kotlin 2.4.10 和 JVM 17。运行 SoraModelKt，依次传入 parts.png 和 blog/sora-corner 输出目录。

motion.js 维护护发带、伸指和收手的分段曲线。中途切换动作时保留关节当前值和速度，指尖抵达接触姿态后显示涟漪。修改动作后用同一渲染器按每秒 24 帧导出 guard-motion.webp 和 reach-motion.webp，作为无 WebGL 时的降级动画。系统减少动态效果时使用对应静态姿势。

浏览器使用官方 Live2D Cubism Core 5.1.0。许可见运行目录 LICENSE.md。
