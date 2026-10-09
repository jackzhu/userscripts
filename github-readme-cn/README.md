# GitHub README 中文版

> 仓库明明带了中文 README，打开却是英文？进入 GitHub 仓库主页时，脚本自动把英文 README 换成中文版。

安装后无需配置，打开仓库主页即生效。中文版正文上方会显示提示横幅，标明这份中文版来自哪个文件（如 `README.zh-cn.md`）。

## 中文 README 的识别规则

文件名**符合**以下规则即可被识别：`README` 大小写均可，分隔符支持 `.`、`_`、`-`，语言标记为 `zh` / `cn` / `zh-cn` / `zh-hans` / `简体中文`。

例如：

- `README-zh-CN.md` / `README.zh-cn.md`
- `README.zh-Hans.md` / `README.zh-hans.md`
- `README.zh.md` / `README.cn.md`
- `README.zh.CN.md` / `README-zhCN.md`
- `README.简体中文.md`

根目录下的这类文件会直接被识别；放在 `docs/` 等子目录里的，需要默认 README 里有指向它的链接，且链接满足以下**任一**条件：

- 链接指向的**文件名**符合上面的命名规则，如 `[中文](./docs/README-zh.md)`；
- 链接**文本**是中文语言指示词（`中文` / `简体中文` / `中文（简体）` / `Chinese (Simplified)`，须与指示词精确一致、不带其他文字），如 `[Chinese (Simplified)](./docs/cn-readme.md)`——此时文件名不必符合命名规则，但须为 `.md` 文件。

## 效果

| 情况 | 你看到的 |
| --- | --- |
| 仓库根目录有中文 README | 顶部蓝色提示横幅标注文件名，正文区直接显示中文版 |
| 中文 README 在 `docs/` 等子目录 | 同样自动替换为中文版，横幅标注完整路径（如 `docs/README-zh.md`） |
| 仓库没有中文 README | 一切如常，脚本不改变任何东西 |

提示横幅里的文件名是指向对应文件的链接，点击可在新标签打开该文件的 GitHub 页面。

## 兼容性

- **生效页面**：`https://github.com/*/*`（仓库主页；自动排除 dashboard / settings / explore 等非仓库页面）
- **隐私**：仅在 `github.com` 内运行；中文版内容直接从 GitHub 同一个站点抓取，不向任何第三方服务发送数据。

## 故障排查

### 没有换成中文，但仓库确实有中文 README

- 确认文件名符合上方「中文 README 的识别规则」（如 `README.zh-cn.md`）。
- 若中文 README 在子目录，确认默认 README 里有指向它的链接，且链接满足上方任一识别条件（文件名符合命名规则，或链接文本是中文指示词）。
- 以上都没问题时，刷新页面重试；若仍无效，可能是 GitHub 改版导致页面结构变化，脚本需要更新以适配。

### 横幅或中文版短暂消失又恢复

GitHub 页面加载时可能多次重绘内容区，脚本会自动重新替换，正常情况下几秒内即恢复并稳定，无需操作。
