# Alhagi - 顾念笔记

一款基于 Milkdown / ProseMirror 与 CodeMirror 6 的桌面 Markdown 笔记应用，使用 Electron + Vue 3 构建。

当前仓库为**已实现状态**，包含完整编辑器、文件与多标签管理、搜索、多窗口、设置、中英文界面与测试体系。

## 技术栈

| 层 | 技术 |
|---|---|
| 桌面框架 | Electron 42 |
| 渲染框架 | Vue 3.4 + TypeScript + Pinia |
| 构建 | Vite 8 + vite-plugin-electron |
| 所见即所得 | Milkdown 7 / Crepe / ProseMirror |
| 源码模式 | CodeMirror 6 + @codemirror/lang-markdown |
| 测试 | Vitest（单元/集成）+ Playwright（E2E） |

## 主要能力

- **双编辑器**：WYSIWYG（Milkdown）+ 源码（CodeMirror），支持分屏与模式切换；两者共享同一份文档权威。
- **代码块**：Crepe 内嵌 CodeMirror，支持语法高亮、语言选择、复制与搜索定位。
- **搜索**：统一匹配器覆盖正文、代码块与源码；支持活动焦点侧搜索、代码块激活行定位、侧栏片段结果、整词/正则/大小写与替换。
- **文件与标签**：文件树、最近文件、多标签、跨窗口拖拽合并/分离、原生打开/保存/选择文件夹对话框。
- **窗口模式**：普通、便签（置顶小窗）、沉浸（全屏隐藏界面）；F11 与 Ctrl+Shift+Enter 均可进入沉浸模式。
- **写作辅助**：打字机、专注、大纲导航、任务列表、高亮、数学公式、表格、图片粘贴与导出（Markdown / HTML / PDF）。
- **界面**：中英文切换（类型化翻译键）、浅色/深色主题、独立设置窗口、命令面板与可自定义快捷键。

## 开发

要求 Node.js 20+（推荐 22/24）与 npm 10+。

```bash
npm install

# 开发模式（Vite + Electron）
npm run dev

# 类型检查
npm run typecheck

# 单元/集成测试
npm run test:run

# 生产构建（类型检查 + Vite 构建 + electron-builder）
npm run build
```

## 文档

当前有效文档：

- [文档索引](docs/README.md)
- [系统架构设计](docs/系统设计/系统架构设计.md)
- [搜索系统架构设计](docs/系统设计/搜索系统架构设计.md)
- [架构设计详解](docs/详细设计/架构设计详解.md)
- [用户界面设计](docs/详细设计/用户界面设计.md)
- [菜单设计](docs/详细设计/菜单设计.md)
- [产品需求文档](docs/需求分析/产品需求文档.md)
- [开发环境配置](docs/开发指南/开发环境配置.md)
- [架构规则](docs/ARCHITECTURE_RULES.md)

早期设计、重构计划、迁移记录与审查报告已归档到 [docs/archive](docs/archive/README.md)，仅作历史参考。

## 目录结构

```
electron/            Electron 主进程（窗口、文件、偏好、菜单、搜索等）
electron-protocol/   主/渲染共享协议（IPC、命令注册表、i18n 字典）
src/core/            领域层：实体、用例、Ports
src/adapters/        网关、仓储、Mediator handlers
src/infrastructure/  DI 容器与适配器实现
src/services/        渲染端服务（编辑器、搜索、导出、字体等）
src/stores/          Pinia 状态
src/composables/     业务组合式函数
src/components/      UI 组件
src/styles/          全局样式与主题变量
docs/                当前文档 + archive 历史归档
```
