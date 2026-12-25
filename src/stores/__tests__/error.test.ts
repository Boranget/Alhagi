import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useErrorStore } from '../error'
import { ErrorCode, ErrorSeverity, ErrorManager } from '@/services/errorHandler'

describe('Error Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    // manager 是模块级单例，每个用例前清空历史
    useErrorStore().clear()
  })

  describe('createError', () => {
    it('应创建带有完整字段的错误对象', () => {
      const store = useErrorStore()
      const error = store.createError(ErrorCode.FILE_NOT_FOUND, '找不到文件')

      expect(error.code).toBe(ErrorCode.FILE_NOT_FOUND)
      expect(error.message).toBe('找不到文件')
      expect(error.severity).toBe(ErrorSeverity.ERROR)
      expect(error.handled).toBe(false)
      expect(typeof error.timestamp).toBe('number')
    })

    it('应接受自定义严重级别与上下文', () => {
      const store = useErrorStore()
      const error = store.createError(
        ErrorCode.UNKNOWN_ERROR,
        '自定义',
        ErrorSeverity.CRITICAL,
        { tabId: 't1' }
      )

      expect(error.severity).toBe(ErrorSeverity.CRITICAL)
      expect(error.context).toEqual({ tabId: 't1' })
    })

    it('创建的错误应记录到历史中', () => {
      const store = useErrorStore()
      store.createError(ErrorCode.FILE_READ_ERROR, '读取失败')
      store.createError(ErrorCode.FILE_WRITE_ERROR, '写入失败')

      expect(store.getErrors()).toHaveLength(2)
    })
  })

  describe('throwError', () => {
    it('应抛出错误并记录', () => {
      const store = useErrorStore()
      expect(() => store.throwError(ErrorCode.FILE_SAVE_ERROR, '保存失败')).toThrow('保存失败')
      expect(store.getErrors()).toHaveLength(1)
    })
  })

  describe('日志级别方法', () => {
    it.each([
      ['logInfo', ErrorSeverity.INFO],
      ['logWarning', ErrorSeverity.WARNING],
      ['logError', ErrorSeverity.ERROR],
      ['logCritical', ErrorSeverity.CRITICAL],
    ] as const)('%s 应记录对应严重级别', (method, severity) => {
      const store = useErrorStore()
      store[method]('消息', { k: 1 })

      const [error] = store.getErrors()
      expect(error?.severity).toBe(severity)
      expect(error?.context).toEqual({ k: 1 })
    })
  })

  describe('wrapAsync', () => {
    it('成功时应返回结果', async () => {
      const store = useErrorStore()
      await expect(store.wrapAsync(async () => 42)).resolves.toBe(42)
      expect(store.getErrors()).toHaveLength(0)
    })

    it('失败时应记录错误并返回 null', async () => {
      const store = useErrorStore()
      const result = await store.wrapAsync(
        async () => { throw new Error('异步炸了') },
        ErrorCode.AUTOSAVE_ERROR
      )

      expect(result).toBeNull()
      expect(store.getErrors()[0]?.message).toBe('异步炸了')
      expect(store.getErrors()[0]?.code).toBe(ErrorCode.AUTOSAVE_ERROR)
    })

    it('非 Error 类型的抛出应转为字符串', async () => {
      const store = useErrorStore()
      await store.wrapAsync(async () => { throw '字符串异常' })
      expect(store.getErrors()[0]?.message).toBe('字符串异常')
    })
  })

  describe('wrapSync', () => {
    it('成功时应返回结果', () => {
      const store = useErrorStore()
      expect(store.wrapSync(() => 'ok')).toBe('ok')
      expect(store.getErrors()).toHaveLength(0)
    })

    it('失败时应记录错误并返回 null', () => {
      const store = useErrorStore()
      const result = store.wrapSync(
        () => { throw new Error('同步炸了') },
        ErrorCode.VALIDATION_ERROR
      )

      expect(result).toBeNull()
      expect(store.getErrors()[0]?.code).toBe(ErrorCode.VALIDATION_ERROR)
    })
  })

  describe('订阅与取消订阅', () => {
    it('应通知已注册的处理器', () => {
      const store = useErrorStore()
      const handler = vi.fn()
      store.onError(handler)

      store.createError(ErrorCode.UNKNOWN_ERROR, '触发')

      expect(handler).toHaveBeenCalledTimes(1)
      expect(handler.mock.calls[0]?.[0].message).toBe('触发')
    })

    it('取消订阅后不再收到通知', () => {
      const store = useErrorStore()
      const handler = vi.fn()
      const off = store.onError(handler)
      off()

      store.createError(ErrorCode.UNKNOWN_ERROR, '触发')

      expect(handler).not.toHaveBeenCalled()
    })

    it('处理器抛异常不应影响其他处理器', () => {
      const store = useErrorStore()
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
      const bad = vi.fn(() => { throw new Error('handler 崩了') })
      const good = vi.fn()

      store.onError(bad)
      store.onError(good)
      store.createError(ErrorCode.UNKNOWN_ERROR, '触发')

      expect(good).toHaveBeenCalledTimes(1)
      consoleError.mockRestore()
    })
  })

  describe('历史查询', () => {
    it('getErrors 应返回倒序（最新在前）', () => {
      const store = useErrorStore()
      store.createError(ErrorCode.UNKNOWN_ERROR, '第一条')
      store.createError(ErrorCode.UNKNOWN_ERROR, '第二条')

      expect(store.getErrors().map(e => e.message)).toEqual(['第二条', '第一条'])
    })

    it('getErrors 应支持 limit', () => {
      const store = useErrorStore()
      for (let i = 0; i < 5; i++) store.createError(ErrorCode.UNKNOWN_ERROR, `e${i}`)

      expect(store.getErrors(2)).toHaveLength(2)
      expect(store.getErrors(2)[0]?.message).toBe('e4')
    })

    it('getUnhandledErrors 只返回未处理项', () => {
      const store = useErrorStore()
      store.createError(ErrorCode.FILE_NOT_FOUND, 'a')
      store.createError(ErrorCode.FILE_READ_ERROR, 'b')
      store.markAsHandled(ErrorCode.FILE_NOT_FOUND)

      expect(store.getUnhandledErrors()).toHaveLength(1)
      expect(store.getUnhandledErrors()[0]?.code).toBe(ErrorCode.FILE_READ_ERROR)
    })

    it('markAsHandled 对不存在的错误码不应抛错', () => {
      const store = useErrorStore()
      expect(() => store.markAsHandled(ErrorCode.TAB_CLOSE_ERROR)).not.toThrow()
    })
  })

  describe('clear / $reset', () => {
    it('clear 应清空历史', () => {
      const store = useErrorStore()
      store.createError(ErrorCode.UNKNOWN_ERROR, 'x')
      store.clear()
      expect(store.getErrors()).toHaveLength(0)
    })

    it('$reset 应清空历史', () => {
      const store = useErrorStore()
      store.createError(ErrorCode.UNKNOWN_ERROR, 'x')
      store.$reset()
      expect(store.getErrors()).toHaveLength(0)
    })
  })

  describe('getErrorMessage', () => {
    it('应返回错误码对应的中文提示', () => {
      const store = useErrorStore()
      expect(store.getErrorMessage(ErrorCode.FILE_NOT_FOUND)).toBe('文件未找到')
      expect(store.getErrorMessage(ErrorCode.PERMISSION_ERROR)).toBe('权限错误')
    })

    it('未知错误码应回退为「未知错误」', () => {
      const store = useErrorStore()
      expect(store.getErrorMessage(999999 as ErrorCode)).toBe('未知错误')
    })
  })

  it('导出的 ErrorManager 类应与 store 共用同一套语义', () => {
    const manager = new ErrorManager()
    const error = manager.createError(ErrorCode.UNKNOWN_ERROR, 'x')
    expect(error.handled).toBe(false)
    expect(manager.getErrors()).toHaveLength(1)
  })
})
