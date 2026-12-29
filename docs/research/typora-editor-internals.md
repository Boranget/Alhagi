# Typora 编辑器内核逆向笔记（面向 Alhagi 维护者）

> **仅供互操作性研究。本文不包含 Typora 源码，只描述行为、数据流与算法结构。**
> 目标版本：Typora 0.9.96（`resources/app/package.json` 的 `version` 字段）。
> 本文所有 `frame.beauty.js:N` 均指美化后的只读分析副本；行号会随格式化工具版本漂移，请以符号名为主、行号为辅。

---

## 0. 结论速览

Typora 的编辑器不是「Markdown 文本 + 预览」，也不是「Rich Text 直接编辑」，而是：

1. **一棵自定义文档树**（`Node`/`NodeMap`，字段与 Markdown 块语义一一对应）；
2. **DOM 是可编辑视图，不是真相源**；每次按键通过 `store()` 把 DOM 文本同步回 Node，再按需重渲染；
3. **选区用 Rangy（DOM Range 封装）+ 自定义 bookmark**，而不是文档位置模型；
4. **撤销记录的是「节点 JSON 快照 + 光标快照」的命令栈**，`exeCommand` 靠重放 `replace/insert/remove/...` 更新 DOM；
5. **块级 Enter/Backspace 是逐块手写分支**，没有统一的「事务 + schema」抽象；
6. `meta_block`（YAML frontmatter）被当作普通可编辑块，**在开头按 Backspace 会被降级成 paragraph 并重新解析**，这是它与 Alhagi 设计差异最大的地方。

---

## 1. 逆向对象与可复现方法

### 1.1 文件与哈希

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| 安装目录 `resources/app/app/window/frame.js` | 1,513,871 B | `783f059e123950e667c27d92641bc9b3628924053c7d1d6ac2e0cfb728775eb2` |
| 分析副本 `frame.min.js`（与安装版逐字节相同） | 1,513,871 B | 同上 |
| 美化副本 `frame.beauty.js` | 2,476,477 B / 60,451 行 | `4160dc4ad65338440c210d47942bb517ee4cfe88e1d9dfb4a6b361928ffe5de0` |

- `frame.js` 末尾有 `//# sourceMappingURL=http://typora/app/window/frame.js.map`，但安装包**没有随附 map**，所以本文所有符号名都是压缩后保留的局部名或 SystemJS 注入的模块 id。
- 美化方式：将单行压缩文件交给 Prettier / JS Beautifier 一类工具（`--parser babel`）展开。不同格式化器会产生不同行号与局部变量名，因此复现时请以本文给出的**符号名 + 附近字符串常量**重新定位。

### 1.2 如何从安装目录提取

```bash
# 只读复制，不修改安装目录
cp "C:/Program Files/Typora/resources/app/app/window/frame.js" /path/to/frame.min.js
# 美化（示例；实际行号以所用工具为准）
npx prettier --parser babel frame.min.js > frame.beauty.js
```

### 1.3 关键符号搜索法

压缩代码里语义名大多被保留在**字符串常量**和**对象属性**中，按下面的顺序搜最有效：

1. 先搜字符串与对象键：`meta_block`、`backspaceHandler`、`renderHtmlWithBlockMeta`、`toMark`、`buildUndo`、`includeTrailMeta`、`.md-meta-block`。
2. 再搜方法定义形态：`name: function`、`name = function`、`prototype.name`。
3. 最后用模块入口 `$__System.registerDynamic("<id>", [...deps], ...)` 建立依赖图，靠「具名 import」反推模块 id 的职责（见 §2）。

### 1.4 已知盲区（先声明）

- 模块 id 是打包器分配的短 id，**没有全局 id→文件名表**；本文的映射来自模块 `43`（Editor）与 `49`（bootstrap）里的具名 `$__require("id")`，属于高置信推断，未命名的 id 只能按内容推断。
- 没有 source map，**局部变量语义与原始工程结构无法完全还原**。
- 少量分支依赖运行时选项（`File.option.*`）、平台（`File.isMac/isNode/isSafari`）和输入法状态，静态阅读不能代替真机验证。
- Typora 在 0.9.96 之后可能重写过内核；本文结论**只对应该版本**。

---

## 2. 打包结构与模块组织

### 2.1 SystemJS + 短 id

`frame.beauty.js:1-310` 是 SystemJS 的运行时（`registerDynamic`、`linkRecord`、`execute` 等）。整包是一个**预构建 bundle**，所有模块都以 `$__System.registerDynamic("<id>", ["dep1","dep2"], ...)` 注册，id 形如 `"10"`、`"1a"`、`"4d"`，不是文件名。

模块加载顺序大致是：底层库（jQuery `e`、Backbone `13`、工具 `11`）→ 文档模型 `14` → 解析/序列化/渲染（`19`/`12`/`15`）→ 编辑器子系统 → `43`（Editor）→ `49`（bootstrap）。`43` 的构造器在 `frame.beauty.js:11533-11542` 一次性 `new` 出 Selection、UndoManager、Brush、TableEdit、Fences、MathBlock、HTMLBlock 等所有子系统，说明这些子系统**共享同一个 Editor 实例、强耦合**。

### 2.2 已确认的模块职责

下表由 `frame.beauty.js:11484-11525`（Editor 的具名 import）与各模块头部共同确认：

| id | 职责 | 关键符号 / 证据 |
| --- | --- | --- |
| `e` | jQuery | `window.$ = e("e")`，`frame.beauty.js:12780` |
| `11` | StringUtils / 文本宽度 / 转义 | `WESTERN_WORD_SPLITER`、`wcswidth`、`escape`，`57400` 之前 |
| `13` | Backbone（Model/Collection 基础设施） | `Backbone = $__require("13")`，`11487` |
| `14` | **文档模型** | `Node`/`NodeMap`/`NodeCollection`/`TYPE`，`57460-57958` |
| `19` | **Markdown 解析器**（marked 风格） | `parseInline`、`quickParse`、`parseFrom`、`renderHtmlWithBlockMeta`，`21799-23177` |
| `12` | **Node→Markdown 序列化** | `Node.prototype.toMark`、`NodeMap.prototype.toMark`，`846-1090` |
| `15` | **Node→HTML 渲染** | `Node.prototype.toHTML`，`1091-1184` |
| `1a` | Node 结构操作 | `breakOn`、`splitAt`、`upStream`、`isEmptyBlock`，`1185-1714` |
| `1b` | **UndoManager** | `register`/`exeCommand`/`addSnap`，`57959-58400` |
| `1c` | Rangy（DOM Range 库） | `58401` 起，`createRange` 等 |
| `1d` | 智能引号/标点工具 | `60013` 起 |
| `1f` | CodeMirror | `24193-30282`，Selection 用 `l.Pos` |
| `18` | HTMLBlock | `beforeDeleteFences`，`30566` |
| `24` | Fences（代码块） | `beforeDeleteFences`，`2913` |
| `26` | KeyMaster（键名映射/命令绑定） | `keyNames`，`11507` |
| `27` | MathBlock | `remove`/`beforeDeleteFences`，`3080/3094` |
| `28` | MathInline | `11500` |
| `2a` | **Brush**（增量重渲染队列） | `3481` 起 |
| `2b` | **Stylize**（块样式/类型切换） | `changeBlock`、`insertMetaBlock`，`13014-13708` |
| `2d` | ImageEdit | `3909` 起 |
| `2e` | **UserOp**（用户操作聚合） | 导出 `backspaceHandler`/`pasteHandler`/`insertInlineText`，`14714-14771` |
| `2f` | 图片加载/缓存 | `19971` 起 |
| `30` | **Selection** | `8136-9254` |
| `31` | FileHelper | `11520` |
| `32` | SearchPanel | `4972` 起 |
| `33`/`34` | WordCount / Word | `11516-11517` |
| `37` | SourceView（源码模式） | `5692` 起 |
| `38` | QuickOpen | `11521` |
| `39` | SpellCheck | `11523` |
| `3a` | polyfill | `11484` |
| `3c` | FileInfoPanel | `11510` |
| `3d` | morphdom（DOM diff） | `11525` |
| `3f` | DocMenu / 大纲 / TOC | `9255` 起 |
| `42` | Library（文件树） | `11524` |
| `43` | **Editor 主类** | `11480-12777`，`module.exports = Editor` |
| `44` | TableEdit | `15952` 起 |
| `45` | File（文档 IO / 变更计数） | `18742` 起，`reloadContent` 在 `19298` |
| `46` | Emoji | `11515` |
| `47` | Export | `11518` |
| `48` | ContextMenu | `11522` |
| `49` | bootstrap | `12778` 起 |
| `4a` | 缩进操作 | `moreIndent`/`lessIndent`，`12820` 起 |
| `4b` | 节点/表格工具（推测） | 被 `2b`/`44`/`45` 使用，`19493` |
| `4c` | **成对符号/标点操作** | `hanldePair`/`surroundPair`，`13709-13851` |
| `4d` | **块级删除操作** | `backspaceHandler`/`deleteSelectable`/`deleteLine`/`deleteBlock`，`13852-14169` |
| `4e` | **剪贴板/粘贴主流程** | 导出 `pasteHandler`/`insertParagraph`/`insertDom`，`14170-14713` |
| `4f` | 粘贴后的块整理（推测：合并相邻 fences、清理空块） | `16520-16919` |
| `58` | 文献/引用等编辑器插件 | `23178` 起，推测 |

