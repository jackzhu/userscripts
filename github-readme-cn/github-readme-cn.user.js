// ==UserScript==
// @name               GitHub README CN
// @name:zh-CN         GitHub README 中文版
// @namespace          https://github.com/jackzhu/userscripts
// @version            1.11.4
// @description        Repo ships a Chinese README you never see? Auto-swap it in as the default view on every GitHub repo.
// @description:zh-CN  仓库明明带了中文 README，打开却是英文？进入 GitHub 仓库主页时，脚本自动把英文 README 换成中文版。
// @author             Jack Zhu
// @license            MIT
// @downloadURL        https://raw.githubusercontent.com/jackzhu/userscripts/main/github-readme-cn/github-readme-cn.user.js
// @updateURL          https://raw.githubusercontent.com/jackzhu/userscripts/main/github-readme-cn/github-readme-cn.meta.js
// @homepage           https://github.com/jackzhu/userscripts
// @homepageURL        https://github.com/jackzhu/userscripts
// @match              https://github.com/*/*
// @noframes
// @run-at             document-idle
// @icon               https://github.githubassets.com/favicons/favicon.svg
// @grant              none
// ==/UserScript==

(function () {
  'use strict';

  // ===========================================================================
  // config —— 常量
  // ===========================================================================
  // 中文 README 文件名匹配：readme.zh-cn.md / README-zh_CN.md / README-zhCN.md /
  // readme.cn.md / readme.zh-hans.md / readme.简体中文.md 等。分隔符允许 . _ - 三种，zh 与
  // cn 之间可加分隔符也可不加（zhCN / zh-cn）。排除繁体（zh-tw、zh-hant）。命中的文件名
  // 用于 Banner 展示，故用白名单正则而非宽松匹配，避免任意文件名被注入 UI。
  // 文件名之外的另一识别维度（链接可见文本）见下方 CN_LINK_TEXTS。
  const CN_README_REGEX = /^readme[._-](zh[._-]?cn|zh|cn|zh-hans|简体中文)\.md$/i;
  // 中文 README 链接的可见文本白名单：语言切换链接写作 [Chinese (Simplified)](./docs/xxx.md)
  // 时，被指向的文件名可能不带语言标记（如 docs/cn-readme.md），走不了 CN_README_REGEX，
  // 靠链接文本识别。判定前规范化（去首尾空白、折叠连续空白、转小写）后须与白名单项精确
  // 相等——精确匹配而非子串包含，避免整句文本（如 "Read the Chinese translation"）误命中。
  // 不含单独的 Chinese（可能指繁体）；含全角括号变体「中文（简体）」。
  const CN_LINK_TEXTS = new Set(['中文', '简体中文', '中文（简体）', 'chinese (simplified)']);
  function isChineseLinkText(text) {
    return CN_LINK_TEXTS.has(text.trim().toLowerCase().replace(/\s+/g, ' '));
  }
  const RETRY_MS = 800;
  // 轮询上限：MutationObserver 作为慢加载兜底（README 一出现即触发），无需靠长轮询
  // 硬等；8s 足以覆盖 GitHub 慢加载，超出仍未出现视为无 README。
  const MAX_RETRIES = 10;
  // observer 防抖：GitHub 重页面 mutation 极高频，防抖把连续变化合并为停顿后的一次
  // 查询（见 lifecycle.scheduleRun），避免每次 childList 变化都跑 querySelector。
  const OBSERVE_DEBOUNCE_MS = 500;
  const REPLACED_ATTR = 'data-cn-replaced';
  const BANNER_SVG =
    '<svg aria-hidden="true" height="16" viewBox="0 0 16 16" width="16" fill="currentColor">' +
    '<path d="M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8Zm8-6.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM6.5 7.75A.75.75 0 0 1 7.25 7h1a.75.75 0 0 1 .75.75v2.75h.25a.75.75 0 0 1 0 1.5h-2a.75.75 0 0 1 0-1.5h.25v-2h-.25a.75.75 0 0 1-.75-.75ZM8 6a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z"/></svg>';

  // ===========================================================================
  // repo —— 仓库页判定（纯函数）
  // REPO_PATH_RE 为单一解析来源：parse() 与 isReadmeVisible() 共用它，避免各写一遍
  // 正则导致的不一致。GitHub 顶层保留路径（双段形态可能被误判为 owner/repo 的非
  // 仓库页）才需列入 RESERVED_OWNERS，单段页面（/login、/about）正则本就不匹配。
  // ===========================================================================
  const RESERVED_OWNERS = new Set([
    'dashboard', 'settings', 'issues', 'pulls', 'repos', 'projects', 'discussions',
    'codespaces', 'copilot', 'explore', 'marketplace', 'mcp', 'stars', 'features',
    'enterprise', 'security', 'team', 'solutions', 'resources', 'customer-stories',
    'open-source', 'sponsors', 'orgs', 'organizations', 'notifications', 'search',
    'account', 'apps', 'showcases', 'trending', 'collections', 'pricing', 'new',
    'sessions', 'topics', 'trust-center', 'partners',
  ]);
  // 捕获组：1=owner，2=repoName（最小匹配，不含尾随路径），3=owner/repo 之后的剩余路径。
  const REPO_PATH_RE = /^\/([^/]+)\/([^/]+?)(?:\/(.*))?$/;

  const repo = {
    // 解析当前路径。返回 { owner, repoName, rest } 或 null（非仓库页：@ 用户页、保留路径）。
    parse() {
      const m = REPO_PATH_RE.exec(window.location.pathname);
      if (!m) return null;
      const owner = m[1];
      const repoName = m[2].replace(/\.git$/, '');
      if (owner.startsWith('@')) return null;
      if (RESERVED_OWNERS.has(owner.toLowerCase())) return null;
      return { owner, repoName, rest: m[3] || '' };
    },
    // README 可见页：仓库根、?tab=readme-ov-file、tree/<ref>（文件树根）。其余路径
    // （blob/、blame/、commits/ 等）不在主页 README 区域，无需替换。复用 parse() 的
    // 解析结果（含 RESERVED_OWNERS 检查），保证两处判定走同一路径、语义一致。
    isReadmeVisible() {
      const info = this.parse();
      if (!info) return false;
      const { rest } = info;
      return !rest
        || window.location.search.includes('tab=readme-ov-file')
        || /^tree\/[^/]+/.test(rest);
    },
  };

  // ===========================================================================
  // dom —— 容器定位与构建
  // ===========================================================================
  const dom = {
    // 定位 README 外层容器。GitHub 已改版为裸 article.markdown-body（旧的 div#readme /
    // [data-testid=readme] 等包裹层已不存在），entry-content 进一步区分 README 正文
    // 区块（排除页面其它 markdown-body，如 wiki、issue 描述）。返回的即承载渲染正文的
    // 元素本身（其内部无嵌套 .markdown-body），直接用作替换/隐藏目标。
    findReadmeContainer() {
      return document.querySelector('article.markdown-body.entry-content')
        || document.querySelector('article.markdown-body')
        || null;
    },

    // 在当前页找中文 README 链接。扫所有 blob 文件链接（根目录文件列表 + 正文里指向
    // 子目录中文文档的语言切换链接，如 [中文](./docs/README-zh.md)——GitHub 渲染时把
    // 相对链接规范为绝对 blob 路径，a[href^=blob] 能一并扫到）。两条命中路径任一即用作
    // fetch 目标（按 basename 去重）：
    //   1. 文件名：basename 由 CN_README_REGEX 白名单校验；
    //   2. 链接文本：isChineseLinkText 白名单校验（覆盖 [Chinese (Simplified)] 指向非
    //      规范命名文件的情况），且 basename 须以 .md 结尾，避免文本命中的链接指向图片等
    //      非 markdown 资源。
    findChineseReadmeLink(owner, repoName) {
      const blob = `/${owner}/${repoName}/blob/`;
      // href 前缀匹配须加 i（大小写不敏感）标志：地址栏 owner/repo 的大小写可能不同于
      // 仓库规范名（GitHub 对大小写不符的仓库 URL 不重定向，pathname 保持输入原样，如
      // /sillytavern/SillyTavern），而页面内 blob 链接的 href 按 GitHub 规范名渲染
      // （/SillyTavern/SillyTavern/blob/...）——区分大小写的匹配会扫到 0 个链接而静默放弃。
      // 后续 fetch/横幅均取自链接的真实 href，不受此匹配方式影响。
      const links = document.querySelectorAll(`a[href^="${blob}" i]`);

      const seen = new Set();
      for (const link of links) {
        const href = link.getAttribute('href') || '';
        const basename = href.split('/').pop();
        const nameHit = CN_README_REGEX.test(basename);
        const textHit = /\.md$/i.test(basename) && isChineseLinkText(link.textContent || '');
        if ((nameHit || textHit) && !seen.has(basename)) {
          seen.add(basename);
          const url = href.startsWith('http') ? href : `https://github.com${href}`;
          // 从 blob URL 提取 ref 之后的文件相对路径（如 docs/README-zh.md），用于横幅展示；
          // 根目录文件则为 basename（如 README.zh-cn.md）。提取失败回退 basename。
          const afterBlob = url.split('/blob/')[1] || '';
          const slash = afterBlob.indexOf('/');
          const filepath = slash >= 0 ? afterBlob.slice(slash + 1) : basename;
          return { filepath, blobUrl: url };
        }
      }
      return null;
    },

    // 拉取 blob 页并提取已渲染的 markdown-body innerHTML。
    async fetchRenderedContent(blobUrl) {
      try {
        const resp = await fetch(blobUrl);
        if (!resp.ok) return null;
        const doc = new DOMParser().parseFromString(await resp.text(), 'text/html');
        // blob 页保留 .repository-content 外层，其下 .markdown-body 即渲染正文；
        // 退一步用裸 article.markdown-body 兜底。
        const rendered = doc.querySelector('.repository-content .markdown-body')
          || doc.querySelector('article.markdown-body');
        if (!rendered) return null;
        return rendered.innerHTML;
      } catch (e) {
        return null;
      }
    },

    // 构建提示横幅。文件名带子目录前缀（如 docs/README-zh.md），并做成指向对应
    // blob 文件页的链接。动态内容走 DOM API（textContent / href 赋值）防注入；
    // SVG 为无插值常量，可安全 innerHTML。
    createBanner(filepath, blobUrl) {
      const el = document.createElement('div');
      el.style.cssText = [
        'display:flex;align-items:center;gap:8px;background:#ddf4ff',
        'border:1px solid #54aeff;border-radius:6px;padding:8px 16px',
        'margin-bottom:16px;font-size:13px;color:#0969da;line-height:1.5',
      ].join(';');
      const icon = document.createElement('span');
      icon.innerHTML = BANNER_SVG; // 无插值的常量字符串
      // SVG 是 inline 元素，默认 baseline 对齐会导致圆点视觉偏上；改 block 消除该偏移，
      // 由外层 flex 容器的 align-items:center 接管垂直居中。
      icon.querySelector('svg').style.display = 'block';
      const text = document.createElement('span');
      text.append('已自动切换到中文版本（');
      const link = document.createElement('a');
      link.href = blobUrl; // 同源 GitHub blob 页 URL
      link.textContent = filepath; // 来自页面路径，textContent 杜绝注入
      link.target = '_blank';
      link.rel = 'noopener noreferrer'; // 新标签无法经 opener 操纵本页
      link.style.cssText = 'background:rgba(9,105,217,0.12);padding:1px 6px;border-radius:4px;font-size:12px';
      text.append(link, '）');
      el.append(icon, text);
      return el;
    },
  };

  // ===========================================================================
  // state —— 单次替换会话内的状态与导航 token（竞态防护）
  // navToken：每次 SPA 导航自增。replaceReadme 捕获进入时的 token，在每个 await 后
  // 校验——若期间又发生导航（token 变了），当前这一轮作废并丢弃结果，防止旧页面
  // 的 fetch 闭包用陈旧 owner/repo 替换到新页的 README（串页 bug）。
  // ===========================================================================
  const state = {
    navToken: 0,
    running: false, // 仅对「当前 token」有效；陈旧的 finally 不会覆盖新页状态
    lastPath: '', // popstate 去重，避免 hash/无路径变化的 popstate 触发多余重置
    cache: { key: null, filepath: null, html: null }, // 复用已抓取的中文 README，重渲染后跳过 fetch
  };

  // 等待 fn 返回真值，带超时。循环内校验 token：导航发生时立即退出，不再硬等到超时。
  async function waitFor(fn, token, timeout = MAX_RETRIES * RETRY_MS) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (state.navToken !== token) return null; // 已导航到别处，本轮作废
      const r = fn();
      if (r) return r;
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    }
    return fn() || null;
  }

  // 替换当前页 README 为中文版本。token 为进入时的导航令牌，异步过程中校验。
  async function replaceReadme(token) {
    if (!repo.isReadmeVisible()) return;
    const info = repo.parse();
    if (!info) return;
    const { owner, repoName } = info;

    const readmeEl = await waitFor(() => dom.findReadmeContainer(), token);
    if (state.navToken !== token) return; // 等待期间已导航，丢弃
    if (!readmeEl) return;

    // 已替换过：本页无需再动。注意：不在此 disconnect observer —— GitHub 的 React/Turbo
    // 常在首次渲染后二次重渲染 README 区，会销毁我们的注入容器并让英文 README 回潮。
    // observer 保持监听，检测到容器丢失即自动重替换，避免「中文一闪而过 / 仍是英文」。
    if (readmeEl.hasAttribute(REPLACED_ATTR)) return;

    // 扫描中文 README 链接：覆盖根目录文件，以及正文里指向子目录中文文档的语言切换
    // 链接（如 [中文](./docs/README-zh.md)，或链接文本为 Chinese (Simplified) 等中文
    // 指示词的链接）——GitHub 渲染时会把相对链接规范为绝对 blob 路径
    // /owner/repo/blob/<ref>/path/xxx.md，故 a[href^=blob] 能一并扫到。
    const target = dom.findChineseReadmeLink(owner, repoName);
    if (!target) return;

    // 命中后缓存渲染结果（以 owner/repo 为 key）：GitHub 二次重渲染 README 时，observer
    // 触发的重替换直接走缓存，跳过网络请求——既快（无二次闪烁）又省一次 fetch。
    const cacheKey = `${owner}/${repoName}`;
    let html;
    if (state.cache.key === cacheKey && state.cache.filepath === target.filepath) {
      html = state.cache.html;
    } else {
      html = await dom.fetchRenderedContent(target.blobUrl);
      if (state.navToken !== token) return; // fetch 期间已导航，丢弃（核心防串页）
      if (!html) return;
      state.cache = { key: cacheKey, filepath: target.filepath, html };
    }

    // 异步期间 README 容器可能已被 React 重渲染移除；挂载前确认仍挂在文档上。
    if (!readmeEl.isConnected) return;
    readmeEl.setAttribute(REPLACED_ATTR, '1');

    // 隐藏原 article 并插入新容器，避免被 Turbo/React 覆盖。
    const container = document.createElement('div');
    container.setAttribute('data-cn-container', '');
    container.style.cssText = 'display:block;width:100%;';
    container.appendChild(dom.createBanner(target.filepath, target.blobUrl));
    const content = document.createElement('div');
    content.className = 'markdown-body entry-content container-lg';
    // html 为 GitHub 同源 blob 页的已渲染产物（GitHub 自带 HTML sanitizer），可信，直接注入。
    content.innerHTML = html;
    container.appendChild(content);

    readmeEl.style.display = 'none';
    readmeEl.parentNode.insertBefore(container, readmeEl.nextSibling);

    // 不 disconnect observer：见上方 REPLACED_ATTR 注释，需其值守 README 二次重渲染。
  }

  // 启动一轮替换：仅当当前 token 未在跑时进入，跑完按 token 复位 running。
  function safeRun() {
    const token = state.navToken;
    if (state.running) return;
    state.running = true;
    replaceReadme(token).finally(() => {
      // 仅当仍是本 token 时复位；否则已被新导航接管，不动 running。
      if (state.navToken === token) state.running = false;
    });
  }

  // ===========================================================================
  // lifecycle —— SPA 导航跟随 + 全程单实例 MutationObserver
  // observer 监听 body 子树（@run-at document-idle 时 body 已就绪），整个生命周期只
  // 创建一次，不随导航销毁重建——body 在 SPA 导航中持久存在。导航防陈旧靠 navToken
  // （在 replaceReadme 各 await 后校验），无需靠重建 observer 实现。
  // ===========================================================================
  const lifecycle = {
    _observer: null,
    _debounce: null,

    // 判定是否需要触发一轮替换。延迟到 debounce 内调用，避免在高频 mutation 回调里
    // 重复跑 querySelector。
    needsReplace() {
      const readme = document.querySelector('article.markdown-body');
      if (!readme) return false;
      const ours = document.querySelector('[data-cn-container]');
      // 触发条件（满足任一）：
      //  1. oursGone：我们注入的容器被 GitHub 二次重渲染移除（中文一闪而过的主因）。
      //  2. extraReadme：页面存在多个 article.markdown-body —— GitHub 重渲染时若只换掉
      //     原文 article 却留下我们的容器，会出现「中文容器 + 新英文 article」并显。
      //     这是无法可靠复现的场景下的保守加固；即便误判，replaceReadme 内有
      //     REPLACED_ATTR 去重 + token 校验，只是多跑一次幂等替换，不产生错误状态。
      const oursGone = !ours;
      const extraReadme = document.querySelectorAll('article.markdown-body').length > 1;
      return oursGone || extraReadme;
    },

    scheduleRun() {
      // 排队合并高频 mutation。判定查询推迟到 timer 内执行（见下方箭头函数），避免
      // 在每个 mutation 回调里重复 querySelector。
      if (this._debounce) clearTimeout(this._debounce);
      this._debounce = setTimeout(() => {
        this._debounce = null;
        // 再核一次 needsReplace：可能期间已被 safeRun 处理或导航离开。
        if (!this.needsReplace()) return;
        safeRun();
      }, OBSERVE_DEBOUNCE_MS);
    },

    startObserver() {
      this._observer = new MutationObserver((mutations) => {
        if (state.running) return;
        // 廉价筛查：本批若无 childList 变化（如纯 attribute 变更），不可能影响 README
        // 容器存在性，直接短路，避免无谓的 debounce 排队。
        if (!mutations.some((m) => m.type === 'childList')) return;
        this.scheduleRun();
      });
      // @run-at document-idle 时 body 已就绪；监听 body 子树（README 区在 body 内，
      // 范围比 documentElement 小、噪音少）。observer 全程只建一次；querySelector 推迟
      // 到 debounce 内执行，高频 mutation 下每 OBSERVE_DEBOUNCE_MS 最多查询一次。
      if (!document.body) return; // 防御：理论上 idle 时 body 已就绪
      this._observer.observe(document.body, { childList: true, subtree: true });
    },
  };

  // 新导航：token 自增使所有在途旧轮作废；running 复位；触发一轮替换。
  // 注意：不 disconnect/rebuild observer（body 持久存在，靠 token 防陈旧即可）。
  function onNavigate() {
    state.navToken += 1;
    state.running = false;
    safeRun();
  }

  // 挂钩 SPA 导航事件（在首次 turbo:load fire 之前注册即可，document-idle 满足）。
  document.addEventListener('turbo:load', () => onNavigate());
  document.addEventListener('turbo:render', () => onNavigate());
  document.addEventListener('pjax:end', () => onNavigate());
  window.addEventListener('popstate', () => {
    const path = window.location.pathname;
    if (path !== state.lastPath) {
      state.lastPath = path;
      onNavigate();
    }
  });

  // 启动：建一次 observer（document-idle 时 body 已就绪），再跑首轮替换。
  lifecycle.startObserver();
  onNavigate();
})();
