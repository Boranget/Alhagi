# 博客功能技术验证与实现报告

> **历史归档（2026-12-29）**：Phase 0 / 0.5 / 1 已完成，博客功能已实现。本文保留验证与实现记录，当前行为以《产品需求文档》与代码为准。

**验证日期:** 2026-12-26（Phase 0/0.5），2026-12-27（Phase 1 MVP）  
**状态:** ✅ Phase 0 / 0.5 通过；✅ Phase 1 生成器核心完成；✅ Phase 2/3 MVP 已集成（侧栏、生成、主窗口内嵌预览、浏览器打开、明暗主题）

---

## 1. 结论

Phase 0（技术验证）与 Phase 0.5（front-matter 一等公民节点）均已完成，下一步进入 Phase 1（博客生成器核心）。

关键结论：

1. **风险已证实**：把整篇文件交给 Crepe 时，YAML front-matter 会被改写成水平线 + 普通段落，标题/标签等结构被破坏。
2. **边界分流是有效的过渡方案，但未采用**：Phase 0 用文本切分/合并验证了可行性；用户明确要求必须通过真实节点实现，不接受补丁，因此该方案仅保留为历史记录。
3. **节点已实现并通过验收**：`remark-frontmatter` 把 mdast `yaml` 节点接入 Milkdown；front-matter 在 WYSIWYG 中是可直接编辑的 ProseMirror textblock，保存、源码切换、分屏、撤销/重做都走原生链路。
4. **渲染可行**：unified/remark + remark-gfm + remark-rehype + rehype-highlight 能正确处理真实博客文章的标题、代码块、图片和 GFM 表格。
5. **不需要降级**：不需要把博客文章强制成源码模式。
6. **生成器已落地**：`electron/blog/` 完成博客识别、配置读取、文章扫描、永久链接、Markdown 渲染、分类/标签/归档、RSS、搜索索引、相对资源复制和输出清单安全清理。
7. **应用内闭环已可用**：侧栏博客面板可检测/初始化/生成/预览；预览直接嵌入主窗口，使用仅监听回环地址的临时服务加载输出；“在浏览器中打开”使用 `file://` 首页；生成站点在浅色和深色下均可正常浏览。

---

## 2. 验证环境

| 项目 | 值 |
|---|---|
| 应用 | Alhagi（当前分支 `refactor/architecture-cleanup`） |
| 平台 | Windows 10 |
| 构建 | `npx vite build` |
| E2E | Playwright + Electron |
| 单元测试 | Vitest |
| 真实样本 | `Boranget/boranget.github.io` 的 3 篇文章 |

---

## 3. 验证 1：front-matter 风险（修复前）

临时文件：

```md
---
title: Phase0 Frontmatter
date: 2026-12-26 10:00:00
tags:
  - test
categories:
  - 笔记
---

# Phase0 heading

body text
```

修复前，用 WYSIWYG 修改正文并保存，结果被改写为：

```md
***

title: Phase0 Frontmatter
date: 2026-12-26 10:00:00
tags:

* test
  categories:

* 笔记

# Phase0 heading

body text
```

同时编辑器正文里能看到 `title: ...`、`tags:` 等 YAML 内容。

**结论：风险真实存在，且不是边缘情况。** 只要博客文章使用标准 front-matter，就不能把整篇文件直接交给 Crepe。

---

## 4. 验证 2：编辑器边界分流（历史方案，已移除）

Phase 0 曾在编辑器边界把文件拆成 `{ frontmatter, body }`，Crepe 只接收正文，保存时再合并。该方案当时通过了 3 个 E2E 场景，但最终被节点方案取代。

节点接入后已删除：

- `src/infrastructure/adapters/editors/frontmatterBoundary.ts`
- `src/infrastructure/adapters/editors/__tests__/frontmatterBoundary.test.ts`
- `tests/e2e/blog-phase0.spec.ts`

保留这段记录只用于说明验证过程，不代表当前实现。

---

## 5. 验证 3：Markdown 渲染

临时安装（未写入 `package.json`）：

| 包 | 验证版本 |
|---|---|
| `remark-rehype` | 11.1.2 |
| `rehype-stringify` | 10.0.1 |
| `rehype-slug` | 6.0.0 |
| `rehype-highlight` | 7.0.2 |
| `highlight.js` | 11.13.0 |

已有依赖：

