# 研究笔记

本目录保存对第三方编辑器/格式的互操作性研究，以及 Alhagi 自身的兼容性回归报告。

- [Typora 编辑器内核逆向笔记](./typora-editor-internals.md) — Typora 0.9.96 的文档模型、选区、撤销、backspaceHandler、meta_block 行为；不含 Typora 源码。
- [Alhagi 复杂文档结构矩阵与编辑回归报告](./alhagi-structure-matrix.md) — 全结构 fixture、真实博客副本、编辑/保存/源码往返测试结果与已知规范化差异。

## 本机原始分析副本

Typora 的压缩/美化副本没有提交进仓库，避免引入第三方源码：`D:\tmp\typora-re\frame.min.js` 与 `D:\tmp\typora-re\frame.beauty.js`。文件哈希、提取方法和行号定位见 `typora-editor-internals.md` §1。
