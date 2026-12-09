import { WebPlugin } from '@capacitor/core';

import type {
  NativeNavigationBarButton,
  NativeNavigationBeginTransitionOptions,
  NativeNavigationColors,
  NativeNavigationConfigureOptions,
  NativeNavigationFinishTransitionOptions,
  NativeNavigationGlassOptions,
  NativeNavigationInsets,
  NativeNavigationInsetsResult,
  NativeNavigationNavbarOptions,
  NativeNavigationNavbarScrollEvent,
  NativeNavigationNavbarSegmentGroup,
  NativeNavigationPlugin,
  NativeNavigationPullToRefreshOptions,
  NativeNavigationTabbarOptions,
  NativeNavigationTransitionDirection,
  NativeNavigationTransitionResult,
  PluginVersionResult,
} from './definitions';
import type { VisibleTabEntry } from './web-chrome';
import {
  LARGE_TITLE_ROW_HEIGHT,
  LARGE_TITLE_WITH_SUBTITLE_ROW_HEIGHT,
  WEB_SEARCH_ID,
  WEB_SEARCH_STYLE_ID,
  WebChromeRenderer,
  resolveVisibleTabs,
} from './web-chrome';

const DEFAULT_NAVBAR_HEIGHT = 44;
const SEARCH_ROW_HEIGHT = 52;
const SEGMENT_ROW_HEIGHT = 44;
const DEFAULT_TABBAR_HEIGHT = 49;
const DEFAULT_TRANSITION_DURATION = 350;

export class NativeNavigationWeb extends WebPlugin implements NativeNavigationPlugin {
  private config: NativeNavigationConfigureOptions = {
    contentInsetMode: 'css',
    enabled: true,
    platformStyle: 'auto',
    webChrome: false,
  };
  private navbar: NativeNavigationNavbarOptions = { hidden: true };
  private tabbar: NativeNavigationTabbarOptions = { hidden: true };
  private activeTransition: NativeNavigationTransitionResult | null = null;
  private navbarScrollCollapsed = false;
  private tabbarMinimized = false;
  private scrollSamples = new Map<string, number>();
  private scrollListeners: { target: EventTarget; listener: () => void }[] = [];
  private viewportListeners: { target: EventTarget; event: string; listener: () => void }[] = [];
  private lastMeasuredSafeArea: { top: number; right: number; bottom: number; left: number } | null = null;
  private searchApplying = false;
  /** Last `search.text` from `setNavbar`. Null after the row is removed. */
  private lastSuppliedSearchText: string | null = null;
  private readonly chrome = new WebChromeRenderer();

  async configure(options: NativeNavigationConfigureOptions = {}): Promise<NativeNavigationInsetsResult> {
    this.config = {
      ...this.config,
      ...options,
      colors: {
        ...this.config.colors,
        ...options.colors,
      },
      glass: {
        ...this.config.glass,
        ...options.glass,
      },
    };
    this.configureScrollListeners();
    this.configureViewportListeners();
    return this.applyInsets();
  }

  async setNavbar(options: NativeNavigationNavbarOptions): Promise<NativeNavigationInsetsResult> {
    if (options.resetScrollCollapsed) {
      this.navbarScrollCollapsed = false;
    }

    const nextColors =
      options.colors !== undefined ? { ...options.colors } : 'colors' in options ? undefined : this.navbar.colors;
    const nextGlass =
      options.glass !== undefined ? { ...options.glass } : 'glass' in options ? undefined : this.navbar.glass;

    this.navbar = {
      ...this.navbar,
      ...options,
      hidden: options.hidden ?? false,
      colors: nextColors,
      glass: nextGlass,
    };
    this.configureScrollListeners();
    this.configureViewportListeners();
    return this.applyInsets();
  }

  async reportNavbarScroll(options: NativeNavigationNavbarScrollEvent): Promise<void> {
    this.applyScrollSample(options.offsetY, options.deltaY);
    await this.applyInsets();
  }

  async setPullToRefresh(_options: NativeNavigationPullToRefreshOptions): Promise<void> {
    // Browsers own pull-to-refresh on the web.
  }

  async endPullToRefresh(): Promise<void> {
    // Nothing to stop on the web.
  }

