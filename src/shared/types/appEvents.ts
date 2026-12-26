// ============================================================
// AppEvents - 应用事件名常量
// ============================================================
//
// 放在 shared 层，供不依赖事件总线实现的模块（组件、store、核心层）安全引用。
// 值必须与 `AppEventPayloads` 的键保持一致（见 src/types/index.ts）。

export const AppEvents = {
  // Tab 生命周期
  TAB_CREATED: 'app:tab:created' as const,
  TAB_CLOSED: 'app:tab:closed' as const,
  TAB_SWITCHED: 'app:tab:switched' as const,
  TAB_UPDATED: 'app:tab:updated' as const,

  // 文件 IO
  FILE_OPENED: 'app:file:opened' as const,
  FILE_SAVED: 'app:file:saved' as const,
  FOLDER_OPENED: 'app:folder:opened' as const,

  // 编辑器生命周期
  EDITOR_READY: 'app:editor:ready' as const,
  EDITOR_DESTROYED: 'app:editor:destroyed' as const,
  VIEW_MODE_CHANGED: 'app:view-mode-changed' as const,
  THEME_CHANGED: 'app:theme:changed' as const,

  // 编辑器内部
  ACTIVE_EDITOR_CHANGED: 'editor:active-editor-changed' as const,
  CONTENT_CHANGED: 'editor:content:changed' as const,
  CURSOR_CHANGED: 'editor:cursor:changed' as const,

  // UI 操作
  CAPTURE_SCREEN: 'app:capture-screen' as const,
  OPEN_SETTINGS: 'app:open-settings' as const,
  SHOW_COMMAND_PALETTE: 'app:show-command-palette' as const,
  SHOW_SHORTCUTS: 'app:show-shortcuts' as const,
  SIDEBAR_VIEW_CHANGED: 'app:sidebar:view-changed' as const,
  VIEW_MODE_CHANGE: 'app:view-mode-change' as const,

  // 跨窗口标签操作（由 ElectronEventHandler 转发自主进程 TAB.* 通道）
  TAB_MERGE_REQUESTED: 'app:tab-merge-requested' as const,
  TAB_DETACHED: 'app:tab-detached' as const,
  FOCUS_TAB_FOR_FILE: 'app:focus-tab-for-file' as const,
  /** 目标窗口恢复 tab 成功的回执；源窗口据此删除本地副本 */
  TAB_MERGE_COMPLETE: 'app:tab-merge-complete' as const,

  // 编辑器空闲 / 内容渲染完成
  EDITOR_SETTLED: 'editor:settled' as const,
  CONTENT_RENDERED: 'editor:content-rendered' as const,
  SEARCH_STATE_CHANGED: 'search:state-changed' as const,

  // UI 操作事件（替代 CustomEvent）
  SHOW_SEARCH: 'app:show-search' as const,
}