未列出的 `1e/20/21/22/23/25/36/3b/3e/40/41/50/51/...` 多为 CodeMirror addon、lint、自动补全、第三方库的包装，与核心编辑链路关系较弱。

### 2.3 一个重要的架构事实

`Editor` 构造器（`11533-11542`）把 `MarkParser`、`Node2Mark`、`Node2HTML`、`NodeOperation`、`Selection`、`UndoManager` 等全部挂到同一实例上，且多处直接访问全局 `File.editor` / `window.*`（如 `12093`、`12204`）。**这是典型的「单例大对象 + 子系统互指」结构**，没有依赖注入边界，也没有可替换的文档状态层。

---

## 3. 文档模型

### 3.1 `Node`

`Node` 继承自 Backbone.Model（`57528`），但**自己维护了一套属性表 `this.attributes`**，并覆盖了 `get`/`set`（`57718` 附近）。核心字段：

| 字段 | 语义 |
| --- | --- |
| `id` / `cid` | 节点唯一 id；`cid = id`，由模块级计数器 `c()` 生成 `"n"+n`（`57524`），并登记在 `Node.pool` |
| `type` | `TYPE` 枚举值 |
| `text` | 叶子块的原始 Markdown 文本（不含行首标记、不含 fence 定界符） |
| `parent` | 父节点 |
| `before` / `after` | 双向链表的前/后兄弟 |
| `children` | `NodeCollection`（同时维护数组与 cid→node 的 Map） |
| `in` | 所属 `NodeMap` |
| `attachTo` | 顶层节点的挂载点（通常就是 `NodeMap`）；`isTopBlock = attachTo && !parent` |
| `ahead` / `tail` | 块前/后的空行数量（Markdown 空行属于**块属性**，不是独立节点） |
| `pattern` | 该块的行首标记（如 `"## "`、`"> "`、`"- "`、`"```"`） |
| `depth` / `lang` / `style` / `checked` / `align` / `marginLeft` / `marginRight` 等 | 块级格式属性 |

`Node.property`（`57842`）定义了可进入 JSON 快照的字段：`text,type,ahead,tail,header,href,title,ref,start,width,height` 加上 `h` 列表（`depth/lang/pattern/patternEnd/align/style/displayStyle/checked/alt/attr/prespace/subindent/markindent/marginLeft/marginRight/alignText/userText/userIndent/isFixed/tagBefore/tagAfter`）。

**关键设计**：`text` 是「块内的 Markdown 行内源码」，不是纯文本。例如段落里 `**a**` 仍以 `**a**` 存储；渲染成 HTML 是 `toHTML` 临时做的，DOM 里的改动再通过 `store()` 反推回 `text`。

### 3.2 关系操作的正确性由 `set` 维护

`Node.set`（`57727` 起）对特殊键做了联动：

- `parent`：从旧父的 `children` 移除、加入新父；
- `before`/`after`：同步维护双向链表的反向指针；
- `attachTo`：维护 `NodeMap.blocks`；
- `in`：维护 `allNodes`、`foot_list`（脚注定义）、`link_list`（链接定义）；
- `id`：同时设置 `cid`；
- `type`：**清空一批格式属性**（`h` 列表），避免块类型切换后残留 `lang`/`depth` 等；
- `text`：去掉开头的 U+200B；表格单元格还会调整左右空格对齐（`57807` 附近）。

删除用 `delete()`：把 `attributes` 置为 `undefined`，据此 `isDeleted()` 为真；`remove()` 还会接上前后兄弟（`57693` 附近）。这解释了为什么撤销快照能只存 JSON：节点被删后仍可从 JSON `readFromJson` 重建。

### 3.3 `NodeCollection` 与 `NodeMap`

- `NodeCollection`（`57863`）：`_set` 数组 + `_map`（cid→node）。`add/remove/at/first/toArray/forEach/map/sortedFirst/sortedForEach/indexOf`。`sortedFirst()` 从任意节点沿 `before` 走到头，说明集合的**真实顺序由链表决定，数组只是索引**。
- `NodeMap`（`57919`）：持有 `blocks`（顶层块集合）、`allNodes`（所有节点）、`foot_list`、`link_list`；`getFirst/getLast`；`toMark()` 输出全文（`1077`）；`storeToJson/restoreFromJson` 用于会话恢复（含 `nid` 计数器）。
- `NodeCollectionUtils.toHTML`（`57903`）按链表顺序拼接 `toHTML()`，是「整段重渲染」的入口。

### 3.4 block / inline 判定

- `TYPE` 分成三组（`57466-57526`）：
  - **真实块**（`o`）：`paragraph, heading, blockquote, fences, hr, def_link, def_footnote, table, raw_edit, meta_block, math_block, html_block, list, toc, iframe`（15 个）。
  - **虚拟块**（`a`）：`list_item, table_row, table_cell`（3 个）。`isBlock(type, includeVirtual)` 只有在 `includeVirtual` 为真时才把它们算块；`isVirtualBlock` 专判这三类。
  - **行内**（34 个）：`tab, plain, strong, em, code, underline, escape, autolink, reflink, refimg, link, url, br, tag, comment, atag, imgtag, del, todo, image, footnote, attr, emoji, inline_math, subscript, superscript, linebreak, highlight, html_entity, pants, emptyline, softbreak, html_inline, ruby`。
- `isInline() = !isBlock(true)`。
- `canContainBlock(type, includeVirtual)`：`blockquote/list/list_item`，以及可选的 `table_row/table`。
- `canNotDirectEdit()`：`hr, math_block, list, list_item, toc`（这些块不能直接编辑文本，需走专门控件或 CodeMirror）。
- `isSeperated()`：`canNotDirectEdit()` 或 `code/escape`。
- `ListType`：`ol`、`ul`、`tasklist`（`57955`）。
- `backToParagraphBeforeDelete = [heading, def_footnote, def_link, meta_block, fences]`（`57954`）——这组类型在「光标位于块首按 Backspace」时会被整体降级为段落。

