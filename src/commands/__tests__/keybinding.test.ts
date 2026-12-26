import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('../dispatcher', () => ({
  executeCommand: vi.fn(),
  canExecuteCommand: vi.fn(() => true),
}))

import { getKeybindingManager } from '../keybinding'
import { executeCommand } from '../dispatcher'

function pressKey(init: KeyboardEventInit): void {
  document.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  )
}

describe('KeybindingManager — 快捷键可达性', () => {
  const manager = getKeybindingManager()

  beforeEach(() => {
    vi.clearAllMocks()
    manager.attachGlobalListener()
  })

  afterEach(() => {
    manager.detachGlobalListener()
  })

  it('Ctrl+Y 触发 hidden 的 edit.redoAlt（Windows redo 别名不被 hidden 过滤）', () => {
    pressKey({ key: 'y', ctrlKey: true })
    expect(executeCommand).toHaveBeenCalledTimes(1)
    expect(executeCommand).toHaveBeenCalledWith('edit.redoAlt')
  })

  it('F11 触发隐藏的 view.fullscreen 别名（已合并进沉浸模式）', () => {
    pressKey({ key: 'F11' })
    expect(executeCommand).toHaveBeenCalledWith('view.fullscreen')
  })

  it('Ctrl+Shift+Z 触发 edit.redo', () => {
    pressKey({ key: 'z', ctrlKey: true, shiftKey: true })
    expect(executeCommand).toHaveBeenCalledWith('edit.redo')
    expect(executeCommand).not.toHaveBeenCalledWith('edit.undo')
  })

  it('Ctrl+Z 触发 edit.undo，不触发 edit.redo', () => {
    pressKey({ key: 'z', ctrlKey: true })
    expect(executeCommand).toHaveBeenCalledWith('edit.undo')
    expect(executeCommand).not.toHaveBeenCalledWith('edit.redo')
  })

  it('无修饰键的字母键不触发任何命令', () => {
    pressKey({ key: 'y' })
    expect(executeCommand).not.toHaveBeenCalled()
  })

  it('Ctrl+1/2/3 触发标题命令（标题快捷键优先）', () => {
    pressKey({ key: '1', ctrlKey: true })
    expect(executeCommand).toHaveBeenCalledWith('paragraph.heading1')

    vi.clearAllMocks()
    pressKey({ key: '2', ctrlKey: true })
    expect(executeCommand).toHaveBeenCalledWith('paragraph.heading2')
  })

  it('Ctrl+Tab / Ctrl+Shift+Tab 不再触发标签切换命令', () => {
    pressKey({ key: 'Tab', ctrlKey: true })
    pressKey({ key: 'Tab', ctrlKey: true, shiftKey: true })

    expect(executeCommand).not.toHaveBeenCalledWith('view.nextTab')
    expect(executeCommand).not.toHaveBeenCalledWith('view.prevTab')
    expect(executeCommand).not.toHaveBeenCalled()
  })

  it('编辑器内部 preventDefault 的全局快捷键仍然生效（capture 阶段优先）', () => {
    const editor = document.createElement('div')
    editor.addEventListener('keydown', (event) => event.preventDefault())
    document.body.appendChild(editor)

    editor.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter',
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    }))

    expect(executeCommand).toHaveBeenCalledWith('view.immersiveMode')
    editor.remove()
  })
})
