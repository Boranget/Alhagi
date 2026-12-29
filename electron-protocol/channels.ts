// ============================================================
// Alhagi IPC Channels - 单一通道常量数据源
// ============================================================
//
// 命名约定：业务模块名作为前缀（file:/window:/dialog:），冒号分隔操作名。
// 所有 ipcMain.handle / ipcRenderer.invoke 的通道字符串必须来自此文件，
// 任何字面量字符串都视为 bug，必须迁移到这里。
//
// 注：preload 和 main 进程双方必须 import 同一份常量，否则会出现
// "Cannot find handler for ..." 这种运行时 IPC 静默失败。

export const IPC_CHANNELS = {
  FILE: {
    OPEN: 'file:open',
    SAVE: 'file:save',
    SAVE_AS: 'file:save-as',
    SAVE_BINARY: 'file:save-binary',
    EXPORT_TEXT: 'file:export-text',
    EXPORT_PDF: 'file:export-pdf',
    READ: 'file:read',
    READ_BINARY: 'file:read-binary',
    OPEN_FOLDER: 'file:open-folder',
    READ_DIRECTORY: 'file:read-directory',
    CREATE: 'file:create',
    DELETE: 'file:delete',
    RENAME: 'file:rename',
    MOVE: 'file:move',
    COPY: 'file:copy',
    SEARCH_IN_DIRECTORY: 'file:search-in-directory',
    SHOW_IN_FOLDER: 'file:show-in-folder',
    GET_DOCUMENTS_DIRECTORY: 'file:get-documents-directory',
    ENSURE_DIRECTORY: 'file:ensure-directory',
    EXISTS_BATCH: 'file:exists-batch',
    /** main → renderer：打开的文件被外部修改 / 删除（P2-10） */
    EXTERNAL_CHANGED: 'file:external-changed',
    /**
     * main → renderer：操作系统通过文件关联/命令行要求打开的文件（可多个）。
     * 第二实例启动时由主进程转发给已运行窗口。
     */
    OPENED_FROM_OS: 'file:opened-from-os',
    /**
     * renderer → main：取走启动期积压的待打开文件并清空队列。
     * 用于首实例启动（双击 .md 启动应用）——渲染端就绪后主动拉取，
     * 避免 did-finish-load 与监听器注册的时序竞态。
     */
    TAKE_PENDING_OPENED: 'file:take-pending-opened',
  },
  DIALOG: {
    SELECT_DIRECTORY: 'dialog:select-directory',
  },
  WINDOW: {
    MINIMIZE: 'window:minimize',
    MAXIMIZE: 'window:maximize',
    CLOSE: 'window:close',
    CLOSE_REQUEST: 'window:close-request',
    CLOSE_RESPONSE: 'window:close-response',
    SET_MODE: 'window:set-mode',
    MODE_CHANGED: 'window:mode-changed',
    SET_ALWAYS_ON_TOP: 'window:set-always-on-top',
    OPEN_NEW_WINDOW: 'window:open-new-window',
    MERGE_TAB: 'window:merge-tab',
    GET_WINDOW_ID: 'window:get-window-id',
    LIST_WINDOWS: 'window:list-windows',
    GET_CURSOR_SCREEN_POINT: 'window:get-cursor-screen-point',
    GET_SCREEN_DISPLAY: 'window:get-screen-display',
    DRAG_START: 'window:drag-start',
    DRAG_END: 'window:drag-end',
    OPEN_DEV_TOOLS: 'window:open-dev-tools',
    FOCUS_WINDOW: 'window:focus-window',
    CHECK_FILE_OPEN: 'window:check-file-open',
    UPDATE_OPENED_FILES: 'window:update-opened-files',
    SET_ZOOM: 'window:set-zoom',
    SET_THEME: 'window:set-theme',
    CAPTURE_PAGE: 'window:capture-page',
    GET_WINDOW_AT_CURSOR: 'window:get-window-at-cursor',
  },
  /**
   * Tab 跨窗口操作的通知通道（main → renderer 单向广播）。
   * 历史遗留：未加业务前缀，保留以避免破坏已序列化的状态。
   */
  TAB: {
    MERGE: 'tab:merge',
    DETACHED: 'tab:detached',
    FOCUS_FOR_FILE: 'focus-tab-for-file',
    /**
     * 跨窗口拖 tab 的回执（ack）：
     * renderer(目标) → main → renderer(源)。
     * 目标窗口恢复 tab 成功后发送；源窗口收到才删除本地副本，
     * 避免"IPC 已送达但目标尚未建好"期间源侧删除导致 tab 丢失。
     */
    MERGE_COMPLETE: 'tab:merge-complete',
  },
  /**
   * 用户偏好持久化通道 —— Single-Writer 模式（仿 Muya）。
   *
   * 真源：主进程 electron-store。
   * 写入：渲染端永远走 SET_ONE 单字段写入（不允许直写本地 store）。
   * 同步：主进程写盘后通过 CHANGED 把 patch 广播给所有窗口（含发起方），
   *       各窗口在收到广播时才更新本地 ref —— 这是渲染端唯一写入路径。
   *
   * - GET_ALL: 启动时一次性读取全部，灌入 store 默认值
   * - SET_ALL: 仅供 localStorage→electron-store 迁移用，UI 不应使用
   * - SET_ONE: UI 操作的唯一入口；payload {key, value}
   * - CHANGED: 主进程 → 所有窗口；payload 是增量 patch {[key]: value}
   */
  PREFERENCES: {
    GET_ALL: 'preferences:get-all',
    SET_ALL: 'preferences:set-all',
    SET_ONE: 'preferences:set-one',
    CHANGED: 'preferences:changed',
  },
  /**
   * 独立设置窗口通道。
   * OPEN：renderer → main，主窗请求打开设置窗（已开则聚焦，确保单例）。
   * CLOSE：renderer → main，设置窗自身请求关闭（也可直接 window.close()）。
   * 设置窗的 SettingsApp 是独立 BrowserWindow，不是 main 的 child，
   * 用户可以拖出主窗范围、独立最小化/最大化。
   */
  SETTINGS: {
    OPEN: 'settings:open',
    CLOSE: 'settings:close',
  },
  /**
   * 命令系统统一执行通道（P2-12 引入）。
   * EXECUTE：main → renderer 单向通知，让渲染端 executeCommand(commandId) 派发。
   *   菜单 click、未来的全局快捷键转发、其他主进程触发的命令都走这一条。
   * EXECUTE_MAIN：renderer → main，让主进程执行 mainProcessCommands 表中的命令
   *   （如 view.devTools / view.stickyNoteMode.window 等只能主进程做的命令），
   *   命令面板/快捷键触发时与菜单点击走同一份主进程实现。
   */
  COMMAND: {
    EXECUTE: 'command:execute',
    EXECUTE_MAIN: 'command:execute-main',
  },
  /**
   * 应用菜单管理通道（P2-12 引入）。
   * REBUILD：renderer → main 通知主进程按当前语言重建原生菜单，
   * 由语言切换、命令注册表变更等场景触发。
   */
  MENU: {
    REBUILD: 'menu:rebuild',
  },
  /**
   * 系统剪贴板原生访问（截图粘贴优化）。
   * READ_IMAGE：renderer → main，让主进程 clipboard.readImage() 读出 NativeImage，
   * 主进程编码 PNG 返回 base64，避免渲染端 FileReader.readAsDataURL
   * 对几 MB 截图阻塞主线程并经 IPC 传输巨大 base64 字符串。
   */
  CLIPBOARD: {
    READ_IMAGE: 'clipboard:read-image',
    WRITE_IMAGE: 'clipboard:write-image',
  },
  /**
   * 原生轻量博客：检测、初始化、生成、打开输出/预览。
   * 生成逻辑在主进程，渲染端只负责触发和展示结果。
   */
  BLOG: {
    DETECT: 'blog:detect',
    INIT: 'blog:init',
    BUILD: 'blog:build',
    OPEN_OUTPUT: 'blog:open-output',
    PREVIEW_URL: 'blog:preview-url',
    OPEN_BROWSER: 'blog:open-browser',
  },

  /**
   * 窗口运行期 UI 布局通道。
   * CHANGED：renderer → main，渲染端 layout store 中
   * showSidebar/showTabBar/showStatusBar 任一变化时，发送增量 payload，
   * 主进程根据 event.sender 找到对应 BrowserWindow，in-place 修改该窗口
   * 菜单中对应 checkbox 项的 checked 状态（不重建菜单）。
   *
   * 这三个状态仅运行期、不持久化、每窗口独立，所以走独立通道而不是
   * 复用 PREFERENCES.SET_ALL。
   */
  LAYOUT: {
    CHANGED: 'layout:changed',
  },
} as const