- `unified` 11.0.5
- `remark-parse` 11.0.0
- `remark-gfm` 4.0.1
- `remark-frontmatter` 5.0.0（直接依赖，节点方案正在使用）
- `remark-math` 6.0.0（传递依赖）
- `katex` 0.16.46（传递依赖）

### 5.1 真实文章 1：`3dmax.md`

| 指标 | 结果 |
|---|---|
| 输出大小 | 7,782 字节 |
| H1 | 28 |
| H2 | 19 |
| 图片 | 14 |
| 链接 | 4 |

图片相对路径保持原样：

```html
<img src="3dmax/74d0941e61d9446297f531b011806d57.png" alt="img">
```

结论：中文标题、相对图片、列表、链接渲染正常。

### 5.2 真实文章 2：`2FA与TOTP原理及实现.md`

| 指标 | 结果 |
|---|---|
| 输出大小 | 11,945 字节 |
| 代码块 | 3 |
| 图片 | 1 |
| 高亮类 | `hljs language-xml`、`hljs language-java` |

结论：代码块语言识别与 highlight.js token 高亮正常。

### 5.3 GFM 合成样本

| 能力 | 结果 |
|---|---|
| 表格 | ✅ |
| 任务列表 | ✅ |
| 删除线/自动链接（GFM） | ✅（由 remark-gfm 提供） |
| 数学公式 | ⏸ 未启用，`$...$` 原样保留 |

结论：v1 可以不启用数学；如现有文章公式较多，Phase 3 再引入 `remark-math` + `rehype-katex`。

---

## 6. Phase 0.5：Front-matter 一等公民节点

### 6.1 语义

1. 必须是**文档第一行** `---`（允许 BOM，不允许前面有空行）；
2. 必须存在闭合分隔线 `---`；`...` 闭合当前未支持（Hexo 实际样本均使用 `---`，如后续遇到再扩展）；
3. 只允许一个，且必须在文档首位；
4. 其他位置的 `---` 按 CommonMark 处理：分割线；紧贴段落时是 setext H2 下划线。

实现上不自己写正则：`remark-frontmatter` 只识别文档开头、带闭合分隔线的 YAML 块，其他位置仍交给 CommonMark。

### 6.2 实现方式

**ProseMirror 原生 textblock 节点，不使用 NodeView，不嵌 CodeMirror。**

| 文件 | 职责 |
|---|---|
| `src/plugins/frontmatter/schema.ts` | `$nodeSchema('frontmatter')`：`content: 'text*'`、`marks: ''`、`code: true`、`defining`、`isolating`；mdast `yaml` ↔ ProseMirror 节点 |
| `src/plugins/frontmatter/index.ts` | 在同步 prepare 阶段注册 `remark-frontmatter`，并组合 feature |
| `src/plugins/frontmatter/inputRule.ts` | 文档第一段输入 `---` 创建空 frontmatter；其他位置让位给 hr |
| `src/plugins/frontmatter/positionPlugin.ts` | 每次 doc 变化后保证最多一个、且只能在首位 |
| `src/plugins/frontmatter/selectionPlugin.ts` | 按键前把 DOM 选区同步进 ProseMirror，修复点击后立刻回车的竞态 |
| `src/plugins/frontmatter/highlightPlugin.ts` | 用 Decoration 做轻量 YAML 高亮：键、值、冒号、列表符号分色 |
| `src/infrastructure/adapters/editors/EditorPool.ts` | 创建与主题重建两处 `.use(frontmatterFeature)` |
| `src/styles/main.scss` | 改为只针对 `pre[data-frontmatter]`，不再误伤第一个普通代码块 |

不恢复旧 NodeView 的原因：

- 旧 NodeView 依赖约 1000 行 `CustomCodeMirrorBlock`，是为了代码块的语言选择、复制、预览、主题切换，frontmatter 不需要；
- 嵌套 CodeMirror 会引入焦点、选区、IME、撤销/重做与主编辑器同步的额外复杂度；
- 原生 textblock 的文本选择、输入法、撤销、复制粘贴、源码分屏都是现成语义；
- YAML 高亮已用 Decoration 实现轻量的键/值/列表分色；完整 YAML 语义与 Lezer 级高亮可后置。

### 6.3 选区竞态与主题同步修复