> 注意：`list_item`、`table_row`、`table_cell` 是「虚拟块」；它们有 `mdtype` 但通常不是可独立编辑的文本块，编辑落在其内部 paragraph 上。

---

## 4. Markdown 解析与渲染

### 4.1 两条方向、五个入口

| 入口 | 方向 | 用途 | 位置 |
| --- | --- | --- | --- |
| `Node.parseFrom(md, nodeMap, opts)` | Markdown → Node | 打开文件、粘贴、拆块 | 静态入口 `22314`；原型入口 `22321` |
| `parseFrom` 内部 `ae` 状态机 | 行 → 块 | 逐行识别 heading/list/fence/table/meta… | `22041-22343` |
| `parseInline(md, opts, cursorDiff)` | 行内 Markdown → HTML | 叶子块渲染 | `23076` |
| `quickParse(md, editor, node, ...)` | 行内 Markdown → HTML + 增量命令 | 输入时的增量重渲染（Brush） | `23089` |
| `toHTML()` | Node → HTML | 单块渲染 | `1101-1184` |
| `toMark()` | Node → Markdown | 保存 | `855`；`NodeMap.toMark` `1077` |
| `renderHtmlWithBlockMeta(node, brush)` | Node → HTML（带块级元信息） | 撤销重放/整块替换 | `23166` |

### 4.2 Markdown → Node

`File.reloadContent`（`19298`）是文档加载主路径：
1. `nodeMap.reset()`；
2. `Node.parseFrom(text, nodeMap, {skips:{old_code:false}})`（`19303`）；
3. 返回的 `[html, nodes]` 中，把所有顶层节点 `set("attachTo", nodeMap)`（`19307-19308`）；
4. `writingArea.innerHTML = html`，DOM 直接由解析结果生成（`19309`）。

`Node.parseFrom` 的规则：
- 只对 `paragraph`、`raw_edit`、`html_block`、`list_item` 做「文本→多块」拆分；其他类型原样返回（`22321-22323`）。
- 以换行 split 后交给 `ae`（`22041`）：`ae` 逐行调用 `se`（`22052`），维护 `cur`（当前块）、`_lines`（待定行）、`blocks`。
- 识别顺序（`22172-22311`）：已有 `cur` 的 `shouldClose/onContinue` → 缩进代码 → setext heading → ATX heading → def_link/def_footnote → blockquote → meta_block → hr → ul/ol → math_block → fences → toc → html_block → 普通段落。
- `enableMetaBlock = attachTo && !before`（`22337`），且 `ae` 里再 `&& !parent`（`22048`）——**meta_block 只可能在文档首块被识别**。
- 表格识别靠 `H`（以 `|` 包围）与分隔行（`21850-21853`），`y()` 构建 `table/table_row/table_cell`（`22108-22170`）。

### 4.3 Node → HTML

`Node.prototype.toHTML`（`1101`）是个大 `switch`：
- 普通块：`<p/h/blockquote/li/pre/figure/... cid=... mdtype=... contenteditable=...>`；`f()`（`1111`）负责拼 `cid`、`mdtype`、`contenteditable`、`mdlike`。
- 叶子块的行内内容：`h()`（`1104`）→ 若 `children` 非空则递归 `NodeCollectionUtils.toHTML`，否则 `parseInline(text)`（`1106`）。
- `contenteditable` 判定（`1112-1118`）：fences/hr/def_link/def_footnote/table/math_block 以及 task list_item 为 `false`；其余叶子块为 `true`；容器块可能不输出该属性。
- meta_block：`<pre cid mdtype class='md-meta-block md-end-block'>escape(text)+"\n"</pre>`（`1126-1128`）。**末尾的换行是渲染需要，不是文档内容**。
- fences：`<pre class='md-fences mock-cm ...'>`，内容为转义文本或 `<br/>`（`1147-1154`）。
- math_block：`<div class='md-math-block ...'><div class='md-math-container'><script type="math/tex; mode=display">…</script></div></div>`（`1174-1176`）。
- table：`<figure><table>` 按 `before/after` 生成 `thead/tbody`（`1161-1164`）。
- html_block：隐藏类型与白名单类型走两条分支，分别只显示源码或渲染 HTML（`1179-1180`）。

`renderHtmlWithBlockMeta`（`23166`）与 `toHTML` 的区别：
- 对 paragraph，先用 `Te(...)` 生成带「块级元信息」的行内 HTML，再 `toHTML(html)`；
- 对有 children 的块，递归每个子节点后拼接；
- 叶子块直接 `toHTML()`。
它主要用于 `undo.exeCommand` 的 `replace` 分支（`58106`）和 `changeBlock` 的整块替换（`13319`），**是「从 Node 重建 DOM」的统一入口**。

### 4.4 DOM → Node 同步

`Editor.store(nodeOrCid, forceChildren)`（`11648`）是唯一的「DOM→模型」写回点：

1. `r = elem.rawText(true)`（去掉渲染用的零宽/占位符）；
2. 按类型分流：
   - `hr/toc`：跳过；
   - `meta_block`：`r.replace(/\n$/,"")` 后写 `text`（**去掉 `<pre>` 末尾的展示换行**）；
   - `math_block/fences/html_block`：若存在 CodeMirror，则调各自 `syncToNode`；
   - `def_footnote/def_link`：`Node.reverseAttrFromElem(...)`；
   - `heading/raw_edit/paragraph/table_cell` 且内部没有嵌套 `[cid]`：写 `text`（段落还要保留行首四空格的 U+200B 转义）；
   - `forceChildren` 时，对每个子节点递归 `store`，DOM 中不存在的子节点直接 `remove()`（`11655-11656`）。
3. 更新字数统计；meta_block 变更还会刷新本地图片根路径（`11657`）。

`findElemById(cid)` = `writingArea.querySelector('[cid="..."]')`（`12551`）。
`findNodeByElem($el)` = `nodeMap.allNodes.get($el.attr("cid"))`（`12554`）。
因此 **DOM 与 Node 之间靠 `cid` 双向绑定**；DOM 是中转站，`store` 是回写闸门。

---

## 5. 选区系统

### 5.1 基础

- 底层是 **Rangy**（模块 `1c`），`getRangy()`（`8419`）取当前原生 Range 并附加 `isBackward`。
- 选区状态不是文档位置，而是 **DOM Range + bookmark**：
  - `buildUndo(range)`（`8430`）生成撤销用的光标快照：
    - 源码模式：`{type:"cursor", pos, inSourceMode:true}`；
    - CodeMirror：`{type:"cursor", id, pos, selections}`；
    - 普通 DOM：同一 `[cid]` 内 `{id, start, end}`；跨块 `{startId, endId, start, end}`；
    - 特殊可聚焦块（fences/html/math）`start` 归零。
  - `saveSelection/restoreSelection`（`8295/8298`）用 Rangy 的 `getBookmark/moveToBookmark` 保存/恢复。
- `setRange(range, noExpand)`（`8247`）把 Range 写回浏览器选区，并按需展开 `md-expand`。

### 5.2 `deRange`

`deRange(range, updateSelection, fallback)`（`8995`）解决「DOM 里有很多零宽 span / 占位 `<br>` / 伪元素」导致的 offset 不准：
- 用 `getDetailPos(container, offset, forward)`（`8963`）把任意 DOM 边界规整到「真正可放光标」的位置；
- 起点/终点分别规整后 `setStart/setEnd`；
- `updateSelection` 时同步 `setRange`；
- 失败则返回 clone。

`getDetailPos` 还处理 `md-def-split`、`md-image`、checkbox、空元素等特殊情况，是 Typora 所有删除/插入前的「归一化」步骤。

### 5.3 `includeTrailMeta`

