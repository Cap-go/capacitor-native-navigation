import { afterEach, describe, expect, it } from 'bun:test';

import {
  WEB_EDGE_BLUR_ID,
  WEB_NAVBAR_ID,
  WEB_NAVBAR_STYLE_ID,
  WEB_SEARCH_ID,
  WEB_TABBAR_ID,
  applySurfaceAlpha,
  formatBadgeValue,
  resolveCssColor,
  resolveVisibleTabs,
  sanitizeSvgMarkup,
} from '../src/web-chrome.ts';
import { NativeNavigationWeb } from '../src/web.ts';

class MockStyle {
  constructor() {
    this.map = new Map();
  }
  setProperty(name, value) {
    this.map.set(name, String(value));
  }
  removeProperty(name) {
    this.map.delete(name);
  }
  getPropertyValue(name) {
    return this.map.get(name) ?? '';
  }
}

class MockClassList {
  constructor(element) {
    this.element = element;
  }
  get set() {
    return new Set((this.element.className || '').split(/\s+/).filter(Boolean));
  }
  sync(set) {
    this.element.className = Array.from(set).join(' ');
  }
  add(...names) {
    const s = this.set;
    for (const n of names) s.add(n);
    this.sync(s);
  }
  remove(...names) {
    const s = this.set;
    for (const n of names) s.delete(n);
    this.sync(s);
  }
  toggle(name, force) {
    const s = this.set;
    const shouldHave = force === undefined ? !s.has(name) : Boolean(force);
    if (shouldHave) s.add(name);
    else s.delete(name);
    this.sync(s);
    return shouldHave;
  }
  contains(name) {
    return this.set.has(name);
  }
}

class MockElement {
  constructor(tagName, ownerDocument) {
    this.tagName = tagName.toUpperCase();
    this.localName = tagName.toLowerCase();
    this.ownerDocument = ownerDocument;
    this.id = '';
    this.className = '';
    this.classList = new MockClassList(this);
    this.style = new MockStyle();
    this.dataset = {};
    this.attributes = [];
    this.children = [];
    this.parentElement = null;
    this.listeners = new Map();
    this.textContent = '';
    this.disabled = false;
    this.inert = false;
    this.tabIndex = 0;
    this.value = '';
    this.placeholder = '';
    this.type = '';
    this.src = '';
    this.alt = '';
    this.selectionStart = null;
    this.selectionEnd = null;
    this.scrollLeft = 0;
    this.scrollTop = 0;
  }

  get isConnected() {
    let cur = this;
    while (cur.parentElement) {
      cur = cur.parentElement;
    }
    return cur === this.ownerDocument.documentElement;
  }

  setAttribute(name, value) {
    const str = String(value);
    if (name === 'id') this.id = str;
    if (name === 'class') this.className = str;
    const existing = this.attributes.find((a) => a.name === name);
    if (existing) existing.value = str;
    else this.attributes.push({ name, value: str });
  }

  getAttribute(name) {
    return this.attributes.find((a) => a.name === name)?.value ?? null;
  }

  removeAttribute(name) {
    this.attributes = this.attributes.filter((a) => a.name !== name);
  }

  append(...nodes) {
    for (const node of nodes) {
      if (node.tagName === '#DOCUMENT-FRAGMENT') {
        for (const child of [...node.children]) {
          this.append(child);
        }
        continue;
      }
      if (node.parentElement) {
        node.remove();
      }
      node.parentElement = this;
      this.children.push(node);
    }
  }

  insertBefore(node, referenceNode) {
    if (node.parentElement) {
      node.remove();
    }
    node.parentElement = this;
    const idx = referenceNode ? this.children.indexOf(referenceNode) : -1;
    if (idx < 0) {
      this.children.push(node);
    } else {
      this.children.splice(idx, 0, node);
    }
    return node;
  }

  replaceChildren(...nodes) {
    for (const child of [...this.children]) {
      child.remove();
    }
    this.children = [];
    this.append(...nodes);
  }