点击 frontmatter 后，浏览器会立刻更新 DOM 选区，但 ProseMirror 的 `state.selection` 要等 `selectionchange` 才对齐。用户紧接着按 Enter / Backspace / 方向键时，PM 会拿旧 selection 执行命令，典型表现是「光标在第一行，回车却插到节点开头」。

`selectionPlugin` 在 keymap 之前把 DOM 选区同步回 state；只在本插件认为选区落在 frontmatter 内时动手，输入法组合期间和带 Ctrl/Meta/Alt 的快捷键直接跳过。

frontmatter 是 `isolating` 节点，ProseMirror 默认在节点边界处不会合并/删除，导致空节点或整块 YAML 无法用 Backspace 移除。`deleteCommands` 的约定是：光标在节点内容最开头按 Backspace（或最末尾按 Delete）时，空节点直接删除；非空节点先选中整块，第二次按键再删除，避免误删元数据；删除操作可撤销；命令有 7 个独立单测，键位只由 `deletePlugin` 做薄绑定。

CodeMirror 的 githubLight/githubDark 是 JS extension，不会跟随 `data-theme` 的 CSS 变量。现在主进程适配器读取实际生效的 `data-theme`，并由 `EditorContainer` 监听根元素主题变化，实时重配源码/分屏两侧的 CodeMirror；Crepe 本身仍由 CSS 变量驱动，切主题不再销毁实例。

### 6.4 E2E 覆盖

`tests/e2e/frontmatter-node.spec.ts` 共 12 个用例：

| 场景 | 结果 |
|---|---|
| 顶部 frontmatter 渲染为节点，正文独立；键/值/列表有语法分色 | ✅ |
| 点击后立刻回车，换行插入当前行尾 | ✅ |
| 起始处 Backspace 先选中整块，再按一次删除且保留正文 | ✅ |
| 空 frontmatter 一次 Backspace 即可删除 | ✅ |
| 删除 frontmatter 后撤销可恢复 | ✅ |
| 直接编辑 frontmatter 后保存，结构与正文都保留 | ✅ |
| 文档开头输入 `---` 创建 frontmatter 节点 | ✅ |
| 编辑可撤销/重做 | ✅ |
| 分屏模式下源码与预览同时显示，保存仍保留 | ✅ |
| 正文中间的 `---` 仍是分割线 | ✅ |
| 没有闭合分隔符的 `---` 不吞正文 | ✅ |
| 源码模式修改 frontmatter，切回 WYSIWYG 仍是节点 | ✅ |
| 源码/分屏 CodeMirror 在浅色与暗色间实时切换 | ✅（`theme-editor.spec.ts`） |

尚未自动化的边界：鼠标拖拽节点位置、真实中文输入法组合、复制粘贴第二个 frontmatter、非法 YAML 校验。

---

## 7. 自动化结果

| 检查 | 结果 |
|---|---|
| `npm run test:run` | ✅ 532 passed（59 files） |
| `npm run typecheck` | ✅ 通过 |
| `npm run lint` | ✅ 通过 |
| `npx vite build` | ✅ 通过 |
| 全量 E2E（串行） | ✅ 83 passed |
| 博客 E2E | ✅ 2 passed（检测→生成→预览；普通目录初始化） |

同时清理了 `tests/e2e/mcp-comprehensive.spec.ts` 的测试基础设施问题：

- 隐藏编辑器用 `.first()` 命中旧实例 → 改为 `:visible`；
- `afterAll` 在 Windows 上等待 Electron 退出超时 → 改为超时后强杀进程树；
- 对话框元素在可见性检查与点击之间被关闭导致 30s 超时 → 缩短点击超时并忽略已消失元素。

---

## 8. 代码改动清单

