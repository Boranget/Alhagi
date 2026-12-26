import type { EditorView } from '@milkdown/kit/prose/view'

/**
 * 当前渲染进程内所有活动的 ProseMirror EditorView。
 * 代码块内嵌 CodeMirror 没有对宿主 ProseMirror view 的直接引用；
 * 注册表让它们能用公开的 view.posAtDOM 找到自己的代码块位置，
 * 替代对 pmViewDesc/getPos 内部结构的依赖。
 */
const views = new Set<EditorView>()

export function registerEditorView(view: EditorView): void {
  views.add(view)
}

export function unregisterEditorView(view: EditorView): void {
  views.delete(view)
}

export function findEditorViewForDom(dom: Node): EditorView | null {
  for (const view of views) {
    if (view.dom.contains(dom)) return view
  }
  return null
}
