// ============================================================
// Alhagi 主进程入口
// ============================================================
//
// 这个文件只负责：
//  1. 计算路径环境变量
//  2. 在 app.whenReady() 之后构造 AppContext 并启动
//  3. 处理 Electron 生命周期事件（window-all-closed / activate）
//
// 业务逻辑全部委托给 electron/services/ 下的服务类。

import { app } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { AppContext } from './context'
import { installMainProcessCrashHandlers } from './services/crashHandler'

// 主进程顶层异常 handler 必须在 app.whenReady() 之前安装，
// 否则启动阶段（context 构造期）的异常无法拦截。
installMainProcessCrashHandlers()

const __dirname = path.dirname(fileURLToPath(import.meta.url))
process.env.APP_ROOT = path.join(__dirname, '..')
export const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL
export const MAIN_DIST = path.join(process.env.APP_ROOT, 'dist-electron')
export const RENDERER_DIST = path.join(process.env.APP_ROOT, 'dist')
process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL
  ? path.join(process.env.APP_ROOT, 'public')
  : RENDERER_DIST

let context: AppContext | null = null

// 打包后启用单实例：文件关联双击 .md 时，Windows 会启动新的 exe 进程，
// 通过 second-instance 把 argv 转交给已运行实例；两个实例同时写
// electron-store / 同一文件会互相覆盖。开发模式不限制，便于同时跑多个调试实例。
const hasSingleInstanceLock = !app.isPackaged || app.requestSingleInstanceLock()

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    context?.handleSecondInstance(argv)
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('com.alhagi.app')
    context = new AppContext(VITE_DEV_SERVER_URL, RENDERER_DIST)
    context.start()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('activate', () => {
    if (context && !context.windowManager.getMainWindow()) {
      context.windowManager.createMainWindow()
    }
  })
}