  async setTabbar(options: NativeNavigationTabbarOptions): Promise<NativeNavigationInsetsResult> {
    const nextColors =
      options.colors !== undefined ? { ...options.colors } : 'colors' in options ? undefined : this.tabbar.colors;
    const nextStyle =
      options.style !== undefined ? { ...options.style } : 'style' in options ? undefined : this.tabbar.style;
    const nextGlass =
      options.glass !== undefined ? { ...options.glass } : 'glass' in options ? undefined : this.tabbar.glass;

    this.tabbar = {
      ...this.tabbar,
      ...options,
      hidden: options.hidden ?? false,
      tabs: options.tabs ?? [],
      colors: nextColors,
      style: nextStyle,
      glass: nextGlass,
    };
    if (!this.canMinimizeTabbar()) {
      this.tabbarMinimized = false;
    }
    this.configureScrollListeners();
    this.configureViewportListeners();
    return this.applyInsets();
  }

  async beginTransition(
    options: NativeNavigationBeginTransitionOptions = {},
  ): Promise<NativeNavigationTransitionResult> {
    const transition = this.createTransition(options.id, options.direction, options.duration);
    this.activeTransition = transition;
    this.notifyListeners('transitionStart', transition);
    this.dispatchWindowEvent('transitionStart', transition);
    return transition;
  }

  async finishTransition(
    options: NativeNavigationFinishTransitionOptions = {},
  ): Promise<NativeNavigationTransitionResult> {
    const transition =
      this.activeTransition && (!options.id || options.id === this.activeTransition.id)
        ? {
            ...this.activeTransition,
            direction: options.direction ?? this.activeTransition.direction,
            duration: options.duration ?? this.activeTransition.duration,
          }
        : this.createTransition(options.id, options.direction, options.duration);

    this.activeTransition = null;
    this.notifyListeners('transitionEnd', transition);
    this.dispatchWindowEvent('transitionEnd', transition);
    return transition;
  }

  async getPluginVersion(): Promise<PluginVersionResult> {
    return {
      version: 'web',
    };
  }

  private isWebNavbarEnabled(): boolean {
    const mode = this.config.webChrome;
    if (!mode) {
      return false;
    }
    return mode === true ? true : mode.navbar !== false;
  }

  private isWebTabbarEnabled(): boolean {
    const mode = this.config.webChrome;
    if (!mode) {
      return false;
    }
    return mode === true ? true : mode.tabbar !== false;
  }

  private canMinimizeTabbar(): boolean {
    return (
      this.config.enabled !== false &&
      this.isWebTabbarEnabled() &&
      this.tabbar.hidden !== true &&
      this.tabbar.minimizeBehavior === 'onScrollDown' &&
      this.tabbar.style?.shape !== 'curve' &&
      this.tabbar.style?.placement !== 'sidebar' &&
      this.tabbar.icons !== false
    );
  }

  private createTransition(
    id = `transition-${Date.now()}`,
    direction: NativeNavigationTransitionDirection = 'forward',
    duration = this.config.animationDuration ?? DEFAULT_TRANSITION_DURATION,
  ): NativeNavigationTransitionResult {
    return { id, direction, duration };
  }

  private largeTitleHeight(): number {
    if (!this.isWebNavbarEnabled() || !this.navbar.large || !this.navbar.title) {
      return 0;
    }
    return this.navbar.subtitle ? LARGE_TITLE_WITH_SUBTITLE_ROW_HEIGHT : LARGE_TITLE_ROW_HEIGHT;
  }

  private segmentRowsHeight(): number {
    if (!this.isWebNavbarEnabled()) {
      return 0;
    }
    const groups = (this.navbar.segments ?? []).filter((group) => group.items && group.items.length > 0);
    return groups.length * SEGMENT_ROW_HEIGHT;
  }

  private navbarContentHeight(): number {
    return DEFAULT_NAVBAR_HEIGHT + this.largeTitleHeight() + this.searchRowHeight() + this.segmentRowsHeight();
  }

  private searchRowHeight(): number {
    const search = this.navbar.search;
    if (!search || search.hidden) {
      return 0;
    }
    // `placement: 'button'` is the iOS 26 detached search control. Web keeps the stacked field.
    return SEARCH_ROW_HEIGHT;
  }

