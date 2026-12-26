import { reactive } from 'vue'
import { t } from '@/services/i18n'

export type ConfirmResult = 'confirm' | 'cancel' | 'extra'

export interface ConfirmOptions {
  title?: string
  message: string
  confirmText?: string
  cancelText?: string
  /** 第三个按钮文案（如「不保存」）。不传则只显示两个按钮。 */
  extraText?: string
  danger?: boolean
}

interface ConfirmState extends Required<ConfirmOptions> {
  visible: boolean
}

interface ConfirmRequest {
  options: ConfirmOptions
  resolve: (value: ConfirmResult) => void
}

// 模块级闭包：共享同一份状态，但不在模块顶层暴露 queue/activeResolve
let _sharedState: ReturnType<typeof reactive<ConfirmState>> | null = null
const _queue: ConfirmRequest[] = []
let _activeResolve: ((value: ConfirmResult) => void) | undefined

function getSharedState() {
  if (!_sharedState) {
    _sharedState = reactive<ConfirmState>({
      visible: false,
      title: t('common.confirmAction'),
      message: '',
      confirmText: t('common.ok'),
      cancelText: t('common.cancel'),
      extraText: '',
      danger: false,
    })
  }
  return _sharedState
}

function applyOptions(state: ConfirmState, options: ConfirmOptions): void {
  state.title = options.title ?? t('common.confirmAction')
  state.message = options.message
  state.confirmText = options.confirmText ?? t('common.ok')
  state.cancelText = options.cancelText ?? t('common.cancel')
  state.extraText = options.extraText ?? ''
  state.danger = options.danger ?? false
}

function showNext(state: ConfirmState): void {
  const request = _queue.shift()
  if (!request) {
    _activeResolve = undefined
    state.visible = false
    return
  }

  _activeResolve = request.resolve
  applyOptions(state, request.options)
  state.visible = true
}

function requestConfirm(options: ConfirmOptions): Promise<ConfirmResult> {
  const state = getSharedState()
  return new Promise<ConfirmResult>((resolve) => {
    _queue.push({ options, resolve })
    if (!state.visible) showNext(state)
  })
}

/**
 * 应用内确认弹窗。
 *
 * 不使用原生 window.confirm：Electron/Chromium 原生 modal 关闭后可能让
 * CodeMirror/ProseMirror 内部输入状态卡住（表现为必须点应用外再回来才能输入）。
 * 应用内弹窗始终留在 renderer 焦点体系内，避免 native focus 竞态。
 */
export function useConfirmDialog() {
  const state = getSharedState()

  /** 两按钮确认：返回 true 表示点了确认。 */
  function confirm(options: ConfirmOptions): Promise<boolean> {
    return requestConfirm(options).then(result => result === 'confirm')
  }

  /**
   * 三按钮确认（如 保存并关闭 / 不保存 / 取消）。
   * 未传 extraText 时不会返回 'extra'。
   */
  function confirmWithExtra(options: ConfirmOptions): Promise<ConfirmResult> {
    return requestConfirm(options)
  }

  function close(result: boolean | ConfirmResult): void {
    if (!state.visible) return

    const normalized: ConfirmResult = typeof result === 'boolean'
      ? (result ? 'confirm' : 'cancel')
      : result

    const resolve = _activeResolve
    const nextRequest = _queue.shift()
    resolve?.(normalized)

    if (nextRequest) {
      _activeResolve = nextRequest.resolve
      applyOptions(state, nextRequest.options)
      return
    }

    _activeResolve = undefined
    state.visible = false
  }

  return { state, confirm, confirmWithExtra, close }
}
