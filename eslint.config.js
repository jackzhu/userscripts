import userscripts from 'eslint-plugin-userscripts';

// 插件 flat config 用法（见其 README）：展开 configs.recommended.rules 启用
// 推荐规则集，再按本项目需要覆盖不适配项。下方 rules 中的注释说明每处覆盖的原因。
export default [
  {
    files: ['**/*.user.js'],
    plugins: { userscripts },
    languageOptions: {
      // 油猴脚本是注入执行的脚本（IIFE），非 ES module；'use strict' 在此有意义
      sourceType: 'script',
    },
    settings: {
      // 目标油猴扩展及版本，供 compat-grant / compat-headers 判断 API 兼容性。
      // 以 Tampermonkey 为基准（'*' 表示任意版本均兼容，按需收窄）。
      userscriptVersions: {
        tampermonkey: '*',
      },
    },
    rules: {
      ...userscripts.configs.recommended.rules,
      // recommended 之外显式启用 / 覆盖的规则：
      // 设了 userscriptVersions 后，compat 规则才能据目标扩展判断 GM_* 兼容性，故启用。
      'userscripts/compat-grant': 'error',
      'userscripts/compat-headers': 'error',
      // 油猴脚本以 IIFE 包裹，顶层 'use strict' 合理，不强加全局模式
      strict: ['error', 'safe'],
    },
  },
];