  remove() {
    if (!this.parentElement) return;
    const active = this.ownerDocument.activeElement;
    if (active && this.contains(active)) {
      this.ownerDocument.activeElement = null;
    }
    this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
    this.parentElement = null;
  }

  focus() {
    if (this.disabled || this.inert || !this.isConnected) return;
    this.ownerDocument.activeElement = this;
  }

  setSelectionRange(start, end) {
    this.selectionStart = start;
    this.selectionEnd = end;
  }

  addEventListener(type, listener) {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  removeEventListener(type, listener) {
    const list = this.listeners.get(type) ?? [];
    this.listeners.set(
      type,
      list.filter((fn) => fn !== listener),
    );
  }

  click() {
    if (this.disabled || this.inert) return;
    for (const fn of this.listeners.get('click') ?? []) {
      fn({ target: this, preventDefault() {} });
    }
  }

  dispatchKeydown(key) {
    for (const fn of this.listeners.get('keydown') ?? []) {
      fn({ key, target: this, preventDefault() {} });
    }
  }

  contains(other) {
    if (other === this) return true;
    return this.children.some((child) => child.contains(other));
  }

  findAll(predicate, out = []) {
    for (const child of this.children) {
      if (predicate(child)) out.push(child);
      child.findAll(predicate, out);
    }
    return out;
  }

  querySelector(selector) {
    if (selector === 'input') {
      return this.findAll((el) => el.localName === 'input')[0] ?? null;
    }
    const attrMatch = /^\[([a-z0-9-]+)="([^"]+)"\]$/i.exec(selector);
    if (attrMatch) {
      const [, attr, val] = attrMatch;
      return (
        this.findAll((el) => {
          if (attr === 'data-tab-id') return el.dataset.tabId === val;
          if (attr === 'data-nav-item-id') return el.dataset.navItemId === val;
          if (attr === 'data-segment-id') return el.dataset.segmentId === val;
          return el.getAttribute(attr) === val;
        })[0] ?? null
      );
    }
    if (selector.startsWith('.')) {
      const cls = selector.slice(1);
      return this.findAll((el) => el.classList.contains(cls))[0] ?? null;
    }
    return null;
  }

  querySelectorAll(selector) {
    if (selector.startsWith('.')) {
      const cls = selector.slice(1);
      return this.findAll((el) => el.classList.contains(cls));
    }
    const attrMatch = /^\[([a-z0-9-]+)(?:="([^"]+)")?\]$/i.exec(selector);
    if (attrMatch) {
      const [, attr, val] = attrMatch;
      return this.findAll((el) => (val === undefined ? el.getAttribute(attr) !== null : el.getAttribute(attr) === val));
    }
    return [];
  }
}