`includeTrailMeta(range)`（`9158`）用于「选区刚好停在行内标记的元字符旁」时，把选区**扩展进相邻的 `.md-meta`**。例如选中 `**粗体**` 的正文但没选到 `**`，Backspace 会把 `**` 一并纳入，避免留下孤立的 `**`。它只在非折叠选区内、且边界处存在未展开的 `.md-meta` 时生效。

### 5.4 跳转与扩展

- `jumpIntoElemBegin/End($el)`（`8202/8230`）：
  - CodeMirror 容器 → `goDocStart/goDocEnd`；
  - `image/hr/math_block` → `selectNode`（整体选中）；
  - `footnotes` → 跳到 `.md-def-name`；
  - 否则 `setStart/setEnd` 到元素首尾；`jumpIntoElemEnd` 会临时 `md-expand` 以便文本被展开。
- `extendCharFromCollapse(range, backward)`（`8484`）：折叠光标按一个「字符」扩展，含代理对（emoji/生僻字）与 def_link/footnote 的特殊偏移修正。
- `extendToLineEdge/extendCharFromCollapse/selectWord/selectLine/selectPhrase`：对应 Home/End、双击、三击等选择行为。
- `selectAllElem($el)`（`8927`）：把选区扩到某个元素（优先 `children()[0]..last`，否则 `selectNode`）。它被 `selectAll` 复用。

### 5.5 `selectAll` 里的 meta_block 特判

`selectAll`（`8943`）的分派顺序：
1. 源码模式 → CodeMirror `selectAll`；
2. 输入框 → 原生 `select()`；
3. 当前块是 CodeMirror → CodeMirror `selectAll`；
4. 当前块在 `table` 内 → `selectAllElem(最近的 table_cell)`；
5. **当前块在 `.md-meta-block` 内 → `selectAllElem([mdtype='meta_block'])`**（`8953`）；
6. 否则整篇选中（临时把 fences/footnotes/hr/rawblock 设为可编辑以纳入选区）。

因此用户在 frontmatter 里第一次 Ctrl+A 只会选中整个 frontmatter，而不是全篇——这是 Typora 有意为之的保护。

---

## 6. 输入与键盘

### 6.1 事件入口

`Editor._bindKeyEvents`（`11970`）绑定在 `#write` 上：

- **keydown**（`12019`）：
  - 忽略 IME 的 229；
  - 方向键：优先交给自动补全、表格、上下文菜单；否则 `moveLeftOrRight/moveUpOrDown`；
  - `Esc`：关闭表格/自动补全；
  - `Tab`：`moreIndent/lessIndent`；表格内 `moveToNextCell`；def_link/footnote 内跳到下一个可编辑 span；否则插入 `\t`（`12052-12060`）；
  - `Backspace/Delete`：`UserOp.backspaceHandler`（见 §6.5）；
  - `Enter`：自动补全优先；然后是 `pressReturn`（见 §6.4）。
- **keypress**（`12082`）：记录成对符号的预输入状态（`punctuationPressed`），并在非输入控件中把焦点同步到当前块。
- **beforeinput**（`12110`）：处理 `insertFromPaste/insertFromDrop/insertText/insertReplacementText/deleteContent*`；`insertText` 会 `prepNode` 并 `undo.addSnap`。
- **input**（`12156`）：最常见的写回路径。按 `inputType` 映射 `SnapFlag`（insert→ADD、delete→DELETE、其余 REPLACE），并调用 `prepNode` / 成对符号补全。
- **compositionstart/end**（`12110`）：IME 组合期间不写模型，结束后 `prepNode` + `brush.brushQueue` + `addSnap(ADD)`。

### 6.2 普通输入如何写回 Node

1. 浏览器先把字符插入 DOM；
2. `input` 事件 → `selection.prepNode(data, event)`（`8335`）；
   - 有选区 → 先 `surroundPair` 或 `backspaceHandler("delSelection")`；
   - 有 children 的容器块 → 写入相邻子块或表格单元格（`8373-8398`）；
   - 成对符号 / 标点 / HTML 自动闭合 → 各自 handler；
   - **普通叶子块才走 `UserOp.insertInlineText`**（`8399`、`14190`）；
3. `insertInlineText`：
   - 取当前节点 `t`、其 DOM `h`、选区 offset `r`；
   - 用 `h.rawText()` 重建完整文本（`md-def-*` 有专门分支）；
   - **meta_block 特殊**：`text` 去掉末尾 `\n`；空 meta 中输入换行会变成 `"\n\n"`；末尾换行会回退 offset（`14201-14202`）；
   - `t.set("text", p.replace(/\u200B/g,""))`；
   - `h.html(renderHtmlWithBlockMeta(t, brush).html())` 重渲染该块；
   - 记录 undo（`buildReplaceUndo` + cursor）并按需 `addToQueue` 交给 Brush。

> 关键点：**每次按键都可能触发一次「重建当前块的 DOM」**，而不是让浏览器维护富文本结构。这就是 Typora 能做到「源码与渲染几乎同构」的原因，也是它性能与兼容性问题的根源。

### 6.3 成对符号 / 自动补全

模块 `4c`（`13709`）维护配对表 `( ) [ ] { } " ' ~ ^ = * ` $ _`，并实现：

- `hanldePair(char, ...)`（`13732`）：
  - 输入闭符号时，若当前位置已是同一个闭符号 → 只移动光标（`x()`），不重复插入；
  - 智能引号：根据上下文把 `'`/`"` 替换成用户配置的弯引号，或跳过已存在的闭引号；
  - 输入开符号时，若前后字符适合，插入 `open+close` 并把光标放中间（`C()`）；
  - 支持 `~ ^ = * ` $ _` 的「自动成对扩展」（`autoPairExtendSymbol`）。
- `surroundPair`（`13819`）：有选区时，用符号包裹选区。
- `tryRemovePairStart`（`13836`）：Backspace 删除成对符号左半时，把右半也一并纳入删除（避免删一半）。
- `PunctuationOp`（模块 `1d` 的智能引号 + `4c` 的组合）在 `input`/`beforeinput` 中调用。

### 6.4 Enter：`pressReturn`

`pressReturn`（`12682`）的分支顺序：

1. 隐藏自动补全、`undo.endSnap`、刷新当前块；
2. 当前是 fences/footnote → 直接返回（交给 CodeMirror 或原生）；
3. `delSelection` 删除当前选区（`12686`）；
4. **meta_block**：只有当光标在末尾、且文本以 2 个以上换行结尾时，插入一个 `"\n"`（`12693-12700`）；
5. 空的 `def_link/def_footnote` → `backToParagraph`（`12701-12704`）；
6. 表格：`Shift+Enter` 插 `<br>`；`Cmd/Ctrl+Enter` 加行；否则移到下方单元格（`12705-12710`）；
7. 其他：`store()` 后用 `Node.prototype.breakOn`（`1225`）拆分：
   - **paragraph**：
     - 若文本恰为 `---` 且是文档第一块 → **创建 meta_block**，原文清空（`1262-1266`）；
     - 否则按光标 `splitAt`，必要时 `parseFrom` 把后半段重新识别成新块（`1268-1352`）。
   - **heading**：`breakOn` 走通用 split；`#` 数量/`pattern` 保留。
   - **blockquote/list/list_item**：`breakOn` 直接 `return null`（`1227`）——它们没有自己的 Enter 逻辑；真正生效的是内部 `paragraph` 的 split。`splitAt` 检测到父级 `list_item` 时会克隆列表项（`1467-1476`），从而「回车产生下一个列表项」。空列表项退出列表则依赖 `upStream`/`normalizeNode`（`1196`、`1586`）。
   - **table/row/cell**：`breakOn` 返回 `null`，由 `pressReturn` 的表格分支处理。
   - **fences/math/html**：`pressReturn` 已在第 2 步返回；编辑在 CodeMirror 内完成。