| 文件 | 改动 |
|---|---|
| `src/plugins/frontmatter/schema.ts` | 新增：frontmatter ProseMirror 节点与 Markdown 互转 |
| `src/plugins/frontmatter/index.ts` | 新增：注册 `remark-frontmatter`，组合 feature |
| `src/plugins/frontmatter/inputRule.ts` | 新增：文档开头 `---` 创建节点 |
| `src/plugins/frontmatter/positionPlugin.ts` | 新增：唯一 + 首位约束 |
| `src/plugins/frontmatter/selectionPlugin.ts` | 新增：按键前同步 DOM 选区 |
| `src/plugins/frontmatter/highlightPlugin.ts` | 新增：轻量 YAML 键/值/列表高亮 |
| `src/infrastructure/adapters/editors/EditorPool.ts` | 接入 frontmatter feature；内容为空时不再回退旧缓存；主题切换只重配 CodeMirror |
| `src/infrastructure/adapters/editors/MilkdownAdapter.ts` | 按实际生效的 data-theme 判断编辑器亮暗，而不是系统主题 |
| `src/components/Editor/EditorContainer.vue` | 监听根元素主题变化，实时更新源码/分屏 CodeMirror |
| `src/adapters/composables/useEditorContext.ts` | 暴露 updateTheme 给编辑器组件 |
| `src/styles/main.scss` | 删除误伤第一个代码块的旧选择器，新增 `pre[data-frontmatter]` 样式 |
| `src/plugins/frontmatter/deleteCommands.ts` | 新增：纯 ProseMirror 删除命令；非空先选中、空节点直接删，文档只剩 frontmatter 时补空段落 |
| `src/plugins/frontmatter/deletePlugin.ts` | 新增：Backspace/Delete 到标准 keymap 的薄绑定 |
| `tests/e2e/frontmatter-node.spec.ts` | 新增：12 个真实编辑器用例 |
| `tests/e2e/theme-editor.spec.ts` | 新增：源码/分屏亮暗主题跟随用例 |
| `tests/e2e/mcp-comprehensive.spec.ts` | 修复隐藏元素定位与 Electron 清理超时 |
| `electron/blog/**` | 新增：博客生成器核心（配置、识别、front-matter、文章扫描、永久链接、Markdown、资源、分类/标签、RSS、搜索、清单、主题） |
| `electron/blog/theme/**` | 新增：固定 Butterfly 风格主题、响应式布局、TOC、lightbox、明暗切换、代码复制 |
| `electron/services/BlogService.ts` | 新增：检测/初始化/生成/打开输出/主窗口内嵌预览服务/浏览器打开 |
| `electron/blog/previewServer.ts` | 新增：仅监听回环地址的预览服务，随机 token + 路径/符号链接逃逸校验 |
| `src/components/Blog/BlogPreview.vue` | 新增：主编辑区内嵌 iframe、返回/刷新/浏览器打开/关闭工具条 |
| `electron-protocol/blog.ts`、`channels.ts`、`electron-api.ts` | 新增博客 IPC 契约与 5 个通道 |
| `electron/preload.ts`、`src/services/electron/ElectronService.ts`、`src/adapters/gateways/BlogGateway.ts` | IPC 三段同步与渲染端网关 |
| `src/stores/blog.ts`、`src/components/Sidebar/BlogPanel.vue` | 新增博客状态与侧栏面板（检测、初始化、生成、预览、错误/警告） |
| `src/components/Sidebar/EnhancedSidebar.vue`、`src/types/index.ts` | 新增始终可见的博客 Tab |
| `electron-protocol/i18n/dictionaries.ts` | 新增博客中英文案 |
| `package.json`、`vitest.config.ts` | 加入统一渲染依赖；单元测试 include `electron/blog/**` |
| `tests/e2e/blog.spec.ts` | 新增：真实 Electron 内检测→生成→主窗内嵌预览、明暗主题、浏览器打开、普通目录初始化 |
| `index.html` | CSP 增加 `frame-src http://127.0.0.1:*`，允许主窗加载 loopback 预览 |
| `src/components/common/InputDialog.vue`、`SelectDialog.vue` | 修复按钮类名与样式选择器不一致导致暗色原生白按钮 |
| `src/services/search/*.ts` | 暗色搜索高亮从荧光青/品红改为与预览侧一致的橙色系 |
| `src/styles/main.scss`、`variables.scss`、`CommandPalette.vue`、多个组件 | 补齐主题变量、`--on-primary`、frontmatter/代码行号/表头/palette chip 对比度 |

---

## 9. 历史发现：frontmatter 一等公民节点曾经存在

本报告最初写“Milkdown/Crepe 没有 front-matter 节点”，这句话只对**当时接入的管线**成立；项目历史上确实做过一等公民节点：