  private tabbarMetrics(): { barHeight: number; bottomGap: number; centerButtonLift: number; totalHeight: number } {
    const style = this.tabbar.style;
    if (!style && !this.isWebTabbarEnabled()) {
      return {
        barHeight: DEFAULT_TABBAR_HEIGHT,
        bottomGap: 0,
        centerButtonLift: 0,
        totalHeight: DEFAULT_TABBAR_HEIGHT,
      };
    }
    const defaultHeight = style?.shape === 'curve' ? 76 : style?.shape === 'floating' ? 64 : DEFAULT_TABBAR_HEIGHT;
    const barHeight = style?.height ?? defaultHeight;
    const bottomGap = style?.bottomGap ?? (style?.shape === 'curve' ? 0 : 10);
    const centerButtonLift =
      style?.shape === 'curve' ? (style.centerButtonLift ?? (style.centerButtonDiameter ?? 56) / 2) : 0;
    return {
      barHeight,
      bottomGap,
      centerButtonLift,
      totalHeight: Math.ceil(barHeight + bottomGap + centerButtonLift),
    };
  }

  private tabbarEdges(): { left: number; right: number; bottom: number; cross: number } {
    const placement = this.tabbar.style?.placement;
    const shape = this.tabbar.style?.shape;
    if (placement === 'sidebar' && shape !== 'curve') {
      const rail = 96;
      const rtl = this.tabbar.layoutDirection === 'rtl';
      return { left: rtl ? rail : 0, right: rtl ? 0 : rail, bottom: 0, cross: rail };
    }
    return { left: 0, right: 0, bottom: this.tabbarMetrics().totalHeight, cross: 0 };
  }

  private ensureSearchStyles(): void {
    if (document.getElementById(WEB_SEARCH_STYLE_ID)) {
      return;
    }
    const style = document.createElement('style');
    style.id = WEB_SEARCH_STYLE_ID;
    style.textContent = `
      #${WEB_SEARCH_ID} {
        position: fixed;
        z-index: 30;
        display: flex;
        align-items: center;
        box-sizing: border-box;
        margin: 0;
        padding: 0;
        pointer-events: auto;
      }
      #${WEB_SEARCH_ID} input {
        width: 100%;
        height: 36px;
        border: 0;
        border-radius: 10px;
        padding: 0 12px;
        font: inherit;
        font-size: 17px;
        color: #111827;
        background: rgba(120, 120, 128, 0.16);
        color: light-dark(#111827, #f8fafc);
        background: light-dark(rgba(120, 120, 128, 0.16), rgba(120, 120, 128, 0.32));
        -webkit-appearance: none;
        appearance: none;
        touch-action: manipulation;
        -webkit-tap-highlight-color: transparent;
        transition: background-color 160ms cubic-bezier(0.23, 1, 0.32, 1);
      }
      #${WEB_SEARCH_ID} input::placeholder {
        color: rgba(60, 60, 67, 0.6);
        color: light-dark(rgba(60, 60, 67, 0.6), rgba(235, 235, 245, 0.6));
        opacity: 1;
      }
      #${WEB_SEARCH_ID} input:focus {
        background: rgba(120, 120, 128, 0.24);
        background: light-dark(rgba(120, 120, 128, 0.24), rgba(120, 120, 128, 0.4));
      }
      #${WEB_SEARCH_ID} input:focus-visible {
        outline: 2px solid #0a84ff;
        outline-offset: 1px;
      }
      #${WEB_SEARCH_ID} input:disabled {
        opacity: 0.5;
      }
      @media (prefers-reduced-motion: reduce) {
        #${WEB_SEARCH_ID} input {
          transition: none;
        }
      }
    `;
    document.head.append(style);
  }