8. 重渲染受影响块、注册 undo、恢复光标（`12711-12751`）。

### 6.5 `backspaceHandler` 完整分支

入口 `y(editor, event, keyName, noRegister, fullSelect)`（`13903`），`keyName` 可能是 `"Backspace"`、`"Delete"`、`"delSelection"` 或 `true`。

**准备阶段**

1. `range = includeTrailMeta(getRangy())`（`13904`）；
2. `normalized = deRange(range.cloneRange())`（`13905`）；
3. 记录 `F = document.activeElement`。

**顶层分流**

1. 焦点在 CodeMirror → `execCommand("delCharBefore")`，结束（`14040-14041`）。
2. 焦点是 `hr/toc` → `deleteSelectable`（`v`），结束（`14043-14045`）。
3. 焦点是 `math_block` → `mathBlock.remove(cid)`，结束（`14047`）。
4. 规范化方向：`keyName && keyName !== "Backspace"` 时，`true → "Delete"`，否则 `false`（`14048`）。

**选区存在时**

- 表格行 + `Shift+Cmd/Ctrl` → `deleteRow`（`14049`）。
- **折叠选区**：
  - `Delete` 方向且光标在空 paragraph/heading 开头 → 删除该空块并跳到后一块（`14052-14057`）。
  - `P(range)` 为真（`14030`：光标在某个无 children 的块首）→ `H()`。
  - 否则 `extendCharFromCollapse` 扩一个字符（或 `window.getSelection().modify`），若扩到零宽/删除字符 → `H()`（`14059-14061`）。
  - `tryRemovePairStart` 修正成对符号（`14062`）。
  - `delSelection` 且折叠 → 返回空命令。
- **非折叠选区**：先处理 Mac 单词边界、`md-pants`，`deRange` 后取 `b = getMarkElem(commonAncestor)`、`w = 对应 Node`。
  - 若 `b` 是叶子块（无 children）：
    - 代码在 `14078` 处写着 `if (b.get("type") !== fences) return ...`，但 `b` 是 jQuery 对象，`.get("type")` 取不到节点类型，实际几乎总会进入通用叶子块处理（静态阅读发现，推测为遗留 bug）；
    - 通用处理：重建 `buildReplaceUndo`，`extractContents`，`store`，更新 undo；`def_link/def_footnote` 额外修正 `contenteditable`；meta 块会先保存选区再重渲染（`14078-14103`）。
  - 否则跨块删除：
    - 表格 → `O()`
    - 起点块 → `M()`（删到块尾）
    - 终点块 → `A()`（删到块首）
    - 中间兄弟块 → `remove`
    - 最后用 `L()` 合并首尾块（`14105-14135`）
- `P` 命中后进入 `H()`。

**`H()`**（`14034`）：删除 tooltip、展开前一块、调用 `B(e, w)`；若 `B` 返回哨兵 `h`（表示「已由 `changeBlock` 自行注册撤销」），则不再重复注册；否则注册命令、刷新、恢复光标。

**`B(e, t)`**（`14001`）按顺序尝试：

| 顺序 | 函数 | 作用 |
| --- | --- | --- |
| 1 | `R` | 表格单元格：空表删除整表，否则跳到前一个单元格（`13979`） |
| 2 | `N` | 删除紧邻的前置 `hr` 或空块（`13969`） |
| 3 | `p` | task list 下嵌套段落 → 取消 task 样式（`13865`） |
| 4 | `m` | blockquote/list 首块 → `upStream` 出栈/反缩进（`13873`） |
| 5 | `I` | 嵌套列表首项 → 并入前一同级项（`13988`） |
| 6 | `D` | 类型属于 `backToParagraphBeforeDelete` → `changeBlock(paragraph)` 并返回哨兵 `h`（`13997`） |
| 7 | `L` | 通用合并：把当前块并入前一块（`13936`） |
| 8 | 末尾 | 空 paragraph 且有后块 → 删除自身并跳转（`14004-14008`） |

### 6.6 `deleteSelectable` / `deleteLine` / `deleteBlock`

- `deleteSelectable(e, $el)`（`13895`）：用于 `hr`/`toc` 等整体可选中块。若有对应 Node，则清空并 `backToParagraph`；否则直接移除 DOM 并清理。
- `deleteLine`（`14145`）：优先 CodeMirror `deleteLine`；否则按 `deleteLineProcessor` 的分派（`hr`、`table_row`、`.md-toc`）；再否则选中当前句并 `backspaceHandler(..., "delSelection")`。
- `deleteBlock`（`14160`）：删除当前 `focusCid` 所在的「块」。若块有前后兄弟则整块 `addUndoForRemove`；若是唯一块则清空为 paragraph。用于菜单「删除块」。
- `backToParagraph`（`13890`）：把任意块强制转成空 paragraph，清 children、清 text、`normalizeNode`，是很多删除路径的兜底。

---

## 7. 撤销 / 重做

### 7.1 命令栈模型

`UndoManager`（`57966`）继承 Backbone.Model，核心是 `commandStack` + `index`（`stackSize=100`）。每个命令形如：

```js
{ undo: [op...], redo: [op...], cursorOnly?, source?, date?, discardable?, incomplete? }
```

`op.type` 是字符串：`initSrc/reload/replace/insert/remove/text/attr/wrap/unwrap/cursor/fences/fences-pos/sync/scroll`。`exeCommand`（`58080`）就是一个大 `switch`，按 op 直接改 Node 与 DOM。

### 7.2 注册与游标

- `register(command, noDirty, source, atHead)`（`58014`）：
  - 若当前不在 undo 重放上下文；
  - 截断 `index` 之后的分支；
  - 裁剪到 `stackSize`；
  - **纯光标命令（undo/redo 都只有 cursor/fences-pos）在非末位时被忽略**，避免光标移动污染历史；
  - push 后 `index = length-1`；非 `cursorOnly` 触发 `File.updateChangeCount`；
  - `source !== "undo"/"input"` 时调用 `editor.syncChange(redo)`，把变更同步到源码侧。
- `undo/redo`（`58044/58059`）：
  - 先 `endSnap(true)`；
  - 若焦点在 INPUT/IFRAME → 交给系统撤销；
  - `brush.pause()` → `callCommand(command, true/false)` 反向/正向执行 → `index` 移动；
  - `exeCommand` 返回 `undefined` 表示命令被吞（如源码模式），继续递归；
  - 刷新、恢复光标、重新渲染。

### 7.3 `makeEmptyCommand` / `buildReplaceUndo` / `addUndoFor*`

- `makeEmptyCommand(cursor)`（`58352`）：`{undo:[cursor?], redo:[]}`，所有块操作都从它开始拼装。
- `buildReplaceUndo(node, id?, allowEmpty?)`（`58269`）：`{type:"replace", id, json: node.storeToJson()}`。
- `addUndoForInsert(cmd, node, before?, after?)`（`58276`）：redo 插、undo 删。
- `addUndoForRemove(cmd, node, ...)`（`58342`）：undo 插、redo 删。
- `addUndoForInsertArray/RemoveArray`（`58314/58328`）：批量版本。
- `addUndoForWrap/Unwrap`（`58286/58296`）：包裹/解包。
- `append(a, b)`（`58360`）：合并 undo/redo 数组。
- `isEmptyCommand`（`58358`）：无 undo/redo 即空。

### 7.4 snap / snapshot

`addSnap(cid, flag)`（`58249`）用于「连续输入合并」：

