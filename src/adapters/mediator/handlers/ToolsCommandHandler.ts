import { useEventBusGateway } from '@adapters/gateways/EventBusGateway'
import { AppEvents } from '@shared/types/appEvents'
import { useExport } from '@/composables/useExport'
import { useTabsStore } from '@/stores/tabs'
import { getEditorServiceGateway } from '@adapters/gateways/EditorServiceGateway'

const eventBus = useEventBusGateway()

export class ToolsCommandHandler {
  async execute(payload?: unknown): Promise<unknown> {
    const { type } = payload as { type: string }
    switch (type) {
      case 'tools:preferences':
        eventBus.emit(AppEvents.OPEN_SETTINGS)
        return
      case 'tools:export': {
        const { exportFile } = useExport()
        const tab = useTabsStore().activeTab
        if (tab) await exportFile(getEditorServiceGateway().getMarkdown(tab.id), tab.title, 'md')
        return
      }
      case 'tools:exportHTML': {
        const { exportFile } = useExport()
        const tab = useTabsStore().activeTab
        if (tab) await exportFile(getEditorServiceGateway().getMarkdown(tab.id), tab.title, 'html')
        return
      }
      case 'tools:exportPDF': {
        const { exportPdf, getFullHtml } = useExport()
        const tab = useTabsStore().activeTab
        if (tab) await exportPdf(getFullHtml(tab.title), tab.title)
        return
      }
      case 'tools:captureScreen':
        eventBus.emit(AppEvents.CAPTURE_SCREEN)
        return
      default:
        throw new Error(`Unknown tools command: ${type}`)
    }
  }
}
