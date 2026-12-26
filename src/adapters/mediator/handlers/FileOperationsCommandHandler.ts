import { useTabsStore } from '@/stores/tabs'
import { electronService } from '@/services/electron/ElectronService'
import { useTabService } from '@/services/tabService'
import { getCloseTabUseCase } from '@adapters/commandHandlers'
import { useTabCloseGuard } from '@/composables/useTabCloseGuard'

export class FileOperationsCommandHandler {
  private tabsStore = useTabsStore()
  private tabCloseGuard = useTabCloseGuard()

  async execute(payload?: unknown): Promise<unknown> {
    const { type } = payload as { type: string }
    switch (type) {
      case 'file:newWindow':
        electronService.getAPI()?.executeMainCommand('file.newWindow')
        return
      case 'file:open':
        return useTabService().openFile()
      case 'file:save': {
        const tabId = this.tabsStore.activeTabId
        if (tabId) return useTabService().saveFile(tabId)
        return
      }
      case 'file:saveAs': {
        const tabId = this.tabsStore.activeTabId
        if (tabId) return useTabService().saveFileAs(tabId)
        return
      }
      case 'file:closeActive': {
        const tabId = this.tabsStore.activeTabId
        if (!tabId) return

        const tab = this.tabsStore.tabs.get(tabId)
        if (!tab) return
        if (!(await this.tabCloseGuard.confirmCloseTab(tab))) return
        return getCloseTabUseCase().execute(tabId)
      }
      default:
        throw new Error(`Unknown file command: ${type}`)
    }
  }
}