function installMockDom() {
  const doc = {
    activeElement: null,
    documentElement: null,
    head: null,
    body: null,
    createElement(tag) {
      return new MockElement(tag, doc);
    },
    createElementNS(_ns, tag) {
      return new MockElement(tag, doc);
    },
    createDocumentFragment() {
      return new MockElement('#document-fragment', doc);
    },
    getElementById(id) {
      return doc.documentElement.findAll((el) => el.id === id)[0] ?? null;
    },
    querySelectorAll(selector) {
      return doc.documentElement.querySelectorAll(selector);
    },
  };
  doc.documentElement = new MockElement('html', doc);
  doc.head = new MockElement('head', doc);
  doc.body = new MockElement('body', doc);
  doc.documentElement.append(doc.head, doc.body);

  const windowEvents = [];
  const windowListeners = new Map();
  let mockSafeArea = { paddingTop: '0px', paddingRight: '0px', paddingBottom: '0px', paddingLeft: '0px' };
  const win = {
    scrollY: 0,
    innerHeight: 844,
    addEventListener(type, fn) {
      const list = windowListeners.get(type) ?? [];
      list.push(fn);
      windowListeners.set(type, list);
    },
    removeEventListener(type, fn) {
      const list = windowListeners.get(type) ?? [];
      windowListeners.set(
        type,
        list.filter((item) => item !== fn),
      );
    },
    getComputedStyle() {
      return { direction: doc.documentElement.getAttribute('dir') === 'rtl' ? 'rtl' : 'ltr', ...mockSafeArea };
    },
    dispatchEvent(event) {
      windowEvents.push(event);
      return true;
    },
  };

  class MockCustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init?.detail;
    }
  }

  class MockDOMParser {
    parseFromString(markup) {
      const root = new MockElement('svg', doc);
      if (markup.includes('viewBox="0 0 24 24"')) root.setAttribute('viewBox', '0 0 24 24');
      if (markup.includes('onload=')) root.setAttribute('onload', 'alert(1)');
      if (markup.includes('<script')) {
        const script = new MockElement('script', doc);
        script.textContent = 'alert(1)';
        root.append(script);
      }
      if (markup.includes('<linearGradient')) {
        const grad = new MockElement('linearGradient', doc);
        const idMatch = /id="([^"]+)"/.exec(markup);
        grad.setAttribute('id', idMatch ? idMatch[1] : 'a');
        root.append(grad);
      }
      if (markup.includes('<path')) {
        const path = new MockElement('path', doc);
        path.setAttribute('d', 'M3 3h18');
        const fillMatch = /fill="([^"]+)"/.exec(markup);
        if (fillMatch) path.setAttribute('fill', fillMatch[1]);
        path.setAttribute('onclick', 'evil()');
        root.append(path);
      }
      return {
        documentElement: markup.trim().startsWith('<svg') ? root : new MockElement('html', doc),
        querySelector() {
          return null;
        },
      };
    }
  }

  const prev = {
    document: globalThis.document,
    window: globalThis.window,
    CustomEvent: globalThis.CustomEvent,
    DOMParser: globalThis.DOMParser,
    HTMLElement: globalThis.HTMLElement,
  };
  globalThis.document = doc;
  globalThis.window = win;
  globalThis.CustomEvent = MockCustomEvent;
  globalThis.DOMParser = MockDOMParser;
  globalThis.HTMLElement = MockElement;

  return {
    doc,
    windowEvents,
    windowListeners,
    setSafeArea(next) {
      mockSafeArea = { ...mockSafeArea, ...next };
    },
    triggerWindowEvent(type) {
      for (const fn of windowListeners.get(type) ?? []) {
        fn();
      }
    },
    restore() {
      globalThis.document = prev.document;
      globalThis.window = prev.window;
      globalThis.CustomEvent = prev.CustomEvent;
      globalThis.DOMParser = prev.DOMParser;
      globalThis.HTMLElement = prev.HTMLElement;
    },
  };
}

let env = null;
afterEach(() => {
  env?.restore();
  env = null;
});

