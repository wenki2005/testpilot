# 跨页面共享

`web/src/shared/` 放**多个页面都会用到的**前端模块（事件、工具、通用组件）。只在单个功能里用的组件请放在 `web/src/features/<功能>/`。

| 文件 | 职责 |
| --- | --- |
| `project-selection.ts` | 侧栏项目选择事件（`sidebarProjectEvents`），页面间同步当前系统 |
| `script-origin-label.tsx` | 脚本来源标签的统一渲染 |
| `case-evidence-dialog.tsx` / `.css` | 用例证据弹窗：预期/实际/截图，执行测试、运行报告、项目状态共用 |
| `modal.tsx` | 极简模态容器，供跨页面弹窗复用 |
| `feedback.tsx` / `.css` | 全局反馈宿主：`toast()` 轻提示与 `confirmAction()` 应用内确认弹窗 |

约定：

- 新增跨页面组件时先放这里，再从 `features/*` 以相对路径引用。
- 不要从这里反向导入 `features/*`，避免循环依赖。
- 页面壳、路由、侧栏属于 `web/src/app/`，不放这里。
