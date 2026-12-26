module.exports = {
  root: true,
  env: {
    browser: true,
    es2021: true,
    node: true
  },
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:vue/vue3-recommended'
  ],
  parser: 'vue-eslint-parser',
  parserOptions: {
    parser: '@typescript-eslint/parser',
    ecmaVersion: 'latest',
    sourceType: 'module'
  },
  rules: {
    'no-unused-vars': 'off',
    '@typescript-eslint/no-unused-vars': ['warn', {
      'argsIgnorePattern': '^_',
      'varsIgnorePattern': '^_'
    }],
    'vue/multi-word-component-names': 'off',
    'prefer-const': 'warn',
    'no-console': process.env.NODE_ENV === 'production' ? 'warn' : 'off',
    'vue/no-v-html': 'warn',
    // 事件总线边界：除实现层（EventBusGateway / eventBus）外，一律通过
    // IEventBus 端口访问，防止组件/store 绕过门面直接操作单例。
    'no-restricted-imports': ['error', {
      paths: [{
        name: '@/events/eventBus',
        message: '请通过 IEventBus / EventBusGateway 访问事件总线，不要直接导入 eventBus'
      }]
    }]
  },
  overrides: [
    {
      // Core 必须保持框架无关：只能依赖 Ports、实体与 shared 纯类型。
      files: ['src/core/**/*.ts'],
      rules: {
        'no-restricted-imports': ['error', {
          paths: [{
            name: '@/events/eventBus',
            message: 'core 层不得直接使用事件总线，请通过 IEventBus 端口注入'
          }],
          patterns: [
            { group: ['@/stores', '@/stores/*'], message: 'core 层不得依赖 Vue store，请通过 Repository 端口' },
            { group: ['@/services', '@/services/*'], message: 'core 层不得依赖渲染端服务，请通过 Port 抽象' },
            { group: ['@/adapters', '@/adapters/*'], message: 'core 层不得依赖适配器' },
            { group: ['@/composables', '@/composables/*'], message: 'core 层不得依赖组合式函数' },
            { group: ['@infrastructure', '@infrastructure/*'], message: 'core 层不得依赖 DI/基础设施' },
            { group: ['pinia'], message: 'core 层必须框架无关，不得依赖 Pinia' },
            { group: ['vue'], message: 'core 层必须框架无关，不得依赖 Vue' }
          ]
        }]
      }
    },
    {
      // 事件总线实现本身。
      files: ['src/events/eventBus.ts', 'src/adapters/gateways/EventBusGateway.ts'],
      rules: {
        'no-restricted-imports': 'off'
      }
    },
    {
      // 仓储与 Composition Root 是架构文档明确允许直接使用 Store 的例外。
      files: ['src/adapters/stores/**/*.ts', 'src/infrastructure/di/**/*.ts'],
      rules: {
        'no-restricted-imports': 'off'
      }
    },
    {
      // 测试可以直接操作 store/eventBus，并允许测试内组件与 any。
      files: ['**/__tests__/**/*.{ts,tsx}', '**/*.test.{ts,tsx}', '**/*.spec.{ts,tsx}'],
      rules: {
        'no-restricted-imports': 'off',
        '@typescript-eslint/no-explicit-any': 'off',
        'vue/one-component-per-file': 'off'
      }
    },
    {
      files: ['src/components/Sidebar/GlobalSearch.vue'],
      rules: {
        'vue/no-v-html': 'off'
      }
    }
  ]
}
