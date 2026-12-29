# E2E Markdown fixtures

- `all-structures.md`：全结构矩阵，覆盖 frontmatter、1–6 级标题、段落与行内标记、引用、嵌套列表、任务列表、表格、代码块、数学、图片、分割线、脚注、HTML。
- `pixel.png`：1×1 PNG，供相对图片路径测试。
- `blog/markdown-guide.md`：Boranget 博客原文副本，来源见 `blog/README.md`。

测试会把 fixture 复制到临时目录后再打开和保存，避免修改仓库内文件。
