# Alhagi 复杂文档结构矩阵与编辑回归报告

**日期：** 2026-12-27  
**范围：** Markdown 块的渲染、编辑、保存、源码往返；不覆盖博客生成器视觉效果。  
**fixtures：** `tests/fixtures/all-structures.md`、`tests/fixtures/blog/markdown-guide.md`（Boranget 博客原文副本）。

---

## 1. 结论

本轮用两类样本做了全结构回归：

1. **人工全结构矩阵**：一次覆盖 frontmatter、1–6 级标题、段落与行内标记、引用、嵌套列表、任务列表、表格、代码块、数学、图片、分割线、脚注、HTML。
2. **真实博客副本**：Boranget 博客仓库 `markdown规范教程` 原文，覆盖真实的长文、代码块、表格、标题层级与不规范链接。

结果：

- 新增 **5 个 Playwright E2E**，全部通过。
- 新增 **2 个 Vitest 单元测试**，全部通过。
- 全量测试：**532 个 Vitest（59 文件）/ 83 个 Playwright E2E** 通过。
- 修复了 4 个在测试中暴露的真实问题（见 §4）。

当前结论：**Alhagi 的主编辑链路可以承载复杂 Markdown 文档；但“保存”不是逐字节保真，而是按 remark-stringify 的规范化输出。** 结构语义保留，排版细节会规范化，见 §5。

---

## 2. 测试入口

| 类型 | 文件 | 覆盖 |
| --- | --- | --- |
| E2E | `tests/e2e/structure-matrix.spec.ts` | 全结构渲染、编辑保存、真实博客、逐块编辑、源码往返 |
| Unit | `src/plugins/frontmatter/__tests__/highlightPlugin.test.ts` | frontmatter Decoration 不越过节点边界 |
| Unit | `src/plugins/frontmatter/__tests__/deleteCommands.test.ts` | frontmatter 删除命令（既有） |
| Fixture | `tests/fixtures/all-structures.md` | 人工全结构矩阵 |
| Fixture | `tests/fixtures/blog/markdown-guide.md` | Boranget 博客原文副本 |
| Fixture | `tests/fixtures/pixel.png` | 相对图片路径测试 |

复现：

```bash
npx vite build
npx playwright test tests/e2e/structure-matrix.spec.ts --workers=1 --reporter=line
npx vitest run src/plugins/frontmatter/__tests__/highlightPlugin.test.ts
```

全量：

```bash
npm run test:run
npm run typecheck
npm run lint
npx playwright test --workers=1
```

---

## 3. 结构覆盖矩阵

| 结构 | 渲染断言 | 编辑/保存断言 | 结果 |
| --- | --- | --- | --- |
| frontmatter | `pre[data-frontmatter]`、YAML 高亮 | 字段、列表值、正文不互染 | ✅ |
| 1–6 级标题 | `h1`–`h6` 各 1 个；另测 setext | 标题追加文本后仍为对应级别 | ✅ |
| 段落与行内 | 粗体、斜体、粗斜体、删除线、高亮、行内代码、链接、自动链接、行内数学、行内 HTML | 段落编辑后保存，行内标记保留 | ✅ |
| 引用 | `blockquote`，含段落/列表/代码块 | 引用内容与嵌套结构保留 | ✅ |
| 无序列表 | 多层嵌套 `ul` | 追加列表项、回车新增项 | ✅ |
| 有序列表 | `ol[start=3]`、嵌套 `ol` | 保存后起始编号保留 | ✅ |
| 任务列表 | `span.label.checked` / `.unchecked` | 点击切换后保存为 `[x]` | ✅ |
| 表格 | `table`、`th`、`td`、对齐 | 单元格编辑、保存，表格结构保留 | ✅ |
| 代码块 | `.milkdown-code-block`（js/json/无语言） | 进入 CodeMirror 追加代码后保存 | ✅ |
| 数学块 | LaTeX 代码块 + KaTeX 预览 | 保存为 `$$...$$` | ✅ |
| 行内数学 | `[data-type="math_inline"]` + KaTeX | 保存为 `$...$` | ✅ |
| 图片 | `.milkdown-image-block img`、相对 `file:///` 路径 | 图片 alt 与 title 保存后不变 | ✅ |
| 分割线 | `hr` | 保存为 `***` | ✅ |
| 脚注 | `sup[data-type="footnote_reference"]`、`dl` | `[^note]` 与定义保留 | ✅ |
| HTML | `[data-type="html"]` 行内/块级 | 原文保留 | ✅ |
| 源码模式 | `.cm-content:visible` | 源码追加后切回 WYSIWYG，再保存结构不丢 | ✅ |
| 真实博客长文 | 16 个 h1、2 个表格、19 个代码块 | 编辑首标题后保存，章节/代码/表格保留 | ✅ |

