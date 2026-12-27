# Endfield HUD · Phase 9 真机测速

本工具在电脑本地打开打包好的 HUD。它使用临时 Chrome 配置和生成的样本，不会上传成绩。首次运行需要联网从 npm 安装锁定的依赖。报告含 GPU 型号、浏览器版本和屏幕参数，分享前请检查。

## Windows

1. 安装 Node.js 24 和桌面版 Chrome。将目标显示器设为主屏，使用原生分辨率、100% 系统缩放和 100% 浏览器缩放，打开 Chrome 图形加速。接通电源，关闭录屏和其他高负载程序。保持窗口在前台，禁用自动休眠。
2. 将整个压缩包解压至可写目录，双击 `run.cmd`。先选 1（1080p 60 Hz）或 2（1440p 120 Hz）。短测用 CSS 和基础 WebGL2 跑静止、移动、滚动及组合输入，采样和预热共 138 秒，另需加载场景和追踪诊断。运行时不要移动鼠标。
3. 正式测量选 3 或 4。同一屏幕分别以四种路径交替跑 5 轮，每场预热 10 秒、采样 60 秒，每台至少 3 小时 6 分 40 秒。后四场覆盖 27 个模块、显示设置、笔记搜索、390×844 触控模拟。选 5 可进行 4K 60 Hz 压力测试，切换 50 次壁纸后连续操作 30 分钟。
4. 查看同目录的 `GPU-*.json`。每次生成独立文件，每场后保存进度。`blocked` 表示未开始采样，`interrupted` 或 `running` 表示未完成。若未通过预检，检查 Chrome 图形加速、屏幕分辨率、刷新率、缩放和全屏状态。不要绕过预检作为正式成绩。

## 其他平台

在解压目录运行以下命令。Linux 优先使用 /usr/bin/chromium，亦可通过环境变量 CHROMIUM_PATH 指定浏览器可执行文件。每次换一个新的 JSON 文件名。

```sh
npm ci --ignore-scripts --include=dev --no-audit --no-fund
node benchmark.mjs --hardware --pair --layers --trace --raw --width=1920 --json=quick.json
node benchmark.mjs --hardware --compare --suite=full --layers --trace --raw --width=2560 --json=full.json
node benchmark.mjs --hardware --suite=stress --width=3840 --json=stress.json
```

## 判读

- 比对相同 build、同一设备的结果。`completed` 表示采样结束。正式档逐场按五轮中位数评估，1080p 要求 FPS ≥ 59、1% Low ≥ 50、P95 ≤ 17.5 ms、超过 25 ms 的帧少于 1%。1440p 对应 118、100、8.75 ms 和 12.5 ms。4K 仅检查稳定性。
- `callbackBudget` 只反映浏览器回调。硬件预检无法证明显示器实际呈现帧数，`hardwareCertified` 始终为 false。在同一时段另用系统呈现跟踪工具（例如 Windows PresentMon）记录 Chrome 的实际显示帧时间及丢帧，按每场的 `startUTC` 和 `endUTC` 对齐记录。这两个时间包含调用开销，精确回调间隔见 `gaps`。
- 实际手机还需验证触控、陀螺仪、方向切换和快速滑动时的右栏绘制。工具不更改网站的默认渲染器。