- `SnapFlag = {NONE:0, ADD:1, REPLACE:2, DELETE:-1}`（`58395`）；
- 若上一条命令的 `source === cid+"#"+flag` 且间隔 < 3s，则把上一条的 redo 替换成新的 `buildSnap`，**合并连续输入**；
- 否则新建命令：undo 放光标 + `buildReplaceUndo`，redo 放 `buildSnap`。
- `buildSnap(cid, flag, content?)`（`58224`）生成 `{id,type,content,selection,snapDate}`，其中 `content` 是 `node.storeToJson()`，`selection` 是 `buildUndo()`。
- `endSnap(true)`（`58246`）会结束当前 snap 并注册；`prepCursorSnap`（`58240`）用于「先埋一个光标命令」。
- 注意 `buildSnap` 里有一处 `r.set("text", content)`，`content` 在该调用路径下是未定义变量（`58227`）。正常 `addSnap` 不传第三个参数，所以该分支不会被触发；这更像源码遗留/压缩痕迹，逆向时不要据此推断功能。

### 7.5 Brush 与 undo 的交互

Brush（模块 `2a`）是「延迟重渲染队列」：
- 输入后 `brush.addToQueue(cid)`；
- `brush.pause()` / `resume()` 在 undo/redo、复杂操作前后成对出现；
- undo/redo 执行前 `brush.pause()`，执行后若 `exeCommand` 返回「有结构变化」则 `brush.clearAndPause()` + `quickRefresh()`，否则 `resume(true)`；
- `undo.addSnap` 与 `brush` 共享同一套 `SnapFlag`，保证了「连续输入只占一条历史」。

---

## 8. 各类块的编辑语义矩阵

> 说明：「首」= 光标在块内容开头且折叠；「尾」= 光标在块尾。表格中的「→」表示结果。未特别说明时，块内有选区删除走通用 `extractContents + store`。

| 块类型 | Backspace（首） | Delete（尾/首空块） | Enter | Tab / Shift+Tab | 粘贴 / 选区 |
| --- | --- | --- | --- | --- | --- |
| paragraph | 先尝试删前置 hr/空块（`N`），否则并入前块（`L`）；文档首块且空则保持 | 空段落删除自身并跳后块（`14004-14008`） | `breakOn` 拆分；光标在末尾且文本恰为 `---`、又是文档首块 → 生成 meta_block（`1262`） | 列表内缩进/反缩进；否则插入 `\t` | 多行文本走 `O/P` 重新解析为块（`14484-14553`） |
| heading | 属 `backToParagraphBeforeDelete` → 转 paragraph（`D`） | 同左（块首语义） | 通用拆分，保留 `depth/pattern` | `Shift+Tab` 可降为 paragraph/上层（`13004`） | 行内渲染；选区删除走通用路径 |
| blockquote | 首块 → `upStream` 退出引用（`m`，`13874`） | 同左 | 内部 paragraph 拆分；空引用由 `normalizeNode` 补 paragraph（`1196`） | 缩进/反缩进 | 嵌套结构按 `canContainBlock` 合并 |
| list / list_item | 首个 list_item 首段 → `upStream`，整个列表可能被拆成段落（`m`，`13879-13887`）；嵌套首项 → 并入前项（`I`） | 空项删除/合并 | 内部 paragraph 拆分，`splitAt` 克隆 list_item（`1467-1476`）；空项退出由 `upStream` | `moreIndent/lessIndent` 改变层级（`12963/12986`） | 粘贴的 list_item 会被分组（`14566-14578`） |
| task list_item | 父级是 task 且为嵌套首段 → 取消 `style/checked`（`p`，`13865-13871`） | 同左 | 同 list；`[ ]/[x]` 由序列化维护（`942`） | 同 list | 选区删除后 checkbox 由重渲染恢复 |
| fences | 焦点在 CodeMirror → 删字符（`14040`）；焦点在块首 → 属 `backToParagraphBeforeDelete`，经 `D` 转 paragraph；整体选区删除走叶子块路径 | 同左 | 在 CodeMirror 内换行；末尾可能 `insertParagraph`（`2711`） | CodeMirror 缩进 | `beforeDeleteFences` 先 `syncToNode`、清 CM 历史（`2913`） |
| math_block | 焦点是 math → `mathBlock.remove`，转空 paragraph（`14047`、`3080`） | 同上 | 在 CodeMirror/数学面板内编辑 | 数学面板内 | 删除前 `beforeDeleteFences`（`3094`） |
| table / cell | 单元格首 → 空表删除整表，否则跳前一格（`R`，`13979-13985`） | 行内 `Shift+Cmd/Ctrl+Backspace/Delete` → 删行（`14049`） | 表格分支：`Shift+Enter` 插 `<br>`、`Cmd/Ctrl+Enter` 加行、否则下移单元格（`12705-12710`） | `moveToNextCell`（`12056`） | 粘贴 HTML/管道文本按单元格拆分（`14487-14510`） |
| hr | 焦点是 hr → `deleteSelectable` 整体删除（`14043`） | 同左 | 不能编辑；插入由菜单/`insertBlock` | — | 可整体选中；`selectAll` 临时可编辑 |
| toc | 焦点是 toc → `deleteSelectable`（`14043`） | 同左 | 由 Node 重新生成（`1178`） | — | 同 hr |
| image | 行内节点，随所在 paragraph 的字符/选区删除；无可编辑首尾 | 同左 | 在 paragraph 内正常换行 | — | 图片粘贴由 ImageEdit；删除走通用 range |
| html_block | 焦点在 CodeMirror 面板 → 编辑；整体删除走叶子块路径（`14078-14103`） | 同左 | 面板内编辑；`fences-pos` 恢复光标（`58171`） | 面板内 | `beforeDeleteFences` 先同步（`30566`） |
| meta_block | **首字符 → `D` → `changeBlock(paragraph)`（见 §9）**；中段 → 普通字符删除 | 末尾/首空块 → 通用逻辑 | 末尾且已有 2+ 换行 → 追加换行（`12693`）；否则 `breakOn` 可能拆出 paragraph | 无专门处理，落到 `insertInlineText`/缩进 | 全选只选 meta 块（`8953`）；粘贴的 meta 块只在文档首块保留（`14450`） |
| def_link / def_footnote | 空定义 → `backToParagraph`（`12701`）；否则字符删除 | 同左 | 空定义 → `backToParagraph`；否则 `splitAt` 按 `ref/href/title` 拆分（`1428-1446`） | 内部 span 间 Tab 跳转（`12057-12059`） | `reverseAttrFromElem` 回写（`11655`） |
| raw_edit | 解析期临时类型，渲染为 `<p class='rawedit'>`（`1131`） | — | — | — | 仅用于 `simpleParse` 过渡 |
| iframe | 有类型定义（`57481`），`toHTML` 无专门分支（走 default），推测由插件/导出路径使用 | — | — | — | — |

### 8.1 块级删除的通用合并算法 `L`

`L(editor, startNode, endNode, prevBlock, currBlock, cmd)`（`13936`）：
- 若两端是同一块或当前块空 → 把当前块清成 paragraph；
- 否则把 `endNode` 的文本并到 `startNode`（`def_link` 还要合并 `href/title`），删除中间块；
- 若 `endNode` 的父是 list_item 且紧邻 `currBlock`，把剩余 children 交给 `list_item`；
- 用 `exeCommand({type:"cursor",...})` 把光标放到合并点。

`M/A`（`13917/13923`）分别处理「从选区起点删到块尾」「从块首删到选区终点」，遇到表格则转 `O()`（跨单元格删除）。`_(node, ancestor, direction)`（`13910`）负责沿 `after/before` 删除中间兄弟并同步移除 DOM。

---

## 9. `meta_block` 深挖

### 9.1 数据形态