---

## 4. 本轮修复的问题

### 4.1 frontmatter 高亮 Decoration 越过节点边界

**文件：** `src/plugins/frontmatter/highlightPlugin.ts`  
**现象：** frontmatter 后面的标题/段落被加上 `frontmatter-value` class，正文样式被污染。  
**根因：** `lineEnd` 已经是 YAML 文本内的绝对偏移，代码又叠加了一次 `lineStart`，导致多行 YAML 的价值区间越界。  
**修复：** `base + lineStart + lineEnd` → `base + lineEnd`。  
**回归：** `highlightPlugin.test.ts` 断言所有 decoration 的 `to <= frontmatter.nodeSize - 1`。

### 4.2 行内数学导致整篇文档空白

**现象：** 打开包含 `$x^2$` 的文档时，渲染进程抛 `RangeError: Invalid array passed to renderSpec`，编辑器内容为空。  
**根因：** Crepe 的 `math_inline` schema 的 `toDOM()` 返回一个 `HTMLSpanElement`；项目锁定的 `prosemirror-model@1.25.6` 的 `DOMSerializer.renderSpec` 只处理数组/文本节点，不处理 HTML 元素。  
**修复：** 将 `prosemirror-model` 固定到 `1.25.11`。这是第一个包含 “Allow non-HTML elements in DOMOutputSpec” 修复、且尚未引入 1.25.12 严格属性校验的版本。  
**验证：** 行内数学渲染为 KaTeX，文档其余内容正常；全量 E2E 通过。

> 说明：没有直接升到 1.26.x。1.25.12+ 的属性校验会让 Crepe 的部分 list/image 节点在解析时被丢弃（本地实测列表/图片整块消失），因此本项目暂时固定在 1.25.11。

### 4.3 图片 alt 在编辑后被改写为 `1.00`

**文件：** `src/plugins/imageBlockAltPlugin.ts`、`EditorPool.ts`  
**现象：** `![像素图](pixel.png)` 在任意编辑后保存为 `![1.00](pixel.png)`。  
**根因：** Crepe 的 `image-block` 把 Markdown 的 `alt` 当作缩放比例 `ratio`，把 `title` 当作 caption；序列化时用 `ratio.toFixed(2)` 写回 alt。  
**修复：** 扩展同名 `image-block` schema，新增独立 `alt` 属性；解析时保留 alt，序列化时写回 alt。`ratio` 仍用于当前会话的视觉缩放，但不写回 Markdown。  
**结果：** `![像素图](pixel.png "像素图标题")` 编辑后保持原样。

### 4.4 点击表格单元格偶发 `Applying a mismatched transaction`

**文件：** `src/plugins/tableBlockFixPlugin.ts`、`EditorPool.ts`  
**现象：** 刚编辑完列表后点击表格单元格，控制台抛 `RangeError: Applying a mismatched transaction`。  
**根因：** Crepe `TableNodeView` 在 mousedown 时捕获 `view.state`，在 `requestAnimationFrame`/`setTimeout` 中仍用旧 state 构造并 dispatch 选区事务；中间若有文档变化，事务基线不一致。  
**修复：** 复用官方 `TableNodeView`，只覆盖 `stopEvent`；延迟回调执行时重新读取 `view.state`，按当前坐标重新定位单元格。  
**结果：** 逐块编辑测试不再出现该 pageerror，表格单元格编辑和保存正常。

