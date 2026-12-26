import type { TabState } from '@/types'
import { useTabService } from '@/services/tabService'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { useToast } from '@/composables/useToast'
import { t } from '@/services/i18n'

/**
 * 关闭标签前的统一守卫。
 *
 * 关闭流程原本在 TabBar 与 FileOperationsCommandHandler 各写了一遍，
 * 文案、返回值语义、保存失败处理都容易漂移。此处收敛为唯一实现：
 *   - 无未保存改动 → 直接允许关闭
 *   - 未命名标签     → 确认是否丢弃内容
 *   - 已落盘标签     → 保存并关闭 / 不保存 / 取消
 *
 * 返回 true 表示调用方可以继续执行关闭，false 表示用户取消或保存失败。
 */
export function useTabCloseGuard() {
  const tabService = useTabService()
  const { confirm, confirmWithExtra } = useConfirmDialog()
  const toast = useToast()

  async function confirmCloseTab(tab: TabState): Promise<boolean> {
    if (!tab.isDirty) return true

    if (!tab.filePath) {
      return confirm({
        title: t('tabs.unsavedTitle'),
        message: t('tabs.unsavedUntitled', { title: tab.title }),
        confirmText: t('common.close'),
        cancelText: t('common.cancel'),
        danger: true,
      })
    }

    const action = await confirmWithExtra({
      title: t('tabs.unsavedTitle'),
      message: t('tabs.unsavedFile', { title: tab.title }),
      confirmText: t('tabs.saveAndClose'),
      extraText: t('tabs.dontSave'),
      cancelText: t('common.cancel'),
      danger: true,
    })
    if (action === 'cancel') return false
    if (action === 'confirm') {
      const saved = await tabService.saveFile(tab.id)
      if (!saved) {
        toast.error(t('tabs.saveFailed', { title: tab.title }))
        return false
      }
    }
    return true
  }

  return { confirmCloseTab }
}
