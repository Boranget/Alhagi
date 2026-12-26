import { getExecuteEditorCommandUseCase } from '@adapters/commandHandlers'
import { getEditorServiceGateway } from '@adapters/gateways/EditorServiceGateway'
import type { EditorCommandType } from '@core/use-cases/editor/ExecuteEditorCommand'
import { getImageInsertService, getImageInsertOptions, getImageInsertContext } from '@infrastructure/di/Container'
import { fileToImageSource } from '@/services/image/ImagePasteHandler'
import { useInputDialog } from '@/composables/useInputDialog'
import { t } from '@/services/i18n'

const EDITOR_COMMAND_MAP: Record<string, EditorCommandType> = {
  'editor:format:bold': 'toggleBold',
  'editor:format:italic': 'toggleItalic',
  'editor:format:strikethrough': 'toggleStrikethrough',
  'editor:format:code': 'toggleInlineCode',
  'editor:format:highlight': 'toggleHighlight',
  'editor:paragraph:heading1': 'toggleHeading1',
  'editor:paragraph:heading2': 'toggleHeading2',
  'editor:paragraph:heading3': 'toggleHeading3',
  'editor:paragraph:paragraph': 'toggleParagraph',
  'editor:paragraph:quote': 'toggleBlockQuote',
  'editor:paragraph:bulletList': 'toggleBulletList',
  'editor:paragraph:orderedList': 'toggleOrderedList',
  'editor:paragraph:taskList': 'toggleTaskList',
  'editor:paragraph:codeBlock': 'toggleCodeFence',
  'editor:paragraph:mathBlock': 'insertMathBlock',
  'editor:paragraph:horizontalRule': 'insertHorizontalRule',
  'editor:table:insert': 'insertTable',
  'editor:table:insertRowAbove': 'insertTableRowAbove',
  'editor:table:insertRowBelow': 'insertTableRowBelow',
  'editor:table:insertColumnLeft': 'insertTableColumnLeft',
  'editor:table:insertColumnRight': 'insertTableColumnRight',
  'editor:table:deleteRow': 'deleteTableRow',
  'editor:table:deleteColumn': 'deleteTableColumn',
}

function pickAndInsertImage(): void {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.onchange = async () => {
    const file = input.files?.[0]
    if (!file) return
    try {
      const source = await fileToImageSource(file)
      const service = getImageInsertService()
      const options = getImageInsertOptions()
      const context = getImageInsertContext()
      await service.insertWith(source, options, context)
    } catch (error) {
      console.error('[EditorCommandHandler] insert image failed:', error)
    }
  }
  input.click()
}

/**
 * 插入链接必须问地址：preset 的 toggleLink 只是切换 mark，不带 href 时
 * 用户按 Ctrl+K 看不到任何输入框，选中文字也只是变成"空链接"。
 */
async function promptAndInsertLink(): Promise<void> {
  const input = await useInputDialog().prompt({
    title: t('link.title'),
    placeholder: 'https://example.com',
    confirmText: t('common.insert'),
  })
  if (input === null) return

  const url = input.trim()
  if (!url) return

  // 没写协议的（example.com、www.…）补 https://；锚点、相对路径、mailto 等保持原样。
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(url)
  const normalized = hasScheme || url.startsWith('/') || url.startsWith('#') || url.startsWith('.')
    ? url
    : `https://${url}`

  // 让 Enter keydown 的默认动作先走完：InputDialog 关闭时焦点会回到编辑器，
  // 紧接着 dispatch + focus() 会让浏览器把这次 Enter 的默认行为（插入段落）
  // 作用到刚拿到焦点的编辑器上，把刚插入的链接一起吃掉。
  await new Promise(resolve => setTimeout(resolve, 0))

  const gateway = getEditorServiceGateway()
  gateway.getCommands().insertLink(normalized)
  gateway.focus()
}

export class EditorCommandHandler {
  async execute(payload?: unknown): Promise<unknown> {
    const { type } = payload as { type: string }

    if (type === 'editor:format:image') {
      pickAndInsertImage()
      return
    }

    if (type === 'editor:format:link') {
      return promptAndInsertLink()
    }

    const editorCommand = EDITOR_COMMAND_MAP[type]
    if (!editorCommand) {
      throw new Error(`Unknown editor command: ${type}`)
    }

    getExecuteEditorCommandUseCase().execute(editorCommand)
    // 从命令面板 / 原生菜单触发时，焦点停留在面板或菜单上，编辑器不会自己
    // 收回焦点：用户接着敲字会被丢弃（「命令执行成功但打不了字」）。
    getEditorServiceGateway().focus()
  }
}