---

## 5. 已知的规范化差异（不是数据丢失）

保存走 Markdown 序列化后，以下差异是**语义等价但文本形态变化**，测试中已按结构断言而不是逐字节比较：

| 输入 | 保存后 | 说明 |
| --- | --- | --- |
| `- 列表项` | `* 列表项`，松散列表项之间多空行 | remark-stringify 默认 bullet/间距 |
| 两空格硬换行 | 行尾 `\` | Markdown 硬换行写法归一 |
| `[ref link][id]` + 定义 | `[ref link](url "title")` | 引用链接被展开为行内链接 |
| `~single~` | `~~single~~` | GFM 单波浪线删除线归一 |
| `H~2~O` | `H~~2~~O` | 同上；上下标未注册时不会变 `<sub>` |
| `X^2^` | `X^2^` | 上标插件未注册，保持字面量 |
| `---` 分割线 | `***` | 分割线语法归一 |
| 图片缩放比例 | 不写回 Markdown | 纯视觉状态，避免破坏 alt |

另外：

- **上下标**：`superscriptSchema` / `subscriptSchema` 已在 `inlineMarksPlugin.ts` 中定义，但按代码注释“remark 侧没有对应序列化扩展”暂未注册。因此 `H~2~O` 会被 GFM 当删除线，`X^2^` 保持文本。若产品要求上下标，需要补 remark 扩展后一起启用。
- **数学块**：Crepe 用 LaTeX 代码块承载 `$$...$$`，预览按 IntersectionObserver 懒加载；测试需要先滚入视口再断言 `.katex-display`。
- **代码块**：CodeMirror 也按需实例化，未滚入视口时只有 `.milkdown-code-block-placeholder`，没有 `.cm-content`。
- **frontmatter**：节点内部不保存 `---`，分隔符由 remark-frontmatter 在序列化时补；这是预期设计，与 Typora 一致。

---

## 6. 真实博客副本

`tests/fixtures/blog/markdown-guide.md`：

- 来源：`Boranget/Boranget.github.io`
- commit：`d06d9122ac73c1c9d49f1907e4589eb50fb37804`
- 原路径：`source/_posts/markdown规范教程/markdown规范教程.md`
- 实测：16 个 h1、2 个表格、19 个代码块；编辑首标题后保存，`# 参考资料`、`# 表格`、`# 围栏代码块`、`# 待办事项` 等章节和代码块数量均保留。
- 该原文中的引用/列表/任务大多位于代码示例里，因此真实样本主要覆盖“长文 + 代码 + 表格 + 标题”；真正的块级引用/列表/任务由 `all-structures.md` 覆盖。

---

## 7. 剩余风险

1. **没有覆盖所有 Typora 版本的语义**：Typora 逆向笔记见 `docs/research/typora-editor-internals.md`，仅对 0.9.96 有效。
2. **IME / macOS 智能标点**：本轮 E2E 在 Windows 上跑，未覆盖中文输入法组合期、macOS 单词选择等平台差异。
3. **表格拖拽/列宽调整**：只覆盖单元格编辑；表格拖拽手柄与列宽持久化未纳入本轮回归。
4. **图片缩放**：缩放比例不持久化；若产品要求保存缩放，需要另设计 Markdown 扩展（不能继续占用 alt）。
5. **大文档**：超过阈值时 Crepe 不创建实例，只允许源码模式；本轮复杂文档远低于阈值。
6. **粘贴/拖放**：多块粘贴、从浏览器粘贴 HTML、粘贴含 frontmatter 的内容未纳入本轮。

---

## 8. 相关文档

- [Typora 编辑器内核逆向笔记](./typora-editor-internals.md)
- [产品需求文档](../需求分析/产品需求文档.md)
- [架构设计详解](../详细设计/架构设计详解.md)
