import type { Extension } from '@codemirror/state'
import { Compartment } from '@codemirror/state'
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { yaml } from '@codemirror/lang-yaml'
import {
  bracketMatching,
  indentOnInput,
  LanguageDescription,
} from '@codemirror/language'
import { search } from '@codemirror/search'
import { EditorState } from '@codemirror/state'
import {
  Decoration,
  DecorationSet,
  EditorView,
  ViewUpdate,
  ViewPlugin,
  crosshairCursor,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  rectangularSelection,
} from '@codemirror/view'
import { githubLight } from '@uiw/codemirror-theme-github'
import { githubDark } from '@uiw/codemirror-theme-github'
import { debounce } from '@/utils/helpers'
import { codeMirrorSearchHighlight } from '@/services/search'
import { ExternalChange, type ThemeType } from './shared'

// 向后兼容转发：ExternalChange / ThemeType 的唯一定义在 ./shared.ts
export { ExternalChange } from './shared'
export type { ThemeType } from './shared'

/** CodeMirror 内容更新防抖延迟 */
const CODEMIRROR_UPDATE_DEBOUNCE_MS = 200

const themeCompartment = new Compartment()
const typographyCompartment = new Compartment()

/**
 * 获取主题扩展
 * 使用官方主题包：githubLight（亮色）和 githubDark（暗色）
 */
function getThemeExtension(theme: ThemeType): Extension {
  return theme === 'dark' ? githubDark : githubLight
}

function getTypographyExtension(): Extension {
  return EditorView.theme({
    '.cm-scroller': {
      fontSize: 'var(--alhagi-source-font-size)',
      lineHeight: 'var(--alhagi-source-line-height)',
    },
  })
}

export function getThemeExtensions(theme: ThemeType): Extension[] {
  return [
    themeCompartment.of(getThemeExtension(theme)),
    typographyCompartment.of(getTypographyExtension()),
  ]
}

export function updateEditorTypography(view: EditorView): void {
  view.dispatch({
    effects: typographyCompartment.reconfigure(getTypographyExtension()),
  })
}

/**
 * 使用官方 API 动态切换主题
 * @param view - 编辑器视图
 * @param theme - 主题类型
 */
export function updateEditorTheme(view: EditorView, theme: ThemeType): void {
  view.dispatch({
    effects: [
      themeCompartment.reconfigure(getThemeExtension(theme)),
    ],
  })
}

const basicSetup: Extension = [
  highlightActiveLineGutter(),
  highlightSpecialChars(),
  history(),
  dropCursor(),
  EditorState.allowMultipleSelections.of(true),
  indentOnInput(),
  bracketMatching(),
  closeBrackets(),
  autocompletion(),
  rectangularSelection(),
  crosshairCursor(),
  highlightActiveLine(),
  search(),
  codeMirrorSearchHighlight(),
  // Mod-/ 在 CodeMirror 默认绑定为 toggleComment：它先 preventDefault，
  // 应用层 Ctrl+/（切换源码 / WYSIWYG）就永远收不到事件，用户一旦切进
  // 源码模式就再也切不回来。这里让出该键给应用快捷键。
  keymap.of([
    ...closeBracketsKeymap,
    ...defaultKeymap.filter(binding => binding.key !== 'Mod-/'),
    ...historyKeymap,
    ...completionKeymap,
  ]),
]

const frontmatterHighlighter = ViewPlugin.fromClass(class {
  decorations: DecorationSet

  constructor(view: EditorView) {
    this.decorations = this.buildDecorations(view)
  }

  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged) {
      this.decorations = this.buildDecorations(update.view)
    }
  }

  buildDecorations(view: EditorView): DecorationSet {
    const decorations: { from: number; to: number }[] = []
    const doc = view.state.doc

    const text = doc.sliceString(0, Math.min(doc.length, 500))
    const fmMatch = text.match(/^---\s*\n([\s\S]*?)\n---/)

    if (fmMatch) {
      const fmEnd = fmMatch[0].length

      for (let i = 1; i <= doc.lineAt(fmEnd - 1).number; i++) {
        const line = doc.line(i)
        decorations.push({ from: line.from, to: line.from })
      }
    }

    if (decorations.length === 0) {
      return Decoration.none
    }

    const lineDeco = Decoration.line({ class: 'cm-frontmatter-line' })
    const rangeSet = decorations.map(d =>
      lineDeco.range(d.from, d.to)
    )
    return Decoration.set(rangeSet, true)
  }
}, {
  decorations: v => v.decorations,
})

interface StateOptions {
  onChange: (getString: () => string) => void
  onFocus?: () => void
  onBlur?: () => void
  onSelectionChange?: () => void
  content: string
  theme?: ThemeType
  /**
   * 大文档模式：跳过 Markdown 语言解析 / frontmatter 装饰。
   * 语法高亮是逐视口按需解析的，但数 MB 文档的 Lezer 解析仍会持续
   * 占用主线程；大文件优先保证可打开、可编辑。
   */
  largeDocument?: boolean
}

export const createCodeMirrorState = ({
  onChange,
  content,
  onFocus,
  onBlur,
  onSelectionChange,
  theme = 'dark',
  largeDocument = false,
}: StateOptions) => {
  const markdownExtensions: Extension[] = largeDocument
    ? []
    : [
        markdown({
          codeLanguages: [
            LanguageDescription.of({
              name: 'yaml',
              support: yaml(),
            }),
          ],
        }),
        frontmatterHighlighter,
      ]

  return EditorState.create({
    doc: content,
    extensions: [
      basicSetup,
      ...getThemeExtensions(theme),
      ...markdownExtensions,
      EditorView.updateListener.of((viewUpdate) => {
        if (viewUpdate.focusChanged) {
          if (viewUpdate.view.hasFocus) {
            onFocus?.()
          } else {
            onBlur?.()
          }
        }

        // 仅在文档真正变化时通知外部 onChange。
        // 否则点击 / 滚动 / 仅 selection 变化等"非编辑"update 也会被当成
        // 内容修改，导致父组件错误地标记 tab.isDirty。
        // 同时跳过带 ExternalChange 标注的 transaction —— 那是"切 tab 等外部
        // 同步"产生的 doc 替换，不是用户编辑。
        if (viewUpdate.docChanged) {
          const fromExternal = viewUpdate.transactions.some(
            (tr) => tr.annotation(ExternalChange) === true,
          )
          if (!fromExternal) {
            onCodeMirrorUpdate(onChange, viewUpdate)
          }
        }

        if (onSelectionChange && viewUpdate.selectionSet) {
          onSelectionChange()
        }
      }),
    ],
  })
}

const onCodeMirrorUpdate = debounce(
  (...args: unknown[]) => {
    const onChange = args[0] as (getString: () => string) => void
    const viewUpdate = args[1] as ViewUpdate
    // 不能按 hasFocus 过滤：Ctrl+F 的替换是在搜索框里触发的，CM 在防抖
    // 落地时已经没有焦点；旧代码会把这种真实文档变更丢掉（源码/分屏里
    // 替换后不脏、不写回权威，切模式才靠 flush 补上）。外部同步事务已由
    // ExternalChange 注解排除，不靠焦点判断。
    const getString = () => viewUpdate.state.doc.toString()
    onChange(getString)
  },
  CODEMIRROR_UPDATE_DEBOUNCE_MS
)

interface ViewOptions extends StateOptions {
  root: HTMLElement
}

export const createCodeMirrorView = ({ root, ...options }: ViewOptions) => {
  return new EditorView({
    state: createCodeMirrorState(options),
    parent: root,
  })
}

export { EditorView }