# Architecture Rules

**文档版本**: v1.1
**最后更新**: 2026-12-26

---

## 一、分层架构

```
UI (Vue Components / Composables)
    ↓ 调用
Adapters (Gateways / Stores / Composables)
    ↓ 实现
Core (Use Cases / Entities / Ports)
```

### 规则

| # | 规则 | 说明 |
|---|------|------|
| A1 | **Core 不依赖 Adapters 或 UI** | `src/core/` 不得 import `src/adapters/`、`src/stores/`、`src/composables/`、`src/services/` 中的任何内容 |
| A2 | **Ports 定义在 Core** | 所有 Port 接口 (`I*`) 定义在 `src/core/domain/ports/` |
| A3 | **Gateway 实现 Port** | Gateway 类位于 `src/adapters/gateways/`，实现 `src/core/domain/ports/` 中的接口 |
| A4 | **Use Case 通过 Port 交互** | Use Case 只依赖 Port 接口，不直接引用具体 Gateway 实现 |
| A5 | **Composition Root 在 Infrastructure** | DI 容器配置位于 `src/infrastructure/di/Container.ts` |

---

## 二、依赖注入 (DI)

### 规则

| # | 规则 | 说明 |
|---|------|------|
| D1 | **所有绑定使用 `inSingletonScope()`** | 防止运行时重复创建实例 |
| D2 | **Gateway 类优先 `toDynamicValue` + `inSingletonScope()`** | 避免 `@injectable()` 装饰器与 `useDefineForClassFields` 冲突 |
| D3 | **Use Case 通过 DI 容器获取依赖** | 不在 Use Case 构造函数中直接实例化依赖 |
| D4 | **测试中不使用 DI 容器** | 测试直接 mock Port 接口并传入 Use Case 构造函数 |

---

## 三、Store 规范

### 规则

| # | 规则 | 说明 |
|---|------|------|
| S1 | **Store 只管理 UI 状态** | 不在 Store 中编写业务逻辑，业务逻辑移到 Use Case |
| S2 | **禁止直接导入 `eventBus`** | 通过 `IEventBus` Port 访问事件总线 |
| S3 | **Store 不直接 import 其他 Store** | 通过 Use Case 或 Composable 编排跨 Store 操作 |
| S4 | **Store 操作通过 Use Case** | UI 组件 → Use Case → Store（单向数据流） |

---

## 四、事件系统

### 规则

| # | 规则 | 说明 |
|---|------|------|
| E1 | **统一使用 `IEventBus`** | 不使用 `CustomEvent`、`window.dispatchEvent`、直接 `eventBus.emit()` |
| E2 | **事件名使用 `AppEvents` 枚举** | 不硬编码事件名字符串 |
| E3 | **事件载荷定义在 `AppEventPayloads`** | 所有事件类型在 `src/shared/types` 中集中定义 |

---

## 五、文件组织

### 规则

| # | 规则 | 说明 |
|---|------|------|
| F1 | **Use Case 文件 ≤ 50 行** | 超过则拆分为更小的 Use Case |
| F2 | **每个 Use Case 一个文件** | 单一职责，一个文件一个行为 |
| F3 | **测试文件紧邻源文件** | `__tests__/` 目录位于被测模块同级 |
| F4 | **Gateway 实现位于 `src/adapters/gateways/`** | 不放在 `src/services/` 或 `src/core/` |

---

## 六、命名约定

### 规则

| # | 规则 | 示例 |
|---|------|------|
| N1 | **Port 接口以 `I` 开头** | `IEditorProvider`, `IEventBus` |
| N2 | **Use Case 使用动词 + 名词** | `CreateTab`, `SaveFile`, `ExecuteEditorCommand` |
| N3 | **Gateway 使用 `名词 + Gateway`** | `FileSystemGateway`, `EventBusGateway` |
| N4 | **Store 使用 `名词 + Store`（或省略 Store）** | `useTabsStore`, `useLayoutStore` |

---

## 七、测试规范

### 规则

