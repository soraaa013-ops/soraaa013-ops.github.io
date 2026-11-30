# Sora 右下角模型

parts.png 为本次原创分件图。左半幅为脸、刘海和高马尾，右半幅为捏袖口的身体。SoraModel.kt 在眼部加密三角网格，把倾头、眨眼、视线、发尾、呼吸和袖口六个参数写入 Cubism 模型。运行时结合指针位置和互动动作采样参数。

用 PSD2Live 3.8.4 的 lib/app JAR 作为类路径，使用 Kotlin 2.4.10、JVM 17 编译 SoraModel.kt。执行 SoraModelKt，依次传入 parts.png 路径和 blog/sora-corner 输出目录。

浏览器使用官方 Live2D Cubism Core 5.1.0 计算模型形变。渲染器、角色动作、交互和对白由本项目维护。Core 的版权与许可见运行目录的 LICENSE.md。
