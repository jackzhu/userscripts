// ==UserScript==
// @name               GitHub ReadMore
// @name:zh-CN         GitHub 阅读更多
// @namespace          https://github.com/jackzhu/userscripts
// @version            2.2.1
// @description        Can't understand a GitHub repo? One-click jump to ZRead / DeepWiki / CodeWiki to break down its architecture, or use ZDoc to translate the README.
// @description:zh-CN  看不懂 GitHub 仓库？一键跳转 ZRead / DeepWiki / CodeWiki 让 AI 拆解架构，或用 ZDoc 翻译 README。
// @author             Jack Zhu
// @license            MIT
// @downloadURL        https://raw.githubusercontent.com/jackzhu/userscripts/main/github-readmore/github-readmore.user.js
// @updateURL          https://raw.githubusercontent.com/jackzhu/userscripts/main/github-readmore/github-readmore.meta.js
// @homepage           https://github.com/jackzhu/userscripts
// @homepageURL        https://github.com/jackzhu/userscripts
// @match              https://github.com/*/*
// @noframes
// @run-at             document-idle
// @icon               https://github.githubassets.com/favicons/favicon.svg
// @grant              GM_getResourceURL
// @grant              GM_getValue
// @grant              GM_setValue
// @resource           zread_icon    https://t0.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://zread.ai&size=32
// @resource           deepwiki_icon https://t0.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://deepwiki.com&size=32
// @resource           codewiki_icon https://t0.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://codewiki.google&size=32
// @resource           zdoc_icon     https://t0.gstatic.cn/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://zdoc.app&size=32
// ==/UserScript==
