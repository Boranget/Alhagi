# Alhagi - AI 助手开发指南

**最后更新:** 2026-12-27  
**状态:** 已实现，持续迭代  
**目标读者:** AI 编程助手

---

## 1. 项目速览

- Electron 42 + Vue 3.4 + TypeScript + Pinia + Vite 8。
- 编辑器：Milkdown 7 / Crepe / ProseMirror（WYSIWYG）+ CodeMirror 6（源码/分屏）。
- 共享协议：`electron-protocol/`（IPC、命令注册表、i18n 字典）。
- 测试：Vitest 5 + Playwright `_electron`。
- 当前基线：540 个 Vitest 测试通过（61 文件）、83 个 Playwright E2E 通过；`npm run lint` 零警告。

## 2. 必读文档

1. `docs/ARCHITECTURE_RULES.md` — 分层与依赖规则。
2. `docs/系统设计/系统架构设计.md` — 进程/模块/数据流。
3. `docs/系统设计/搜索系统架构设计.md` — 搜索实现。
4. `docs/详细设计/架构设计详解.md` — 编辑器池、偏好、命令。
5. `docs/AI_CODE_STYLE.md` — 代码风格。
6. `docs/research/typora-editor-internals.md` — Typora 0.9.96 内核逆向（互操作性参考）。
7. `docs/research/alhagi-structure-matrix.md` — 复杂文档 fixture、编辑/保存回归与已知规范化差异。

## 3. 核心不变量（不要破坏）

1. **Core 层不依赖 UI/Store/Electron**，Ports 定义在 `src/core/domain/ports/`。
2. **`tabsStore.content` 是文档唯一权威**；编辑器通过 `DocumentSync` 同步，不要直接互写两个编辑器。
3. **偏好 single-writer**：所有写入走主进程，广播 patch 回所有窗口；不要 v-model 直绑持久化字段。
4. **i18n 类型化**：UI 文案必须用 `t('键')`；`zhCN` 是源字典，`en` 必须同构；不要硬编码中文/英文界面字符串。
5. **命令注册表唯一**：菜单/命令面板/快捷键共用 `electron-protocol/commands/registry.ts`。
6. **快捷键 capture 阶段**：全局快捷键优先于编辑器，但 Ctrl+C/V/X/A/Z 在输入区内放行。
7. **搜索统一**：正文/代码块/源码共用 `searchMatcher`；代码块只绘制外层快照，不在内部重新匹配。
8. **窗口几何归主进程**：跨窗口拖拽落点由主进程判定；不要在渲染端自行拼 screenX/Y。
9. **大文档**：超过 `EDITOR.LARGE_DOCUMENT_THRESHOLD` 强制源码模式。
10. **博客核心与 Electron 解耦**：`electron/blog/` 不引入 Electron，只暴露 `detectBlog` / `buildBlog`；IPC、loopback 预览服务和浏览器打开只在 `BlogService`/`BlogPreviewServer`。
11. **博客输出安全**：输出目录必须在博客根内、不能等于/包含源目录；只用上次 manifest 清理本次未生成的文件，未知文件保留。

## 4. 修改工作流

```bash
npm run typecheck
npm run test:run
npm run build
```

- UI 改动：优先补 E2E 或组件测试；
- 纯逻辑/搜索匹配：补 Vitest；
- 涉及原生对话框/窗口：用 Playwright + 可选 Windows-MCP 真机验证；
- 每次提交前确保工作区干净、临时测试文件不提交。

## 5. 常见坑

- **搜索**：不要再用 CodeMirror `SearchQuery` 作为应用搜索语义；统一走 `searchMatcher`。
- **代码块**：Crepe `CodeMirrorBlock` 会懒创建/回收；搜索状态必须在注册时主动拉取快照。
- **代码块定位**：用 `posAtDOM` + `editorViewRegistry`，不要再依赖 `pmViewDesc/getPos` 内部字段。
- **分屏**：搜索跟随聚焦侧；切换焦点要清旧侧并重跑当前查询。
- **替换格式**：跟随命中首字符 mark，不要写回“共同格式”旧逻辑。
- **编辑器初始化**：不要在 CodeMirror 构造期间 dispatch 高亮效果，延后一拍。
- **i18n**：新增键必须同时中英文；缺失键编译期会报错。
- **窗口模式**：沉浸模式已合并全屏；F11 是隐藏别名，不要再新增“全屏”菜单项。
- **菜单**：不要再恢复 Vue 自绘 MenuBar；菜单由主进程原生构建。
- **测试**：Vitest 在无 Pinia 环境可能直接构造服务，访问 store 要做安全降级。
- **prosemirror-model 版本**：暂固定 `1.25.11`。Crepe 的行内数学 `toDOM` 返回 HTML 元素，低于 1.25.10 会 `Invalid array passed to renderSpec`；1.25.12+ 的严格属性校验会让 Crepe 的列表/图片节点被丢弃。升级前必须跑 `structure-matrix.spec.ts`。
- **图片块**：Crepe 原生 `image-block` 把 alt 当缩放比例，`src/plugins/imageBlockAltPlugin.ts` 已扩展独立 `alt`；不要删除，否则编辑后图片 alt 会变成 `1.00`。
- **表格点击**：Crepe 原生 `TableNodeView` 用旧 state 延迟 dispatch 选区；`src/plugins/tableBlockFixPlugin.ts` 已修复，不要移除。

## 6. 文档维护

- 当前文档只写实际实现。
- 过期设计/迁移/审查内容直接删除或改写，只保留与当前实现一致的文档。
- 修改架构/搜索/窗口行为时同步更新对应文档与验收说明。
