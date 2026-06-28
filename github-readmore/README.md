# GitHub ReadMore

> 看不懂 GitHub 仓库？一键跳转 ZRead / DeepWiki / CodeWiki 让 AI 解读架构与代码，或用 ZDoc 翻译 README。

在 GitHub 仓库页注入一个可拖拽浮动按钮，一键用 AI 工具打开当前仓库。默认使用 ZRead，支持边缘吸附、位置记忆、站点切换；GitHub 站内导航（SPA）时按钮不消失，无需手动刷新。

## 支持的工具

| 站点 | 用途 | URL |
| --- | --- | --- |
| ZRead | AI 解读代码库 | https://zread.ai/ |
| DeepWiki | AI 解读代码库 | https://deepwiki.com/ |
| CodeWiki | AI 解读代码库 | https://codewiki.google/ |
| ZDoc | README 多语言翻译 | https://zdoc.app/zh |

## 使用方法

| 操作 | 效果 |
| --- | --- |
| **点击站点图标**（大图标） | 用选定的工具打开当前仓库 |
| **点击下拉箭头**（小三角） | 展开下拉菜单切换工具，选择项自动记忆 |
| **拖拽按钮** | 自由移动，松手吸附到最近的左右边缘 |

## 兼容性

- **生效页面**：`https://github.com/*/*`（自动排除 dashboard / settings / orgs / features 等非仓库页面）
- **隐私**：不收集任何数据；站点选择与位置仅存浏览器本地

## 故障排查

### 图标加载失败

通常是网络问题。修改 `github-readmore.user.js` 顶部 4 行 `@resource` 的 URL：

```diff
- // @resource     zread_icon    https://t0.gstatic.cn/faviconV2?...
+ // @resource     zread_icon    https://t1.gstatic.cn/faviconV2?...
```

可用子域：`t0` / `t1` / `t2` / `t3`（通常 `t0` 较快，`t2` 较慢）。保存后油猴扩展会自动重新下载。

### 按钮不出现

- 确认当前是仓库页（如 `https://github.com/facebook/react`），非仓库页（如 `/dashboard`）不生效
- 检查油猴扩展与本脚本是否在 github.com 上启用