| 提交 | 内容 |
|---|---|
| `4d1783f` | 首次加入 YAML frontmatter 支持 |
| `05681e8` | 重构为一等公民节点：`schema` + `nodeView` + `inputRule` + `positionPlugin`，并在 `crepeEditorManager` 中 `.use(frontmatterFeature)` |
| `cfcb86f` | 重写 `crepeEditorManager.ts`，丢掉 `frontmatterFeature` 与自定义 CodeMirror 插件的接线 |
| `8df0fae` | 把 `src/plugins/frontmatter/` 及 `CustomCodeMirrorBlock.ts` 等作为死代码删除 |

旧实现不是不可恢复，但不能直接拷回：NodeView 依赖已删除的 `CustomCodeMirrorBlock.ts`（约 1000 行）及其插件/loader/theme，和当前 Crepe 内置 CodeMirror feature 不是同一条链路。本次只保留其 `schema/inputRule/positionPlugin` 思路，换成原生 textblock。

---

## 10. Phase 1 MVP 实现结果

### 10.1 能力范围

- **识别**：`blog.json` 显式标记，或 Hexo `_config.yml` + `source/_posts`；普通目录不误判。
- **配置**：标题、副标题、作者、描述、语言、站点 URL、每页数量、永久链接、源/输出目录、主题强调色/公告/副标题/起始年份；输出目录强制限制在博客根目录内。
- **文章**：扫描 front-matter，跳过 draft/`published: false`/隐藏目录；日期、更新日期、标签、分类、描述、封面、slug/permalink 覆盖；非法 front-matter 回退文件信息并给 warning。
- **渲染**：unified/remark + GFM + rehype-highlight + rehype-slug；标题锚点、TOC、表格、任务列表、代码高亮、相对图片/附件复制与改写。
- **页面**：首页分页、文章、归档、分类索引/详情、标签索引/详情、RSS、`search.json`；主题含导航、作者卡、公告、最近更新、分类/标签云、站点信息、页脚、返回顶部、代码复制、图片 lightbox、TOC 滚动高亮、明暗切换、响应式和打印样式。
- **安全**：输出目录校验、清单式清理只删除上次生成且本次不再生成的文件、manifest 路径拒绝 `..`/绝对路径、资源必须位于文章目录内。
- **集成**：侧栏博客 Tab 始终可见；无文件夹时引导打开；非博客目录可一键初始化（`blog.json` + 示例文章）；生成/内嵌预览/浏览器打开/打开输出目录；预览服务自动构建，路径限制在输出目录内。

### 10.2 验证结果

- `electron/blog` 6 个测试文件 / 54 个用例：识别、front-matter、永久链接、清单安全、loopback 预览路径/重定向/MIME、完整 fixture 构建（中文标题/路径、图片、附件、封面、分页、分类/标签、RSS、search.json）。
- `tests/e2e/blog.spec.ts` 2 个真实 Electron 用例：检测→生成→预览→明暗主题；普通目录初始化→生成。
- 生成 fixture 的首页、文章页、明暗主题均已截图检查；主窗口内嵌预览与浏览器打开均已验证。

### 10.3 已知限制

1. **未跑完整 202 篇真实站点**：fixture 覆盖结构，但不代表全量性能与边界；Phase 4 再做。
2. **Hexo 标签** `{% ... %}` 不解析：保留原文并产生 warning。
3. **原始 HTML** 未引入 `rehype-raw`：Markdown 中的原始 HTML 标签会被丢弃。
4. **数学公式**未启用：`$...$` 按普通文本输出。
5. **文章内相对 `.md` 链接**不改写为站内路由，只保留原文并 warning。
6. **没有内置搜索页面**：仅生成 `search.json`；没有 404、sitemap、atom。
7. **新建文章/博客设置 UI 未实现**：目前通过文件树新建文章，`blog.json` 手工编辑；尚未加入菜单/命令面板入口。
8. **主题图片配置**（头像/背景图）未实现；文章封面已支持。
9. **拖拽/IME/非法 YAML 可视化校验**仍未自动化。

---

## 11. 后续建议

1. 用 202 篇真实博客副本做 Phase 4 验收与性能测试；
2. 增加“新建文章（自动 front-matter）”和博客设置面板；
3. 增加站内搜索页，按需支持数学公式和 `rehype-raw`；
4. 增加文章内 `.md` 链接的路由改写；
5. 在菜单/命令面板暴露博客生成与预览，减少对侧栏的依赖；
6. 保持 `npm run test:run`、全量 E2E、typecheck、lint、build 为合并前基线。
