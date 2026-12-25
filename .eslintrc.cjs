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
    'no-restricted-imports': ['warn', {
      paths: [{
        name: '@/events/eventBus',
        message: '请通过 EventBusGateway 使用事件总线，不要直接导入 eventBus'
      }],
      patterns: [
        { group: ['@/stores/tabs'], message: '请通过 ITabRepository 使用 Tabs 数据' },
        { group: ['@/stores/preferences'], message: '请通过 IPreferencesRepository 使用偏好数据' },
        { group: ['@/stores/search'], message: '请通过 useSearch/useWorkspaceSearch 使用搜索状态' },
      ]
    }]
  },
  overrides: [
    {
      // 核心层必须保持框架无关：只能依赖 Port 接口与实体。
      // 该规则在本层当前 0 违规，因此直接定为 error，防止后续退化。
      files: ['src/core/**/*.ts'],
      rules: {
        'no-restricted-imports': ['error', {
          paths: [{
            name: '@/events/eventBus',
            message: 'core 层不得直接使用事件总线，请通过 IEventBus 端口注入'
          }],
          patterns: [
            { group: ['@/stores', '@/stores/*'], message: 'core 层不得依赖 Vue store，请通过 Repository 端口' },
            { group: ['pinia'], message: 'core 层必须框架无关，不得依赖 Pinia' },
            { group: ['vue'], message: 'core 层必须框架无关，不得依赖 Vue' }
          ]
        }]
      }
    },
    {
      files: ['src/components/**/*.vue'],
      rules: {
        // 组件层仅强制事件总线边界（error）；store 直连遵循全局 warn——
        // store 即共享状态通道是现行架构（见搜索栈设计），不再要求经 context facade。
        'no-restricted-imports': ['error', {
          paths: [{
            name: '@/events/eventBus',
            message: '请通过 EventBusGateway 使用事件总线'
          }]
        }]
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