describe('web-chrome pure helpers', () => {
  it('resolves #RRGGBB, #AARRGGBB, semantic tokens, and rejects unsafe CSS values', () => {
    expect(resolveCssColor('#119EFF')).toBe('#119EFF');
    expect(resolveCssColor('#80ff0000')).toBe('rgba(255, 0, 0, 0.502)');
    expect(resolveCssColor('ios:label')).toContain('light-dark');
    expect(resolveCssColor('rgb(10, 20, 30)')).toBe('rgb(10, 20, 30)');
    expect(resolveCssColor('red; background: url(javascript:alert(1))')).toBeUndefined();
  });

  it('applies surface alpha cleanly to hex and rgba colors', () => {
    expect(applySurfaceAlpha('#ffffff', 0.5)).toBe('rgba(255, 255, 255, 0.5)');
    expect(applySurfaceAlpha('rgba(0, 0, 0, 0.5)', 0.5)).toBe('rgba(0, 0, 0, 0.25)');
    expect(applySurfaceAlpha('#112233', 1)).toBe('#112233');
  });

  it('filters hidden tabs while keeping selected hidden tab and original sourceIndex', () => {
    const visible = resolveVisibleTabs(
      [
        { id: 'home', title: 'Home' },
        { id: 'draft', title: 'Draft', hidden: true },
        { id: 'settings', title: 'Settings' },
      ],
      'home',
    );
    expect(visible.map((e) => [e.tab.id, e.sourceIndex])).toEqual([
      ['home', 0],
      ['settings', 2],
    ]);

    const withSelectedHidden = resolveVisibleTabs(
      [
        { id: 'home', title: 'Home' },
        { id: 'draft', title: 'Draft', hidden: true },
        { id: 'settings', title: 'Settings' },
      ],
      'draft',
    );
    expect(withSelectedHidden.map((e) => [e.tab.id, e.sourceIndex])).toEqual([
      ['home', 0],
      ['draft', 1],
      ['settings', 2],
    ]);
  });

  it('formats numeric and string badges cleanly', () => {
    expect(formatBadgeValue(3)).toBe('3');
    expect(formatBadgeValue(0)).toBeNull();
    expect(formatBadgeValue('New')).toBe('New');
    expect(formatBadgeValue('   ')).toBeNull();
    expect(formatBadgeValue(undefined)).toBeNull();
  });

  it('sanitizes inline SVG markup by stripping scripts/events and namespacing internal IDs case-insensitively', () => {
    env = installMockDom();
    const markup =
      '<svg viewBox="0 0 24 24" onload="alert(1)"><script>alert(1)</script><linearGradient id="GradA"/><path d="M3 3h18" fill="URL(#GradA)" onclick="evil()"/></svg>';
    const first = sanitizeSvgMarkup(markup);
    const second = sanitizeSvgMarkup(markup);
    expect(first).not.toBeNull();
    expect(first.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(first.getAttribute('onload')).toBeNull();
    expect(first.children.map((c) => c.localName)).toEqual(['lineargradient', 'path']);
    expect(first.children[1].getAttribute('onclick')).toBeNull();

    const firstId = first.children[0].getAttribute('id');
    const secondId = second.children[0].getAttribute('id');
    expect(firstId).toMatch(/GradA$/);
    expect(firstId).not.toBe('GradA');
    expect(firstId).not.toBe(secondId);
    expect(first.children[1].getAttribute('fill')).toBe(`url(#${firstId})`);
    expect(second.children[1].getAttribute('fill')).toBe(`url(#${secondId})`);
  });
});

describe('NativeNavigationWeb opt-in webChrome', () => {
  it('stays inset-only by default (no tabbar or navbar DOM mounted)', async () => {
    env = installMockDom();
    const plugin = new NativeNavigationWeb();

    await plugin.configure({ enabled: true });
    const navRes = await plugin.setNavbar({ title: 'Home' });
    const tabRes = await plugin.setTabbar({
      selectedId: 'home',
      tabs: [
        { id: 'home', title: 'Home' },
        { id: 'settings', title: 'Settings' },
      ],
    });

    expect(navRes.insets.navbarHeight).toBe(44);
    expect(tabRes.insets.tabbarHeight).toBe(49);
    expect(env.doc.getElementById(WEB_NAVBAR_ID)).toBeNull();
    expect(env.doc.getElementById(WEB_TABBAR_ID)).toBeNull();
  });

  it('respects per-bar opt-out and emits tabSelect with sourceIndex', async () => {
    env = installMockDom();
    const plugin = new NativeNavigationWeb();
    const selectedEvents = [];
    await plugin.addListener('tabSelect', (ev) => selectedEvents.push(ev));

    await plugin.configure({ enabled: true, webChrome: { navbar: false, tabbar: true } });
    await plugin.setNavbar({ title: 'Home' });
    await plugin.setTabbar({
      selectedId: 'home',
      edgeBlur: true,
      tabs: [
        {
          id: 'home',
          title: 'Home',
          icon: { android: { svg: '<svg viewBox="0 0 24 24"><path d="M3 3h18"/></svg>' } },
        },
        { id: 'hidden-tab', title: 'Hidden', hidden: true },
        {
          id: 'activity',
          title: 'Activity',
          badge: 3,
          icon: { svg: '<svg viewBox="0 0 24 24"><path d="M3 3h18"/></svg>' },
        },
      ],
    });

    expect(env.doc.getElementById(WEB_NAVBAR_ID)).toBeNull();
    const tabbar = env.doc.getElementById(WEB_TABBAR_ID);
    expect(tabbar).not.toBeNull();
    expect(env.doc.getElementById(WEB_EDGE_BLUR_ID)).not.toBeNull();

    const tabs = tabbar.querySelectorAll('[role="tab"]');
    expect(tabs.length).toBe(2);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[1].getAttribute('aria-label')).toBe('Activity, 3');

    // Focus tab before clicking to verify focus survives tabbar rerender
    tabs[1].focus();
    tabs[1].click();
    expect(selectedEvents).toEqual([{ id: 'activity', index: 2, title: 'Activity' }]);

    const updatedActivity = env.doc.getElementById(WEB_TABBAR_ID).querySelector('[data-tab-id="activity"]');
    expect(updatedActivity.getAttribute('aria-selected')).toBe('true');
    expect(env.doc.activeElement).toBe(updatedActivity);

    // Omitting tabs clears the bar and drops opted-in bottom inset
    const cleared = await plugin.setTabbar({ hidden: false });
    expect(cleared.insets.bottom).toBe(0);
    expect(env.doc.getElementById(WEB_TABBAR_ID)).toBeNull();
    expect(env.doc.getElementById(WEB_EDGE_BLUR_ID)).toBeNull();
  });

  it('supports detached trailing tab, curve fallback label, sidebar rail, disabled selected tab, and inert animated hide', async () => {
    env = installMockDom();
    const plugin = new NativeNavigationWeb();
    await plugin.configure({ webChrome: true });

    await plugin.setTabbar({
      selectedId: 'home',
      style: { shape: 'floating', alignment: 'start' },
      tabs: [
        { id: 'home', title: 'Home', enabled: false },
        { id: 'search', title: 'Search', role: 'search' },
      ],
    });
    const floating = env.doc.getElementById(WEB_TABBAR_ID);
    expect(floating.classList.contains('shape-floating')).toBe(true);
    expect(floating.classList.contains('align-start')).toBe(true);
    expect(floating.querySelector('.is-detached')).not.toBeNull();
    // Disabled selected tab must not steal tabIndex=0 from enabled tabs
    expect(floating.querySelector('[data-tab-id="home"]').tabIndex).toBe(-1);
    expect(floating.querySelector('[data-tab-id="search"]').tabIndex).toBe(0);
    expect(env.doc.documentElement.style.getPropertyValue('--cap-native-navigation-bottom')).toBe(
      'calc(env(safe-area-inset-bottom, 0px) + 74px)',
    );

    // Curve shape with icons: false shows fallback label inside center button and mirrors cradle in RTL
    await plugin.setTabbar({
      selectedId: 'home',
      icons: false,
      layoutDirection: 'rtl',
      style: { shape: 'curve', centerItemId: 'capture' },
      tabs: [
        { id: 'home', title: 'Home' },
        { id: 'activity', title: 'Activity' },
        { id: 'capture', title: 'Capture' },
        { id: 'profile', title: 'Profile' },
      ],
    });
    const curve = env.doc.getElementById(WEB_TABBAR_ID);
    expect(curve.classList.contains('shape-curve')).toBe(true);
    expect(curve.style.getPropertyValue('--cap-nn-center-x')).toBe(
      'calc(max(10px, env(safe-area-inset-left, 0px)) + (100% - max(10px, env(safe-area-inset-left, 0px)) - max(10px, env(safe-area-inset-right, 0px))) * 0.375)',
    );
    const centerBtn = curve.querySelector('.is-center');
    expect(centerBtn?.dataset.tabId).toBe('capture');
    expect(centerBtn?.querySelector('.cap-nn-tab-label')?.textContent).toBe('Capture');

    // Animated hide makes the tabbar inert immediately
    await plugin.setTabbar({ hidden: true, animated: true });
    expect(curve.inert).toBe(true);
    expect(curve.getAttribute('aria-hidden')).toBe('true');

    // Re-showing clears inert
    const sidebarRes = await plugin.setTabbar({
      selectedId: 'home',
      layoutDirection: 'rtl',
      style: { shape: 'floating', placement: 'sidebar' },
      tabs: [
        { id: 'home', title: 'Home' },
        { id: 'profile', title: 'Profile' },
      ],
    });
    const sidebar = env.doc.getElementById(WEB_TABBAR_ID);
    expect(sidebar.inert).toBe(false);
    expect(sidebar.classList.contains('shape-sidebar')).toBe(true);
    expect(sidebar.getAttribute('dir')).toBe('rtl');
    expect(sidebarRes.insets.left).toBe(96);
    expect(sidebarRes.insets.bottom).toBe(0);
    expect(env.doc.documentElement.style.getPropertyValue('--cap-native-navigation-left')).toBe(
      'max(96px, calc(env(safe-area-inset-left, 0px) + 84px))',
    );
  });

  it('installs navbar icon styles in navbar-only mode, keeps search input connected, includes subtitle in large inset, and ignores scroll on hidden navbar', async () => {
    env = installMockDom();
    const plugin = new NativeNavigationWeb();
    const backEvents = [];
    const itemEvents = [];
    const segmentEvents = [];
    await plugin.addListener('navbarBack', (ev) => backEvents.push(ev));
    await plugin.addListener('navbarItemTap', (ev) => itemEvents.push(ev));
    await plugin.addListener('navbarSegmentSelect', (ev) => segmentEvents.push(ev));

    await plugin.configure({ webChrome: { navbar: true, tabbar: false } });
    const res = await plugin.setNavbar({
      title: 'Account',
      subtitle: 'Settings',
      large: true,
      backButton: { visible: true, title: 'Back' },
      rightItems: [{ id: 'save', title: 'Save', dock: 'prominent' }],
      search: { placeholder: 'Filter' },
      segments: [
        {
          id: 'scope',
          selectedId: 'general',
          items: [
            { id: 'general', title: 'General' },
            { id: 'billing', title: 'Billing' },
          ],
        },
      ],
    });

    // 44 (bar) + 56 (large title + subtitle) + 52 (search) + 44 (1 segment row) = 196
    expect(res.insets.navbarHeight).toBe(196);
    const navbarStyle = env.doc.getElementById(WEB_NAVBAR_STYLE_ID);
    expect(navbarStyle?.textContent).toContain(`#${WEB_NAVBAR_ID} .cap-nn-icon`);

    const navbar = env.doc.getElementById(WEB_NAVBAR_ID);
    expect(navbar).not.toBeNull();
    const searchForm = env.doc.getElementById(WEB_SEARCH_ID);
    const searchInput = searchForm.querySelector('input');
    searchInput.focus();
    expect(env.doc.activeElement).toBe(searchInput);

    // Same-screen setNavbar keeps the live search form connected and focused
    await plugin.setNavbar({
      title: 'Account',
      subtitle: 'Updated',
      large: true,
      search: { placeholder: 'Filter', text: 'abc' },
      segments: [
        {
          id: 'scope',
          selectedId: 'general',
          items: [
            { id: 'general', title: 'General' },
            { id: 'billing', title: 'Billing' },
          ],
        },
      ],
    });
    expect(env.doc.getElementById(WEB_SEARCH_ID)).toBe(searchForm);
    expect(env.doc.activeElement).toBe(searchInput);

    // Scroll collapse makes navbar inert; hiding navbar stops scroll samples from collapsing it
    await plugin.setNavbar({
      title: 'Scroll',
      large: false,
      subtitle: undefined,
      search: { hidden: true },
      segments: [],
      scrollBehavior: 'both',
    });
    await plugin.reportNavbarScroll({ offsetY: 120, deltaY: 40 });
    expect(env.doc.getElementById(WEB_NAVBAR_ID).inert).toBe(true);

    await plugin.setNavbar({ title: 'Scroll', scrollBehavior: 'both', hidden: true, resetScrollCollapsed: true });
    await plugin.reportNavbarScroll({ offsetY: 200, deltaY: 80 });
    const reshown = await plugin.setNavbar({ title: 'Scroll', scrollBehavior: 'both', hidden: false });
    expect(reshown.insets.navbarHeight).toBe(44);
    expect(env.doc.getElementById(WEB_NAVBAR_ID).inert).toBe(false);

    // Re-set with back button, item, and segment to verify events
    await plugin.setNavbar({
      title: 'Account',
      backButton: { visible: true, title: 'Back' },
      rightItems: [{ id: 'save', title: 'Save', dock: 'prominent' }],
      segments: [
        {
          id: 'scope',
          style: 'scroll',
          selectedId: 'general',
          items: [
            { id: 'general', title: 'General' },
            { id: 'billing', title: 'Billing' },
          ],
        },
      ],
    });
    env.doc.getElementById(WEB_NAVBAR_ID).querySelector('.cap-nn-nav-back').click();
    expect(backEvents).toEqual([{ source: 'navbar' }]);

    const saveBtn = env.doc.getElementById(WEB_NAVBAR_ID).querySelector('[data-nav-item-id="save"]');
    saveBtn.focus();
    saveBtn.click();
    expect(itemEvents).toEqual([{ id: 'save', title: 'Save', placement: 'right' }]);

    // Unrelated tabbar update preserves focus on navbar Save button and segment scroll position
    env.doc.getElementById(WEB_NAVBAR_ID).querySelector('.cap-nn-segment-scroll').scrollLeft = 140;
    await plugin.setTabbar({ hidden: true });
    expect(env.doc.activeElement).toBe(
      env.doc.getElementById(WEB_NAVBAR_ID).querySelector('[data-nav-item-id="save"]'),
    );
    expect(env.doc.getElementById(WEB_NAVBAR_ID).querySelector('.cap-nn-segment-scroll').scrollLeft).toBe(140);

    const billingSeg = env.doc.getElementById(WEB_NAVBAR_ID).querySelector('[data-segment-id="billing"]');
    billingSeg.focus();
    billingSeg.click();
    expect(segmentEvents).toEqual([{ groupId: 'scope', id: 'billing', index: 1 }]);
    expect(env.doc.activeElement).toBe(
      env.doc.getElementById(WEB_NAVBAR_ID).querySelector('[data-segment-id="billing"]'),
    );
    expect(env.doc.getElementById(WEB_NAVBAR_ID).querySelector('.cap-nn-segment-scroll').scrollLeft).toBe(140);

    // Inherited document RTL direction flips horizontal tab keyboard navigation
    env.doc.documentElement.setAttribute('dir', 'rtl');
    await plugin.configure({ webChrome: true });
    await plugin.setTabbar({
      selectedId: 'home',
      tabs: [
        { id: 'home', title: 'Home' },
        { id: 'settings', title: 'Settings' },
      ],
    });
    const tabbarEl = env.doc.getElementById(WEB_TABBAR_ID);
    const homeTab = tabbarEl.querySelector('[data-tab-id="home"]');
    const settingsTab = tabbarEl.querySelector('[data-tab-id="settings"]');
    homeTab.focus();
    tabbarEl.querySelector('.cap-nn-tabbar-track').dispatchKeydown('ArrowLeft');
    expect(env.doc.activeElement).toBe(settingsTab);

    // Viewport safe-area changes re-emit safeAreaChanged with updated numeric insets, and unsubscribe when disabled
    const safeAreaEvents = [];
    await plugin.addListener('safeAreaChanged', (ev) => safeAreaEvents.push(ev.insets));
    env.setSafeArea({ paddingBottom: '34px' });
    env.triggerWindowEvent('resize');
    expect(safeAreaEvents.length).toBe(1);
    expect(safeAreaEvents[0].bottom).toBe(93);

    // Repeat resize with unchanged safe area does not emit again
    env.triggerWindowEvent('resize');
    expect(safeAreaEvents.length).toBe(1);

    // Disabling web chrome removes viewport listeners
    await plugin.configure({ webChrome: false });
    expect((env.windowListeners.get('resize') ?? []).length).toBe(0);
  });
});