- **`text` 不含 `---`**：解析时只取两条 `---` 之间的行（`22244-22248`）；DOM `<pre>` 里也只有这些行（`1126-1128`）；序列化时才补上首尾 `---`（`907`）。
- 但 `text` **可以包含 `---`**（YAML 内容里的分隔线）。序列化时会把行首 `---` 替换成 `"\u200B---"`（`907`，已用脚本确认替换串首字符是 U+200B），避免被下一次解析误判为结束围栏。
- 该 U+200B 通常会留在 Node 的 `text` 里（解析器不主动剥离；`Node.set("text")` 只去掉**整段文本最开头**的一个 ZWSP）。肉眼不可见，但会影响字符串比较/搜索，属于需要在 Alhagi 侧避免的兼容性坑。

### 9.2 渲染与序列化

- 渲染：`<pre cid mdtype='meta_block' contenteditable='true' class='md-meta-block md-end-block'>` + 转义文本 + `"\n"`（`1126-1128`）。
- 序列化：`"---"` + 逐行（行首 `---` 加 ZWSP）+ `"---"`，然后走统一的 `tail` 空行处理（`907`）。
- 回写：`store()` 对 meta_block 特判，`rawText(true).replace(/\n$/,"")`，去掉 `<pre>` 末尾的展示换行（`11655-11657`）。
- 插入文本：`insertInlineText` 对 meta_block 去掉末尾 `\n`，空块里输入换行会变成 `"\n\n"`，末尾换行会回退 offset（`14201-14202`）。

### 9.3 插入位置约束（三重）

1. **解析期**：只有 `enableMetaBlock`（`attachTo && !before`）且 `ln==0` 才识别（`22337`、`22236`、`22048`）。文档前有任何块，`---` 就不会成为 frontmatter。
2. **命令期**：`Stylize.insertMetaBlock`（`13379`）只在「首块不是 meta_block」时插入；新节点 `attachTo=nodeMap`、`after=首块`（`13386-13396`）。已存在则 no-op。
3. **粘贴期**：粘贴多个块时，`d.map` 会把所有 `meta_block` 从粘贴内容中剔除，除非粘贴点就是文档首个位置且是第一个块（`14447-14453`）。

此外，在第一块输入 `---` 后回车，`breakOn` 会直接调用 `insertMetaBlock(!0)` 并把原段落清空（`1262-1266`）；这是「手打 frontmatter」的入口。

### 9.4 Backspace 的完整链路 `P(S) → H() → B() → D`

以「光标在 meta_block 第一个字符前按 Backspace」为例：

1. `y()` 准备：`includeTrailMeta` + `deRange`（`13904-13905`）；焦点不是 CM/hr/toc/math（`14040-14047`）。
2. `P(S)`（`14030`）：`deRange` 后取 `b = getMarkElem(commonAncestor)`，`w = nodeMap.allNodes.get(b.attr("cid"))`，`C = bookmark`；返回 `b.length && w && !w.get("children").length && C.start==0 && !direction` → **true**。
3. `H()`（`14034`）：删 tooltip、给前一块加 `md-expand`、调用 `B(e, w)`。
4. `B(e, w)`（`14001`）：按序尝试 `R/N/p/m/I/D`。
   - `D(e, t)`（`13997`）：`isType(t, backToParagraphBeforeDelete)` 为真（`57954` 含 `meta_block`），调用 `editor.stylize.changeBlock(paragraph, t)`，并返回哨兵 `h`。
5. `changeBlock(paragraph, t)`（`13308`）：
   - `p = getMenuBlockType(t)` = `meta_block`（`13699`）；
   - 进入 `else` 分支（`13341`）：
     - `t.set("type", paragraph)`；
     - 因为「旧类型 `p` 是 meta_block、新类型 `t` 是 paragraph」，命中 `13343` 的条件：
       ```js
       // 行为伪代码，非源码
       if (oldType is meta_block or fences && newType is paragraph) {
         newType = raw_edit
         parsed = editor.simpleParse(node)
         if (!parsed) newType = paragraph
       }
       ```
     - `simpleParse`（`12534`）只对 `raw_edit/paragraph` 生效，且仅当文本匹配块起始特征（`^[<–—`~>#|\-+*1-9=\[]` 或 `\n\s*\S`）才真正重新解析；它调用 `e.parseFrom({skips:{enableStartMatch:true, enableRemap:true}})`，返回 `[command, html, cid, nodes]`；
     - 若解析出多个块：`findElemById(v[2]).replaceWith(v[1])` 用新 HTML 替换原 meta `<pre>`，并把命令 append 到当前 undo；
     - 若没解析出（`v` 为 `undefined`）：`normalizeNode(t)`、`redo.push(buildReplaceUndo(t))`、`replaceWith(t.toHTML())` —— 即 **frontmatter 变成普通 paragraph**。
6. `D` 返回哨兵 `h`；`H()` 判断 `x === h` 后**不再注册命令**（changeBlock 已经 `undo.register`），也不会 refocus。

### 9.5 误操作后的可观察结果

- 在 frontmatter 开头按一次 Backspace：**两条 `---` 消失，YAML 文本变成正文块**。如果 YAML 行恰好以 `-`、`#`、`>`、`|`、数字加点等开头，`simpleParse` 还可能把它拆成 list/heading/blockquote/table 等，产生「元数据被误当成正文结构」的连锁结果。
- 若 YAML 只有 `key: value` 形式（不以块起始符开头），结果是一条普通 paragraph，最温和。
- 一旦变成 paragraph，保存后的 Markdown **不再有 frontmatter**；重新打开时也不会恢复。
- 若用户在 meta_block 内全选（第一次 Ctrl+A 只选 meta 块，`8953`）再按 Backspace：`meta_block` 不在 `CONST.Selectable`（`13656`，只有 `hr/math_block/toc/html_block/fences`），所以不会走「整体可选中块」分支，而是走叶子块的 range 提取路径（`14078-14103`）；结果是**空的 meta_block 仍然存在**（`<pre>` 被清空并重渲染）。再按一次 Backspace 才会因 `P` → `D` 走上面的降级链路。这是「两段式删除」的副作用。
- 若用 Delete 在 meta_block 末尾、且末尾有空行，`pressReturn` 的换行特判（`12693`）只影响 Enter，不影响 Backspace。

---

## 10. 与 ProseMirror 的架构对比

### 10.1 核心差异

| 维度 | Typora（本版本） | ProseMirror（Alhagi 当前） |
| --- | --- | --- |
| 真相源 | 自定义 `Node` 树；DOM 是视图 | 不可变 `EditorState.doc`；DOM 由 view 派生 |
| 变更单位 | 直接改 Node + 局部 DOM 重渲染 | `Transaction`（step 序列） |
| 选区 | Rangy DOM Range + 自定义 bookmark（DOM 偏移） | 文档位置 `Selection`（`ResolvedPos`） |
| 块解析 | 手写逐行状态机 `ae` | schema + parser（remark/mdast） |
| 输入 | 浏览器先改 DOM，再 `store()` 反推文本 | `handleTextInput`/inputRule 直接产生 step |
| 撤销 | 命令栈存「节点 JSON + 光标」 | `prosemirror-history` 存 step 逆序列 |
| 命令 | 直接调子系统方法 + 手工拼 undo | `Command` 纯函数，可组合、可测试 |
| 可测试性 | 强依赖 DOM/单例，几乎不可单测 | 命令/插件可在无 DOM 环境单测 |
| 粘贴 | HTML→Node 解析 + 手工 merge | PM 的 slice 解析 + `replaceSelection` |
| 前端渲染 | 每键可能重建当前块 HTML | view 只 patch 变化区域 |

### 10.2 值得借鉴

