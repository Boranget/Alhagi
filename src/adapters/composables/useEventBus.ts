import type { IEventBus } from '@core/domain/ports/gateways/IEventBus'
import { useEventBusGateway } from '@adapters/gateways/EventBusGateway'

/**
 * 组件/组合式函数侧统一事件总线入口。
 * 返回 IEventBus 端口实现，避免直接依赖 @/events/eventBus 单例。
 */
export function useEventBus(): IEventBus {
  return useEventBusGateway()
}
