# Manto Eat 首页 Design QA

- source visual truth: `C:\Users\fgt\AppData\Local\Temp\codex-clipboard-490bd773-a25c-457c-a898-a74ab7e57ffe.png` 与 `C:\Users\fgt\AppData\Local\Temp\codex-clipboard-8dfc2fdc-0a43-4ff7-9190-7bf25956f70c.png`
- implementation capture: in-app browser `http://127.0.0.1:3000/`
- viewport: desktop 1476 × 784 CSS px；mobile 390 × 844 CSS px
- density normalization: deviceScaleFactor 约 1
- state: light mode；首页；预算 70

**Full-view comparison evidence**

- 桌面端馒头已向右移动，与“生成菜单”之间保留清晰空隙。
- 预算输入采用参考图的大胶囊、浅灰背景和柔和投影；“生成”按钮嵌入右侧。
- 移动端馒头已下移，标题、输入框与底部导航均完整显示。

**Focused region comparison evidence**

- 标题普通文字均为 `rgb(36, 39, 41)`，只有“生成菜单”保留品牌橙色。
- 输入值和 `¥` 使用 `Noto Sans SC Variable`；按钮文案只有“生成”。
- 390px 视口下 `innerWidth` 与页面 `scrollWidth` 均为 390px，无横向溢出。

**Findings**

- 无未解决的 P0 / P1 / P2 问题。
- 未引入 Apple Spotlight 的搜索内容、快捷入口或动画依赖。

**Interaction and runtime checks**

- 预算由 70 改为 90 后正常更新，随后恢复为 70。
- 输入框聚焦样式、按钮禁用条件和原生成回调保持有效。
- 浏览器控制台无 error / warning。

final result: passed