1. **「块内文本源码化」**：Typora 的 Node `text` 保留 Markdown 行内源码，渲染是临时函数，因此源码模式与所见即所得天然一致。Alhagi 的 frontmatter 用 `code:true + text*` 已经是同思路，可继续扩展到「公式/链接定义」等。
2. **块级空行归属**：`ahead/tail` 把空行存成块属性（`921`、`940`），而不是空段落节点。这避免了「空段落 vs 空行」的歧义，值得在序列化层借鉴。
3. **连续输入合并**：`addSnap` 的「同源 + 3 秒窗口」合并策略（`58249-58266`）是用户可感知的撤销粒度，可作为 PM history 的 `newGroupDelay` 调参参考。
4. **成对符号的上下文判定**：`hanldePair`（`13732`）对闭符号、智能引号、代码/数学上下文的判断很细，可作为 Alhagi 输入规则的测试用例来源。
5. **frontmatter 的「首块唯一」不变量**：Typora 用解析、命令、粘贴三处约束（§9.3）保证 meta 只在文档首块；Alhagi 也应在 schema/parser/粘贴三条路径同时保证。

### 10.3 不应照搬

1. **DOM 作为中间状态 + 每键重渲染**：性能、IME、跨浏览器选区问题都源于此；PM 的 state→view 单向流更可控。
2. **手写 `backspaceHandler` 巨型分支**：`P/H/B/D` 的隐式哨兵（`h`）和共享可变变量（`b/w/x/S`）极难维护；PM 用可组合命令 + `chainCommands` 更清晰。
3. **「frontmatter 首字符 Backspace 直接降级为段落再解析」**：静默丢元数据，且可能把 YAML 变成 list/heading。Alhagi 当前「先选中整块、再删除」的显式语义（`deleteCommands.ts`）更安全，不应改成 Typora 的行为。
4. **撤销快照存整块 JSON**：命令栈可读性好，但跨块操作会重复存大量 JSON，且 `exeCommand` 的字符串 op 无法静态校验；PM 的 step 逆序更省内存、更可验证。
5. **单例大对象 + 全局 `File.editor`**：子系统互指导致无法替换/测试；Alhagi 的端口/适配器边界应保持。

---

## 11. Alhagi 现状 vs Typora

| 方面 | Alhagi 现状 | Typora 0.9.96 | 迁移/对齐建议 |
| --- | --- | --- | --- |
| 编辑器内核 | Milkdown/Crepe（ProseMirror） | 自定义 Node + DOM | 保持 PM，不引入 Typora 的 DOM-as-state |
| Markdown 解析 | remark/unified + remark-frontmatter | 手写 `ae` 状态机 | 用 fixture 覆盖两者差异，不重写解析器 |
| 源码模式 | CodeMirror 6 | 内置 CodeMirror（旧版） | 保持独立，注意两侧历史隔离 |
| frontmatter 模型 | `frontmatter` 节点，`code:true`、`isolating`（`src/plugins/frontmatter/schema.ts`） | `meta_block` 普通可编辑块 | 保持隔离节点；补位置不变量 |
| frontmatter 删除 | 首字符 Backspace/末尾 Delete 先 `NodeSelection`，第二次删除（`deleteCommands.ts`） | 首字符 Backspace 直接降级为 paragraph 并 `simpleParse` | **不照搬**；可增加显式「删除 frontmatter」命令 |
| frontmatter 输入 | 首段输入 `---` → inputRule 创建空节点（`inputRule.ts`） | 首块 `---` + Enter → `insertMetaBlock`（`1262`） | 两者语义接近；注意 IME/输入法 229 |
| frontmatter 选区 | 自定义 `handleKeyDown` 同步 DOM→state（`selectionPlugin.ts`） | Rangy bookmark + `deRange` | Alhagi 已解决「点击后立刻按键」问题 |
| 撤销 | PM history（两侧各自） | 自定义命令栈 + 块 JSON 快照 | 关注跨视图同步事务污染历史（`documentSync.ts` 注释已指出） |
| 命令/快捷键 | 统一 `src/commands/` 注册/分派 | KeyMaster + 各子系统直接绑 | 保持统一命令层 |
| 块 Enter/Backspace | PM keymap + 自定义 frontmatter 命令 | 手写 `breakOn`/`backspaceHandler` | 用命令组合覆盖边界，不复制巨型分支 |
| 测试 | Vitest/Playwright | 基本没有 | Alhagi 的优势，应继续补回归用例 |

---

## 12. 可执行建议（≤5 条）

1. **把「frontmatter 只能位于文档首块」写成显式不变量并在三条路径校验**：schema/parser、粘贴（PM slice 过滤）、以及 `documentSync` 应用远端内容时。参考 Typora 的三重约束（解析 `22337`、命令 `13386`、粘贴 `14450`），但用 PM 的 `NodeSpec` + 插件实现，而不是解析期隐式判断。
2. **为 frontmatter 补一组「危险操作」回归测试**：空 frontmatter、YAML 内含 `---`、YAML 以 `-`/`#` 开头、CRLF、IME 组合中 Enter、全选后 Backspace、首字符 Backspace、末尾 Delete、粘贴多块含 frontmatter。期望行为应固定为「不静默丢失元数据」。
3. **不要把 Typora 的「降级为 paragraph + simpleParse」移植到 Alhagi**。若产品需要「退出 frontmatter」，实现为显式命令（例如 Backspace 首字符 → 选中整块；再次 Backspace → 删除并插入空段落），并在 UI 上给出可撤销提示。
4. **为跨视图同步事务加历史隔离标记**：`documentSync.ts` 已指出「直写 store 会进两侧原生历史」。建议对「由另一侧同步而来」的事务使用 PM 的 `setMeta('addToHistory', false)` / CM 的 `ExternalChange` 注解，避免 Ctrl+Z 在 split 模式下产生「撤销了同步」的困惑。
5. **建立 Markdown 兼容性 fixture 集**：用 Typora 的 `toMark` 行为（`846-1090`）作为「可读性基线」，对比 Alhagi 的 remark-stringify 输出，至少覆盖 frontmatter、setext/ATX heading、tight/loose list、table 对齐、math/fence 语言、引用定义、脚注、HTML block。差异处标注「有意不同」，避免后续维护者误以为是 bug。

---

## 13. 盲区与后续核实清单

- **模块 id 全表**：除 §2.2 已确认项外，`1e/20/21/22/23/25/36/3b/3e/40/41/50/51/52/54...` 未逐一确认；需要的话可按 `$__System.registerDynamic` 的依赖关系继续展开。
- **Enter 在 blockquote/list 空块中的精确退出路径**：静态阅读显示 `breakOn` 对 list/blockquote 返回 `null`（`1227`），实际退出依赖 `splitAt` 的父级克隆（`1467`）与 `upStream`（`1586`）；建议真机录屏/打日志确认。
- **meta_block 中段 Enter**：`pressReturn` 只在「末尾且 2+ 换行」时特判（`12693`），其余落入 `breakOn` 的通用 `splitAt`（`1427-1477`）；中段 Enter 是否会把 YAML 拆成两个块，需真机验证。
- **`buildSnap` 的 `content` 未定义分支**（`58227`）：正常路径不触发，是否为死代码/压缩产物需结合运行验证。
- **`noChangeLine` 的实现**（`57848`）：循环变量与判断对象不一致（`t` 与 `e`），疑似 bug；影响多行粘贴到表格/定义块，需实测。
- **平台差异**：`File.isMac/isWin/isSafari/isNode` 分支很多（如 `14048`、`14059`、`8945`），本文以 Windows/Node 路径为主，macOS 的 smart quote/单词选择未逐条核实。
- **版本边界**：以上仅对 Typora 0.9.96（`releaseId 81b8b7ee`）成立；后续版本可能已重构。

---

*文档结束。再次声明：本文为互操作性研究笔记，不含 Typora 源码；所有行为描述均来自对 `frame.beauty.js` 的静态阅读与符号检索。*