  private prepareSearchElement(visible: boolean): HTMLFormElement | null {
    if (typeof document === 'undefined') {
      return null;
    }
    const existing = document.getElementById(WEB_SEARCH_ID) as HTMLFormElement | null;
    if (!visible) {
      existing?.remove();
      this.lastSuppliedSearchText = null;
      return null;
    }

    this.ensureSearchStyles();
    let form = existing;
    if (!form) {
      form = document.createElement('form');
      form.id = WEB_SEARCH_ID;
      form.setAttribute('role', 'search');
      const input = document.createElement('input');
      input.type = 'search';
      input.enterKeyHint = 'search';
      input.autocomplete = 'off';
      input.setAttribute('aria-label', 'Search');
      input.addEventListener('input', () => {
        if (this.searchApplying) {
          return;
        }
        this.emitSearch(input.value, 'input');
      });
      input.addEventListener('search', () => {
        if (input.value === '') {
          this.emitSearch('', 'cancel');
        }
      });
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const field = form?.querySelector('input');
        this.emitSearch(field?.value ?? '', 'submit');
      });
      // The row is taller than the 36px field: a tap anywhere on it focuses the field (44px+ target).
      // `click` only fires for a completed tap, so a touch that turns into a scroll never opens the
      // keyboard, and focusing inside the click keeps it within the user gesture.
      form.addEventListener('click', (event) => {
        if (event.target === form) {
          form?.querySelector('input')?.focus();
        }
      });
      form.append(input);
    }

    const input = form.querySelector('input');
    if (input) {
      const search = this.navbar.search;
      input.placeholder = search?.placeholder || 'Search';
      input.disabled = search?.enabled === false;
      const text = search?.text ?? '';
      const focused = document.activeElement === input;
      const suppliedChanged = text !== this.lastSuppliedSearchText;
      this.lastSuppliedSearchText = text;
      if (input.value !== text && (!focused || suppliedChanged)) {
        this.searchApplying = true;
        input.value = text;
        this.searchApplying = false;
      }
    }

    return form;
  }

  private syncStandaloneSearchChrome(navbarHeight: number, edges: { left: number; right: number }): void {
    if (typeof document === 'undefined') {
      return;
    }
    const visible = navbarHeight > 0 && this.searchRowHeight() > 0;
    const form = this.prepareSearchElement(visible);
    if (!form) {
      return;
    }
    if (form.parentElement !== document.body) {
      document.body.append(form);
    }
    const row = this.searchRowHeight();
    form.style.top = `calc(env(safe-area-inset-top, 0px) + ${Math.max(0, navbarHeight - row)}px)`;
    form.style.height = `${row}px`;
    // Keep the field clear of the notch and rounded corners in landscape.
    form.style.left = `calc(env(safe-area-inset-left, 0px) + ${16 + edges.left}px)`;
    form.style.right = `calc(env(safe-area-inset-right, 0px) + ${16 + edges.right}px)`;
  }

  private emitSearch(text: string, reason: 'input' | 'submit' | 'cancel'): void {
    const event = { text, reason };
    this.notifyListeners('navbarSearch', event);
    this.dispatchWindowEvent('navbarSearch', event);
  }

  private handleTabSelect(entry: VisibleTabEntry): void {
    this.tabbar = {
      ...this.tabbar,
      selectedId: entry.tab.id,
    };
    this.tabbarMinimized = false;
    this.syncWebChrome(this.currentTabbarEdges(), this.currentNavbarChromeHeight());
    const event = {
      id: entry.tab.id,
      index: entry.sourceIndex,
      title: entry.tab.title,
    };
    this.notifyListeners('tabSelect', event);
    this.dispatchWindowEvent('tabSelect', event);
  }

  private handleNavbarBack(): void {
    const event = { source: 'navbar' as const };
    this.notifyListeners('navbarBack', event);
    this.dispatchWindowEvent('navbarBack', event);
  }

  private handleNavbarItemTap(item: NativeNavigationBarButton, placement: 'left' | 'right'): void {
    const event = {
      id: item.id,
      title: item.title,
      placement,
    };
    this.notifyListeners('navbarItemTap', event);
    this.dispatchWindowEvent('navbarItemTap', event);
  }

  private handleNavbarSegmentSelect(group: NativeNavigationNavbarSegmentGroup, itemId: string, index: number): void {
    if (this.navbar.segments) {
      this.navbar = {
        ...this.navbar,
        segments: this.navbar.segments.map((candidate) =>
          candidate.id === group.id ? { ...candidate, selectedId: itemId } : candidate,
        ),
      };
      this.syncWebChrome(this.currentTabbarEdges(), this.currentNavbarChromeHeight());
    }
    const event = {
      groupId: group.id,
      id: itemId,
      index,
    };
    this.notifyListeners('navbarSegmentSelect', event);
    this.dispatchWindowEvent('navbarSegmentSelect', event);
  }

  private configureViewportListeners(): void {
    if (typeof window === 'undefined') {
      return;
    }

    for (const binding of this.viewportListeners) {
      binding.target.removeEventListener(binding.event, binding.listener);
    }
    this.viewportListeners = [];

    const active =
      this.config.enabled !== false &&
      ((this.isWebNavbarEnabled() && this.navbar.hidden !== true) ||
        (this.isWebTabbarEnabled() && this.tabbar.hidden !== true));
    if (!active) {
      this.lastMeasuredSafeArea = null;
      return;
    }

    const onViewportChange = () => {
      const next = this.readSafeAreaInsets();
      const prev = this.lastMeasuredSafeArea;
      if (
        prev &&
        prev.top === next.top &&
        prev.right === next.right &&
        prev.bottom === next.bottom &&
        prev.left === next.left
      ) {
        return;
      }
      this.applyInsets();
    };

    const bind = (target: EventTarget | null | undefined, event: string) => {
      if (!target || typeof target.addEventListener !== 'function') {
        return;
      }
      target.addEventListener(event, onViewportChange, { passive: true });
      this.viewportListeners.push({ target, event, listener: onViewportChange });
    };

    bind(window, 'resize');
    bind(window, 'orientationchange');
    bind(window.visualViewport, 'resize');
  }

  private configureScrollListeners(): void {
    if (typeof window === 'undefined') {
      return;
    }

    for (const binding of this.scrollListeners) {
      binding.target.removeEventListener('scroll', binding.listener);
    }
    this.scrollListeners = [];
    this.scrollSamples.clear();

    const navbarScrollActive =
      this.config.enabled !== false && this.navbar.hidden !== true && (this.navbar.scrollBehavior ?? 'none') !== 'none';
    const tabbarMinimizeActive = this.canMinimizeTabbar();

    if (!navbarScrollActive) {
      this.navbarScrollCollapsed = false;
    }
    if (!tabbarMinimizeActive) {
      this.tabbarMinimized = false;
    }
    if (!navbarScrollActive && !tabbarMinimizeActive) {
      return;
    }

    const bind = (key: string, target: EventTarget, readOffset: () => number) => {
      const listener = () => {
        const offsetY = readOffset();
        const previous = this.scrollSamples.get(key) ?? offsetY;
        const deltaY = offsetY - previous;
        this.scrollSamples.set(key, offsetY);
        const changed = this.applyScrollSample(offsetY, deltaY);
        if (changed) {
          void this.applyInsets();
        }
      };
      target.addEventListener('scroll', listener, { passive: true });
      this.scrollListeners.push({ target, listener });
    };

    const readOffset = (target: Window | HTMLElement) => {
      if (target === window) {
        const raw = window.scrollY;
        const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        return Math.min(Math.max(0, raw), max);
      }
      const element = target as HTMLElement;
      const raw = element.scrollTop;
      const max = Math.max(0, element.scrollHeight - element.clientHeight);
      return Math.min(Math.max(0, raw), max);
    };

    bind('window', window, () => readOffset(window));
    const app = document.getElementById('app');
    if (app) {
      bind('app', app, () => readOffset(app));
    }
    document.querySelectorAll('[data-cap-native-navigation-scroll]').forEach((node, index) => {
      if (node instanceof HTMLElement) {
        bind(`scroll-root-${index}`, node, () => readOffset(node));
      }
    });
  }

  private applyScrollSample(offsetY: number, deltaY: number): boolean {
    const threshold = this.navbar.scrollThreshold ?? 8;
    const atTop = offsetY <= threshold;
    let changed = false;

    const behavior = this.navbar.scrollBehavior ?? 'none';
    if (this.config.enabled !== false && this.navbar.hidden !== true && behavior !== 'none') {
      let nextCollapsed = this.navbarScrollCollapsed;
      if (atTop && nextCollapsed) {
        nextCollapsed = false;
      } else if (deltaY > threshold) {
        if (behavior === 'hideOnScrollDown' || behavior === 'both') {
          nextCollapsed = true;
        }
      } else if (deltaY < -threshold) {
        if (behavior === 'revealOnScrollUp' || behavior === 'both') {
          nextCollapsed = false;
        }
      }
      if (nextCollapsed !== this.navbarScrollCollapsed) {
        this.navbarScrollCollapsed = nextCollapsed;
        changed = true;
      }
    }

    if (this.canMinimizeTabbar()) {
      let nextMinimized = this.tabbarMinimized;
      if (atTop && nextMinimized) {
        nextMinimized = false;
      } else if (deltaY > threshold) {
        nextMinimized = true;
      } else if (deltaY < -threshold) {
        nextMinimized = false;
      }
      if (nextMinimized !== this.tabbarMinimized) {
        this.tabbarMinimized = nextMinimized;
        changed = true;
      }
    }

    return changed;
  }

  private mergedColors(override?: NativeNavigationColors): NativeNavigationColors {
    return {
      ...this.config.colors,
      ...override,
    };
  }

  private mergedGlass(override?: NativeNavigationGlassOptions): NativeNavigationGlassOptions {
    return {
      ...this.config.glass,
      ...override,
    };
  }

  private currentTabbarEdges(): { left: number; right: number; bottom: number; cross: number } {
    const hasTabs =
      !this.isWebTabbarEnabled() || resolveVisibleTabs(this.tabbar.tabs, this.tabbar.selectedId).length > 0;
    const tabbarVisible = this.config.enabled !== false && this.tabbar.hidden !== true && hasTabs;
    return tabbarVisible ? this.tabbarEdges() : { left: 0, right: 0, bottom: 0, cross: 0 };
  }

  private currentNavbarChromeHeight(): number {
    const navbarVisible = this.config.enabled !== false && this.navbar.hidden !== true;
    return navbarVisible && !this.navbarScrollCollapsed ? this.navbarContentHeight() : 0;
  }

  private syncWebChrome(
    edges: { left: number; right: number; bottom: number; cross: number },
    navbarChromeHeight: number,
  ): void {
    const enabled = this.config.enabled !== false;
    const navbarVisible = enabled && this.navbar.hidden !== true;
    const tabbarVisible = enabled && this.tabbar.hidden !== true;
    const platformStyle = this.config.platformStyle ?? 'auto';
    const metrics = this.tabbarMetrics();

    if (this.isWebNavbarEnabled()) {
      const searchElement =
        navbarVisible && this.searchRowHeight() > 0
          ? this.prepareSearchElement(true)
          : this.prepareSearchElement(false);
      this.chrome.syncNavbar({
        visible: navbarVisible,
        collapsed: this.navbarScrollCollapsed,
        navbar: this.navbar,
        colors: this.mergedColors(this.navbar.colors),
        glass: this.mergedGlass(this.navbar.glass),
        platformStyle,
        sidebarEdges: { left: edges.left, right: edges.right },
        searchElement,
        onBack: () => this.handleNavbarBack(),
        onItemTap: (item, placement) => this.handleNavbarItemTap(item, placement),
        onSegmentSelect: (group, itemId, index) => this.handleNavbarSegmentSelect(group, itemId, index),
      });
    } else {
      this.chrome.syncNavbar({
        visible: false,
        collapsed: false,
        navbar: this.navbar,
        colors: {},
        glass: {},
        platformStyle,
        sidebarEdges: { left: 0, right: 0 },
        searchElement: null,
        onBack: () => undefined,
        onItemTap: () => undefined,
        onSegmentSelect: () => undefined,
      });
      this.syncStandaloneSearchChrome(navbarChromeHeight, { left: edges.left, right: edges.right });
    }

    this.chrome.syncTabbar({
      visible: tabbarVisible && this.isWebTabbarEnabled(),
      tabbar: this.tabbar,
      colors: this.mergedColors(this.tabbar.colors),
      glass: this.mergedGlass(this.tabbar.glass),
      platformStyle,
      minimized: this.tabbarMinimized,
      barHeight: metrics.barHeight,
      bottomGap: metrics.bottomGap,
      totalHeight: metrics.totalHeight,
      onSelect: (entry) => this.handleTabSelect(entry),
    });
  }

  private readSafeAreaInsets(): { top: number; right: number; bottom: number; left: number } {
    if (
      typeof document === 'undefined' ||
      typeof window === 'undefined' ||
      typeof window.getComputedStyle !== 'function' ||
      !document.body
    ) {
      return { top: 0, right: 0, bottom: 0, left: 0 };
    }
    const probe = document.createElement('div');
    probe.style.position = 'fixed';
    probe.style.visibility = 'hidden';
    probe.style.pointerEvents = 'none';
    probe.style.paddingTop = 'env(safe-area-inset-top, 0px)';
    probe.style.paddingRight = 'env(safe-area-inset-right, 0px)';
    probe.style.paddingBottom = 'env(safe-area-inset-bottom, 0px)';
    probe.style.paddingLeft = 'env(safe-area-inset-left, 0px)';
    document.body.append(probe);
    const computed = window.getComputedStyle(probe);
    const parse = (val: string) => {
      const n = Number.parseFloat(val);
      return Number.isFinite(n) && n > 0 ? Math.ceil(n) : 0;
    };
    const result = {
      top: parse(computed.paddingTop),
      right: parse(computed.paddingRight),
      bottom: parse(computed.paddingBottom),
      left: parse(computed.paddingLeft),
    };
    probe.remove();
    return result;
  }

  private applyInsets(): NativeNavigationInsetsResult {
    const baseTop = this.currentNavbarChromeHeight();
    const baseEdges = this.currentTabbarEdges();
    const webNavbar = this.isWebNavbarEnabled();
    const webTabbar = this.isWebTabbarEnabled();
    const safeArea = webNavbar || webTabbar ? this.readSafeAreaInsets() : { top: 0, right: 0, bottom: 0, left: 0 };
    if (webNavbar || webTabbar) {
      this.lastMeasuredSafeArea = safeArea;
    }

    const top = baseTop > 0 && webNavbar ? baseTop + safeArea.top : baseTop;
    const bottom = baseEdges.bottom > 0 && webTabbar ? baseEdges.bottom + safeArea.bottom : baseEdges.bottom;
    const left =
      baseEdges.left > 0 && webTabbar
        ? Math.max(baseEdges.left, safeArea.left + Math.max(0, baseEdges.left - 12))
        : baseEdges.left;
    const right =
      baseEdges.right > 0 && webTabbar
        ? Math.max(baseEdges.right, safeArea.right + Math.max(0, baseEdges.right - 12))
        : baseEdges.right;
    const tabbarThickness = left || right || bottom;

    const insets: NativeNavigationInsets = {
      top,
      right,
      bottom,
      left,
      navbarHeight: top,
      tabbarHeight: tabbarThickness,
      systemTabbarHeight: tabbarThickness,
      verticalBarEdge: null,
      reservedRegions: [],
      hinge: null,
    };

    if (this.config.contentInsetMode !== 'none' && typeof document !== 'undefined') {
      const root = document.documentElement;
      const topCss = baseTop > 0 && webNavbar ? `calc(env(safe-area-inset-top, 0px) + ${baseTop}px)` : `${baseTop}px`;
      const bottomCss =
        baseEdges.bottom > 0 && webTabbar
          ? `calc(env(safe-area-inset-bottom, 0px) + ${baseEdges.bottom}px)`
          : `${baseEdges.bottom}px`;
      const rightCss =
        baseEdges.right > 0 && webTabbar
          ? `max(${baseEdges.right}px, calc(env(safe-area-inset-right, 0px) + ${Math.max(0, baseEdges.right - 12)}px))`
          : `${baseEdges.right}px`;
      const leftCss =
        baseEdges.left > 0 && webTabbar
          ? `max(${baseEdges.left}px, calc(env(safe-area-inset-left, 0px) + ${Math.max(0, baseEdges.left - 12)}px))`
          : `${baseEdges.left}px`;
      const tabbarCss = baseEdges.left > 0 ? leftCss : baseEdges.right > 0 ? rightCss : bottomCss;

      root.style.setProperty('--cap-native-navigation-top', topCss);
      root.style.setProperty('--cap-native-navigation-right', rightCss);
      root.style.setProperty('--cap-native-navigation-bottom', bottomCss);
      root.style.setProperty('--cap-native-navigation-left', leftCss);
      root.style.setProperty('--cap-native-navbar-height', topCss);
      root.style.setProperty('--cap-native-tabbar-height', tabbarCss);
      root.style.setProperty('--cap-native-system-tabbar-height', tabbarCss);
      root.style.setProperty('--cap-native-navigation-vertical-bar-edge', insets.verticalBarEdge ?? '');
      root.style.setProperty('--cap-native-navigation-division-x', '0px');
      root.style.setProperty('--cap-native-navigation-division-width', '0px');
      if (this.navbar.scrollBehavior && this.navbar.scrollBehavior !== 'none') {
        root.classList.toggle('cap-native-navbar-scroll-collapsed', this.navbarScrollCollapsed);
      } else {
        root.classList.remove('cap-native-navbar-scroll-collapsed');
      }
    }

    this.syncWebChrome(baseEdges, baseTop);
    const event = { insets };
    this.notifyListeners('safeAreaChanged', event);
    this.dispatchWindowEvent('safeAreaChanged', event);
    return { insets };
  }

  private dispatchWindowEvent(name: string, detail: unknown): void {
    if (typeof window === 'undefined') {
      return;
    }
    window.dispatchEvent(new CustomEvent(`capNativeNavigation:${name}`, { detail }));
  }
}
