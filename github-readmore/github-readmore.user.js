// ==UserScript==
// @name               GitHub ReadMore
// @name:zh-CN         GitHub 阅读更多
// @namespace          https://github.com/jackzhu/userscripts
// @version            2.2.2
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

(function () {
  'use strict';

  // ===========================================================================
  // config —— 常量与站点配置
  // ===========================================================================
  const STORAGE_SITE = 'ghrm.site'; // GM 键：当前选中的站点
  const STORAGE_POS = 'ghrm.pos'; // GM 键：按钮位置（吸附侧 + 垂直比例）
  const EDGE_PADDING = 10; // 按钮与视口边缘的安全间距（px）
  const SNAP_PADDING = 0; // 贴边时距视口边的距离
  const DRAG_THRESHOLD = 5; // 判定拖动启动的位移阈值（px），小于则视为点击
  // 贴边动画兜底计时（ms）：存盘主靠 transitionend 触发，此值仅在动画被打断、
  // transitionend 不 fire 时兜底，故略大于 .snap 的 transition(0.25s)。
  const SNAP_ANIM_MS = 260;

  // 4 个跳转站点（顺序即下拉顺序）。url 须带尾斜杠（拼接时直接 + owner/repo）。
  // 约定：每个 siteId 须在元数据头声明对应的 @resource <siteId>_icon。
  const sites = {
    zread: { name: 'ZRead', url: 'https://zread.ai/' },
    deepwiki: { name: 'DeepWiki', url: 'https://deepwiki.com/' },
    codewiki: { name: 'CodeWiki', url: 'https://codewiki.google/' },
    zdoc: { name: 'ZDoc', url: 'https://zdoc.app/zh/' },
  };
  const siteIds = Object.keys(sites);
  // 统一注入 icon，避免逐项重复。
  for (const id of siteIds) {
    sites[id].icon = GM_getResourceURL(`${id}_icon`);
  }
  const DEFAULT_SITE = 'zread';

  // ===========================================================================
  // viewport —— 视口尺寸单一来源
  // 水平用 clientWidth（排除竖向滚动条，避免按钮被遮挡）；垂直用 innerHeight（无横向滚动条）。
  // clientWidth 为 0/负时（文档未布局、怪异模式）回退 innerWidth，否则下游定位会算出负坐标。
  // ===========================================================================
  const viewport = {
    w() {
      return document.documentElement.clientWidth || window.innerWidth;
    },
    h() {
      return window.innerHeight;
    },
  };

  // ===========================================================================
  // repo —— 仓库页判定（纯函数）
  // GitHub 顶层保留路径：以「双段形态」出现、可能被正则误判为 owner/repo 的非仓库路径
  // 才需列入。注意：列入的是前缀，正则匹配 <prefix>/，故 /login、/login/oauth/authorize
  // 等登录相关子路径均会被排除（单段 /login 虽正则本就不匹配，但其次级页面会误匹配）。
  // 捕获组 1 = owner/repo，供 openSite 拼接目标 URL。
  // ===========================================================================
  const RESERVED_PATHS = [
    'dashboard', 'settings', 'issues', 'pulls', 'repos', 'projects', 'discussions',
    'codespaces', 'copilot', 'explore', 'marketplace', 'mcp', 'stars', 'features',
    'enterprise', 'security', 'team', 'solutions', 'resources', 'customer-stories',
    'open-source', 'sponsors', 'orgs', 'trust-center', 'partners', 'topics',
    'trending', 'collections', 'pricing', 'new', 'sessions', 'login',
  ];
  // 捕获组 1 = owner/repo（不含 query/hash）。对 pathname 而非 href 匹配，
  // 避免 ?tab=... 或 #anchor 被并入 repoPath，拼出错误的跳转 URL。
  const REPO_PAGE_RE = new RegExp(`^/(?!${RESERVED_PATHS.join('|')}/)([^/]+/[^/]+)(/|$)`);

  const repo = {
    // 解析当前路径的 owner/repo；非仓库页（含保留路径）返回 null。
    getOwnerRepo() {
      return (REPO_PAGE_RE.exec(window.location.pathname) || [])[1] || null;
    },
    isRepoPage() {
      return this.getOwnerRepo() !== null;
    },
  };

  // ===========================================================================
  // store —— GM 存储封装
  // site 走懒加载缓存：脚本注入到非仓库页（init 直接 return）时不触发无谓的 GM_getValue。
  // position 不缓存：每次 loadPosition 直接读 GM（仅在创建按钮/校准时调用，频率低）。
  // ===========================================================================
  const store = {
    _cachedSite: undefined,

    getSite() {
      if (this._cachedSite === undefined) {
        const stored = GM_getValue(STORAGE_SITE, DEFAULT_SITE);
        this._cachedSite = sites[stored] ? stored : DEFAULT_SITE;
      }
      return this._cachedSite;
    },
    // 校验有效性后写缓存并持久化（改值即存盘）
    setSite(siteId) {
      if (!sites[siteId]) return;
      this._cachedSite = siteId;
      GM_setValue(STORAGE_SITE, siteId);
    },

    // 位置：{ side:'left'|'right', y:<垂直比例> }。y = top / innerHeight，跨分辨率复用。
    // 校验失败（缺字段/类型错）视为无存储，回退默认。
    loadPosition() {
      const p = GM_getValue(STORAGE_POS, null);
      if (p && (p.side === 'left' || p.side === 'right') && typeof p.y === 'number') return p;
      return null;
    },
    savePosition(side, y) {
      GM_setValue(STORAGE_POS, { side, y });
    },
  };

  // ===========================================================================
  // position —— 位置计算纯函数
  // 水平坐标由吸附侧唯一决定（贴边），无需存储 left；垂直用比例防分辨率切换后超出视口。
  // ===========================================================================
  const position = {
    // 垂直安全区夹取：[EDGE_PADDING, 视口高 - 按钮高 - EDGE_PADDING]
    clampTop(top, h) {
      return Math.max(EDGE_PADDING, Math.min(top, viewport.h() - h - EDGE_PADDING));
    },
    // 通用视口边界夹取（水平 + 垂直），拖拽期间保证按钮不越可视区域
    clamp(left, top, w, h) {
      return {
        left: Math.max(EDGE_PADDING, Math.min(left, viewport.w() - w - EDGE_PADDING)),
        top: this.clampTop(top, h),
      };
    },
    // 按吸附侧计算贴边 left：snapped-left → 贴左(SNAP_PADDING)，否则 → 贴右
    snapLeft(side, w) {
      return side === 'left' ? SNAP_PADDING : viewport.w() - w - SNAP_PADDING;
    },
    // 吸附侧判定（单一来源）：按钮中心是否在视口中线左侧。
    // 拖拽实时预览与松手吸附都调它，从结构上保证两处永远一致，杜绝基准不一致 bug。
    computeSide(rect) {
      return rect.left + rect.width / 2 < viewport.w() / 2 ? 'left' : 'right';
    },
  };

  // ===========================================================================
  // dom —— DOM 构建与样式注入
  // ===========================================================================
  const dom = {
    // 样式注入（幂等）：SPA 重建会再次调用，靠 id 检查避免重复注入 <style>。
    injectStyle() {
      if (document.getElementById('ghrm-style')) return;
      const style = document.createElement('style');
      style.id = 'ghrm-style';
      style.textContent = `
        #ghrm-float {
          position: fixed; z-index: 10000;
          display: flex; align-items: stretch;
          background: #ffffff; border: 1px solid #e1e4e8; border-radius: 10px;
          /* 默认贴右：右圆角置零 */
          border-top-right-radius: 0; border-bottom-right-radius: 0;
          box-shadow: 0 2px 6px rgba(0,0,0,0.15);
          overflow: hidden;
          transition: box-shadow 0.2s, transform 0.2s;
          user-select: none; touch-action: none;
        }
        #ghrm-float:hover { box-shadow: 0 4px 10px rgba(0,0,0,0.2); transform: translateY(-2px); }
        #ghrm-float.dragging {
          transition: none; cursor: grabbing;
          box-shadow: 0 6px 14px rgba(0,0,0,0.25); transform: none;
        }
        #ghrm-float.snap { transition: left 0.25s ease, top 0.25s ease; }
        /* 贴左时翻转：左圆角置零，用 row-reverse 把箭头移到容器左侧（贴视口边），分隔线随之改到右侧 */
        #ghrm-float.snapped-left {
          border-top-left-radius: 0; border-bottom-left-radius: 0;
          border-top-right-radius: 10px; border-bottom-right-radius: 10px;
          flex-direction: row-reverse;
        }
        #ghrm-float.snapped-left #ghrm-arrow {
          border-left: none; border-right: 1px solid #e1e4e8;
        }
        #ghrm-main {
          width: 40px; height: 40px;
          cursor: pointer; padding: 0; border: none;
          background: transparent no-repeat center / 26px 26px;
        }
        #ghrm-arrow {
          width: 22px; height: 40px;
          cursor: pointer; padding: 0; border: none;
          border-left: 1px solid #e1e4e8;
          background: transparent no-repeat center / 10px 10px;
        }
        #ghrm-arrow:hover { background-color: #f6f8fa; }
        #ghrm-dropdown {
          position: fixed; min-width: 200px;
          background: #ffffff; border: 1px solid #d0d7de; border-radius: 8px;
          box-shadow: 0 4px 12px rgba(0,0,0,0.15);
          display: none; flex-direction: column; overflow: hidden;
          z-index: 10001;
        }
        #ghrm-dropdown.open { display: flex; }
        #ghrm-dropdown .item {
          display: flex; align-items: center; gap: 10px;
          padding: 10px 12px; cursor: pointer; pointer-events: auto;
        }
        #ghrm-dropdown .item * { pointer-events: none; }
        #ghrm-dropdown .item:hover { background: #f6f8fa; }
        #ghrm-dropdown .item img {
          width: 16px; height: 16px; border-radius: 2px; padding: 1px;
          background: #fff; display: block;
        }
        #ghrm-dropdown .item .name { flex: 1; font-size: 14px; color: #24292f; }
        #ghrm-dropdown .item .mark {
          width: 15px; text-align: center; color: #0969da;
          font-weight: 700; visibility: hidden;
        }
        #ghrm-dropdown .item.selected .mark { visibility: visible; }
      `;
      document.head.appendChild(style);
    },

    // 构建悬浮按钮 + 下拉，返回 { container, mainButton, arrow, dropdown }
    createElements() {
      const container = document.createElement('div');
      container.id = 'ghrm-float';

      const mainButton = document.createElement('button');
      mainButton.id = 'ghrm-main';
      mainButton.type = 'button';

      const arrow = document.createElement('button');
      arrow.id = 'ghrm-arrow';
      arrow.type = 'button';
      arrow.title = '切换代码库解释网站';
      const ARROW_SVG_B64 = btoa(
        '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 10 10"><path fill="#24292f" d="M5 6L2 3h6z"/></svg>',
      );
      arrow.style.backgroundImage = `url("data:image/svg+xml;base64,${ARROW_SVG_B64}")`;

      const dropdown = document.createElement('div');
      dropdown.id = 'ghrm-dropdown';

      container.append(mainButton, arrow);
      document.body.append(container, dropdown);
      return { container, mainButton, arrow, dropdown };
    },

    // 移除悬浮按钮 + 下拉（离开仓库页时清理残留）
    removeAll() {
      document.getElementById('ghrm-float')?.remove();
      document.getElementById('ghrm-dropdown')?.remove();
    },
  };

  // ===========================================================================
  // 按钮实例：一次仓库页会话内的 UI 状态与交互（拖拽 / 吸附 / 下拉 / 跳转）。
  // ===========================================================================
  const ui = {
    el: null, // { container, mainButton, arrow, dropdown }
    dragState: null, // 拖拽进行中的状态，null 表示未拖拽
    _suppressClick: false, // 拖拽收尾置 true，吞掉紧随其后的 click 后复位
    _resizeTimer: null, // resize 防抖计时器

    init() {
      dom.injectStyle();
      this.el = dom.createElements();
      this.renderMain();
      this.renderDropdown();
      this.bindEvents();
      this.applyInitialPosition();
      // 双 rAF：首次定位可能在 GitHub 布局稳定前（图标资源未就绪致尺寸偏差），
      // 等下一帧布局完成后用真实尺寸 reposition 校准（只校准、不重判吸附侧、不写存储）。
      requestAnimationFrame(() => requestAnimationFrame(() => this.reposition()));
    },

    // 清理：移除 document/window 级监听器 + 清 timer + 复位标志。
    // 必须移除监听器：否则离开仓库页后（el 已置 null）遗留的 click/resize 闭包访问 this.el 会抛错，
    // 且每次 destroy→init 循环会线性累积监听器。
    destroy() {
      document.removeEventListener('click', this._onDocClick);
      window.removeEventListener('resize', this._onResize);
      document.removeEventListener('pointermove', this._onPointerMove);
      document.removeEventListener('pointerup', this._onPointerUp);
      document.removeEventListener('pointercancel', this._onPointerUp);
      if (this._snapSaveTimer) {
        clearTimeout(this._snapSaveTimer);
        this._snapSaveTimer = null;
      }
      if (this._resizeTimer) {
        clearTimeout(this._resizeTimer);
        this._resizeTimer = null;
      }
      this._suppressClick = false;
      this.dragState = null;
      this.el = null;
    },

    // —— 主按钮渲染 ——
    renderMain() {
      const site = sites[store.getSite()];
      this.el.mainButton.style.backgroundImage = `url("${site.icon}")`;
      this.el.mainButton.title = `在 ${site.name} 中查看`;
    },

    // —— 下拉渲染（一次性构建，选中态靠 toggle 类切换，不重建 DOM / 不重绑监听） ——
    renderDropdown() {
      const { dropdown } = this.el;
      dropdown.replaceChildren();
      for (const siteId of siteIds) {
        const site = sites[siteId];
        const item = document.createElement('div');
        item.className = `item${siteId === store.getSite() ? ' selected' : ''}`;
        item.dataset.siteId = siteId;

        const img = document.createElement('img');
        img.src = site.icon;
        img.alt = site.name;

        const name = document.createElement('span');
        name.className = 'name';
        name.textContent = site.name;

        const mark = document.createElement('span');
        mark.className = 'mark';
        mark.textContent = '✓';

        item.append(img, name, mark);
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          store.setSite(siteId);
          this.renderMain();
          this.updateDropdownSelection();
          this.closeDropdown();
        });
        dropdown.appendChild(item);
      }
    },
    updateDropdownSelection() {
      const current = store.getSite();
      this.el.dropdown.querySelectorAll('.item').forEach((el) => {
        el.classList.toggle('selected', el.dataset.siteId === current);
      });
    },

    // —— 下拉开关 + 定位 ——
    openDropdown() {
      const { container, dropdown } = this.el;
      const rect = container.getBoundingClientRect();
      const gap = 4;
      // 测量技巧：display:none 时 offsetHeight=0，故先移出视口 + visibility:hidden 显示，
      // 读取真实尺寸后再定位，最后可见。全程不可见，无闪烁。
      dropdown.style.visibility = 'hidden';
      dropdown.style.left = '-9999px';
      dropdown.style.right = 'auto';
      dropdown.style.top = '-9999px';
      dropdown.style.bottom = 'auto';
      dropdown.classList.add('open');
      const dw = dropdown.offsetWidth;
      const dh = dropdown.offsetHeight;
      const vw = viewport.w();

      // 水平：按钮左/右半侧空间对比，朝空间大的一侧展开并对齐
      const toLeft = rect.left < vw - rect.right;
      if (toLeft) {
        const left = Math.min(rect.left, vw - dw - EDGE_PADDING);
        dropdown.style.left = `${Math.max(EDGE_PADDING, left)}px`;
        dropdown.style.right = 'auto';
      } else {
        dropdown.style.right = `${Math.max(EDGE_PADDING, vw - rect.right)}px`;
        dropdown.style.left = 'auto';
      }
      // 垂直：优先向下展开，下方放不下再向上
      if (rect.bottom + gap + dh <= viewport.h() - EDGE_PADDING) {
        dropdown.style.top = `${rect.bottom + gap}px`;
        dropdown.style.bottom = 'auto';
      } else {
        dropdown.style.bottom = `${viewport.h() - rect.top + gap}px`;
        dropdown.style.top = 'auto';
      }
      dropdown.style.visibility = 'visible';
    },
    closeDropdown() {
      this.el.dropdown.classList.remove('open');
    },
    toggleDropdown(e) {
      e.stopPropagation();
      if (this.el.dropdown.classList.contains('open')) this.closeDropdown();
      else this.openDropdown();
    },

    // —— 吸附类（圆角翻转，class-driven） ——
    // snapped-left / snapped-right 恒二选一，按钮不存在自由态。
    applySide(side) {
      const { container } = this.el;
      // 仅在变化时更新，避免无谓 DOM 操作与 CSS 重排
      if (container.classList.contains('snapped-left') === (side === 'left')) return;
      container.classList.toggle('snapped-left', side === 'left');
    },

    // —— 初始位置：按存储还原（吸附侧 + 垂直比例），否则默认右下角 ——
    applyInitialPosition() {
      const { container } = this.el;
      const saved = store.loadPosition();
      const w = container.offsetWidth;
      const h = container.offsetHeight;
      const side = saved ? saved.side : 'right';
      const initialTop = saved ? saved.y * viewport.h() : viewport.h() - h - EDGE_PADDING;
      this.applySide(side);
      container.style.left = `${position.snapLeft(side, w)}px`;
      container.style.top = `${position.clampTop(initialTop, h)}px`;
    },

    // —— 坐标校准（resize / 首帧）：信任并沿用当前吸附侧，只重新贴边 + 夹垂直 ——
    // 与 snapToSide 的区别：不重判吸附侧、不写存储，避免覆盖 applyInitialPosition 还原的位置。
    reposition() {
      const { container } = this.el;
      const w = container.offsetWidth;
      const h = container.offsetHeight;
      const rect = container.getBoundingClientRect();
      const side = container.classList.contains('snapped-left') ? 'left' : 'right';
      container.style.left = `${position.snapLeft(side, w)}px`;
      container.style.top = `${position.clampTop(rect.top, h)}px`;
    },

    // —— 吸附存盘计时器：transitionend 主触发 + setTimeout 兜底（防动画被打断时 transitionend 不 fire） ——
    _snapSaveTimer: null,
    _onSnapTransitionEnd(e) {
      // 只响应 left 过渡结束（吸附由水平贴边驱动，left 必变）。
      // 不响应 top：否则 left/top 各 fire 一次会存盘两次（写同一值，无谓的 GM I/O）。
      if (e.propertyName !== 'left') return;
      this._saveCurrentPosition();
    },
    _scheduleSnapSave() {
      if (this._snapSaveTimer) clearTimeout(this._snapSaveTimer);
      this._snapSaveTimer = setTimeout(() => this._saveCurrentPosition(), SNAP_ANIM_MS);
    },
    _saveCurrentPosition() {
      if (this._snapSaveTimer) {
        clearTimeout(this._snapSaveTimer);
        this._snapSaveTimer = null;
      }
      if (!this.el) return; // 防御：destroy 后兜底 timer/异步回调仍可能触发，避免访问 null 抛错
      const { container } = this.el;
      const rect = container.getBoundingClientRect();
      const side = container.classList.contains('snapped-left') ? 'left' : 'right';
      store.savePosition(side, rect.top / viewport.h());
    },

    // —— 松手吸附：以按钮中心判定吸附侧（与拖拽预览基准一致），触发贴边动画后存盘 ——
    snapToSide() {
      const { container } = this.el;
      const rect = container.getBoundingClientRect();
      const side = position.computeSide(rect); // 单一来源，与 onPointerMove 一致
      container.classList.add('snap');
      this.applySide(side);
      container.style.left = `${position.snapLeft(side, rect.width)}px`;
      // 存盘：transitionend 优先触发（动画自然结束）；兜底计时器防动画被打断
      this._scheduleSnapSave();
    },

    // —— 拖拽状态机（document 级监听，不用 setPointerCapture 以免干扰 click 派发） ——
    onPointerDown(e) {
      const { container } = this.el;
      const rect = container.getBoundingClientRect();
      this.dragState = {
        startX: e.clientX,
        startY: e.clientY,
        offsetX: e.clientX - rect.left,
        offsetY: e.clientY - rect.top,
        moved: false,
      };
      document.addEventListener('pointermove', this._onPointerMove);
      document.addEventListener('pointerup', this._onPointerUp);
      document.addEventListener('pointercancel', this._onPointerUp);
    },
    onPointerMove(e) {
      if (!this.dragState) return;
      const { container } = this.el;
      const dx = e.clientX - this.dragState.startX;
      const dy = e.clientY - this.dragState.startY;
      if (!this.dragState.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      if (!this.dragState.moved) {
        this.dragState.moved = true;
        container.classList.add('dragging');
        container.classList.remove('snap');
        this.closeDropdown();
      }
      e.preventDefault();
      const w = container.offsetWidth;
      const h = container.offsetHeight;
      const pos = position.clamp(
        e.clientX - this.dragState.offsetX,
        e.clientY - this.dragState.offsetY,
        w,
        h,
      );
      container.style.left = `${pos.left}px`;
      container.style.top = `${pos.top}px`;
      // 实时预览：按钮中心穿越视口中线时立即翻转吸附方向（箭头/圆角）
      this.applySide(position.computeSide({ left: pos.left, width: w }));
    },
    onPointerUp() {
      // 无条件先移除 document 级监听器，即使 dragState 已被 destroy 置空也不泄漏
      document.removeEventListener('pointermove', this._onPointerMove);
      document.removeEventListener('pointerup', this._onPointerUp);
      document.removeEventListener('pointercancel', this._onPointerUp);
      if (!this.dragState) return;
      const wasMoved = this.dragState.moved;
      this.dragState = null;
      const { container } = this.el;
      container.classList.remove('dragging');
      if (!wasMoved) return;
      // 拖拽发生过移动 → 屏蔽紧随其后的 click（pointerup 后浏览器仍会派发 click）。
      // 不能靠 pointer-events:none：click 的命中在 pointerdown 时已确定，事后改 CSS 无效。
      // 用标志位在 click handler 内主动吞掉，下次点击自然复位。
      this._suppressClick = true;
      this.snapToSide();
    },

    // —— 跳转：新标签打开当前仓库的解读 / 翻译页 ——
    openSite() {
      const repoPath = repo.getOwnerRepo();
      if (!repoPath) return; // 防御：按钮仅在仓库页创建，正常路径不会到这
      // noopener/noreferrer：新标签无法通过 window.opener 操纵本页（安全加固）
      window.open(sites[store.getSite()].url + repoPath, '_blank', 'noopener=yes,noreferrer=yes');
    },

    // —— 事件绑定 ——
    bindEvents() {
      const { container, mainButton, arrow, dropdown } = this.el;

      // 绑定 document 级拖拽 handler 的引用，便于精确 removeEventListener
      this._onPointerMove = (e) => this.onPointerMove(e);
      this._onPointerUp = () => this.onPointerUp();

      container.addEventListener('pointerdown', (e) => this.onPointerDown(e));
      // 吸附动画结束存盘
      container.addEventListener('transitionend', (e) => this._onSnapTransitionEnd(e));

      mainButton.addEventListener('click', () => {
        if (this._suppressClick) {
          this._suppressClick = false;
          return;
        }
        this.openSite();
      });
      arrow.addEventListener('click', (e) => {
        if (this._suppressClick) {
          this._suppressClick = false;
          return;
        }
        this.toggleDropdown(e);
      });

      // document/window 级 handler 存成实例引用，便于 destroy 时精确 removeEventListener
      this._onDocClick = (e) => {
        if (!container.contains(e.target) && !dropdown.contains(e.target)) this.closeDropdown();
      };
      // resize 防抖：拖动改窗口大小时 resize 高频触发，用 timer 合并避免反复重排 + GM 写入
      this._onResize = () => {
        if (this._resizeTimer) clearTimeout(this._resizeTimer);
        this._resizeTimer = setTimeout(() => {
          this._resizeTimer = null;
          this.reposition();
          this._saveCurrentPosition();
        }, 150);
      };

      // 点按钮/下拉外部任意处 → 关闭下拉
      document.addEventListener('click', this._onDocClick);
      // 窗口尺寸变化 → 沿用当前吸附侧重新校准坐标并保存（不重判吸附侧，避免覆盖用户选择）
      window.addEventListener('resize', this._onResize);
    },
  };

  // ===========================================================================
  // lifecycle —— 按仓库页状态创建 / 移除悬浮按钮，并跟随 SPA 导航重建
  // ===========================================================================
  const lifecycle = {
    _reinitTimer: null,
    _observer: null,

    init() {
      // iframe 内不运行（与 @noframes 双保险）
      if (window.top !== window) return;
      // 离开仓库页（SPA 导航到 settings/dashboard 等保留路径）时清理残留
      if (!repo.isRepoPage()) {
        dom.removeAll();
        ui.destroy();
        return;
      }
      // 按钮已存在则跳过，避免重复创建；清理可能残留的孤儿 dropdown
      if (document.getElementById('ghrm-float')) return;
      document.getElementById('ghrm-dropdown')?.remove();
      ui.init();
    },

    // 防抖重建：等容器停止变化再 init，避免短时间内重复创建按钮。
    reinitLater() {
      if (this._reinitTimer) clearTimeout(this._reinitTimer);
      this._reinitTimer = setTimeout(() => this.init(), 500);
    },

    start() {
      // SPA 导航（pjax/Turbo）会替换主内容容器并触发大量 DOM 变化。
      // observer 监听 body 子树：主容器是 GitHub 动态替换的目标，无法稳定持有其引用
      // （被替换后旧 observer 失效），故必须监听一个恒存在的祖先节点。body 子树监听是
      // 跟随 SPA 导航的必要代价，靠下方短路降低回调内开销。
      this._observer = new MutationObserver((mutations) => {
        // GitHub 主内容容器（每批只查询一次，避免随 mutation 数量重复 querySelector）
        const container = document.querySelector('[data-pjax-container], .application-main');
        if (!container) return;
        // 本批变化是否改动了主内容容器？无关变化（虚拟列表/加载态等）直接短路。
        if (!mutations.some((m) => m.type === 'childList' && m.target === container)) return;
        this.reinitLater();
      });
      this._observer.observe(document.body, { childList: true, subtree: true });
      this.init();
    },
  };

  lifecycle.start();
})();