| # | 规则 | 说明 |
|---|------|------|
| T1 | **Use Case 测试覆盖所有分支** | 包括成功、失败、边界条件 |
| T2 | **Store 测试验证状态变更** | 使用 `setActivePinia(createPinia())` 隔离 |
| T3 | **Gateway 测试验证委托** | 验证 Gateway 正确调用底层服务 |
| T4 | **测试中 mock Port 接口** | 不 mock 具体实现类 |

---

## 八、国际化规则

| # | 规则 | 说明 |
|---|------|------|
| I1 | **界面文案只允许 `t('键')`** | 禁止在组件/服务里硬编码中英文界面字符串 |
| I2 | **键由中文源字典推导** | `zhCN as const` → `TranslationKey`；新增键必须中英同步 |
| I3 | **英文字典结构必须与中文一致** | 缺键/多键编译期失败，不用运行时兜底 |
| I4 | **动态文案使用参数插值** | `t('key', { name })` / `translate(key, lang, params)` |
| I5 | **菜单/命令/错误码也走字典** | label/description 是 TranslationKey，不在注册表写中文 |

---

## 九、搜索规则

| # | 规则 | 说明 |
|---|------|------|
| SR1 | **单一匹配器** | 正文/代码块/源码共用 `searchMatcher`，不再各自实现正则语义 |
| SR2 | **代码块只绘制** | 内嵌 CodeMirror 不解析查询；外层发布命中快照，注册时主动拉取 |
| SR3 | **代码块定位用公开 API** | `posAtDOM` + `editorViewRegistry`，不依赖 `pmViewDesc/getPos` |
| SR4 | **分屏搜索跟随聚焦侧** | 切换焦点清理旧侧并重跑查询，不双栏复制高亮 |
| SR5 | **侧栏文件结果同源** | 当前文件结果由引擎命中生成片段，计数/列表一一对应 |

---

## 十、窗口与偏好规则

| # | 规则 | 说明 |
|---|------|------|
| W1 | **窗口几何归主进程** | 跨窗口拖拽落点用 `screen.getCursorScreenPoint` + 窗口 bounds 判定 |
| W2 | **转移需 ack** | 目标窗口恢复成功回执后源窗口才删除本地 tab |
| W3 | **偏好 single-writer** | 渲染端只发 setOne，主进程写盘并广播 patch |
| W4 | **沉浸模式合并全屏** | F11 是隐藏别名；不要再新增独立“全屏”菜单项 |
| W5 | **菜单为原生菜单** | 主进程 MenuBuilder 构建，不再使用 Vue 自绘 MenuBar |

---

## 十一、ESLint 规则

`.eslintignore` 排除 `node_modules / dist / dist-electron / coverage / release / reference`。
`npm run lint` 以 `--max-warnings 0` 运行，`npm run lint:fix` 才带 `--fix`。

### 11.1 全局：事件总线边界（error）

除实现层 `src/events/eventBus.ts`、`src/adapters/gateways/EventBusGateway.ts` 外，任何模块都必须通过 `IEventBus` 端口访问事件总线：

```javascript
'no-restricted-imports': ['error', {
  paths: [{
    name: '@/events/eventBus',
    message: '请通过 IEventBus / EventBusGateway 访问事件总线，不要直接导入 eventBus'
  }]
}]
```

组件/composable 使用 `useEventBus()`（`src/adapters/composables/useEventBus.ts`，返回端口实现）；`AppEvents` 从 `@shared/types` 引用。

### 11.2 Core 层隔离（error）

`src/core/**/*.ts` 额外禁止导入 `@/stores`、`@/services`、`@/adapters`、`@/composables`、`@infrastructure`、`pinia`、`vue`。
编辑器搜索接口已下沉为 `src/core/domain/ports/services/ISearchService.ts`，由 `src/services/search/types.ts` 以别名 re-export。

### 11.3 明确例外

- `src/infrastructure/di/**` 与 `src/adapters/stores/**`：允许直接导入 Pinia store 作为 Port 实现（架构文档允许）。
- `**/__tests__/**`、`**/*.test.ts`、`**/*.spec.ts`：关闭 `no-restricted-imports`、`no-explicit-any`、`vue/one-component-per-file`。
- `src/components/Sidebar/GlobalSearch.vue`：`vue/no-v-html` 关闭（结果片段已由 `xssSanitizer.escapeHtml` 转义）。
