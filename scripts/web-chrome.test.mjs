import { afterEach, describe, expect, it } from 'bun:test';

import {
  WEB_EDGE_BLUR_ID,
  WEB_NAVBAR_ID,
  WEB_SEARCH_ID,
  WEB_TABBAR_ID,
  applySurfaceAlpha,
  formatBadgeValue,
  resolveCssColor,
  resolveVisibleTabs,
  sanitizeSvgMarkup,
} from '../dist/esm/web-chrome.js';
import { NativeNavigationWeb } from '../dist/esm/web.js';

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
    this.tabIndex = 0;
    this.value = '';
    this.placeholder = '';
    this.type = '';
    this.src = '';
    this.alt = '';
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

  replaceChildren(...nodes) {
    for (const child of this.children) {
      child.parentElement = null;
    }
    this.children = [];
    this.append(...nodes);
  }

  remove() {
    if (!this.parentElement) return;
    this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
    this.parentElement = null;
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
    if (this.disabled) return;
    for (const fn of this.listeners.get('click') ?? []) {
      fn({ target: this, preventDefault() {} });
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
  const win = {
    scrollY: 0,
    innerHeight: 844,
    addEventListener() {},
    removeEventListener() {},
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

  // Minimal DOMParser for SVG sanitization tests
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
      if (markup.includes('<path')) {
        const path = new MockElement('path', doc);
        path.setAttribute('d', 'M3 3h18');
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

  it('sanitizes inline SVG markup by stripping scripts and event attributes', () => {
    env = installMockDom();
    const safe = sanitizeSvgMarkup('<svg viewBox="0 0 24 24" onload="alert(1)"><script>alert(1)</script><path d="M3 3h18" onclick="evil()"/></svg>');
    expect(safe).not.toBeNull();
    expect(safe.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(safe.getAttribute('onload')).toBeNull();
    expect(safe.children.map((c) => c.localName)).toEqual(['path']);
    expect(safe.children[0].getAttribute('onclick')).toBeNull();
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
    expect(tabRes.insets.tabbarHeight).toBe(59);
    expect(env.doc.getElementById(WEB_NAVBAR_ID)).toBeNull();
    expect(env.doc.getElementById(WEB_TABBAR_ID)).toBeNull();
  });

  it('mounts interactive tabbar when webChrome is enabled and emits tabSelect with sourceIndex', async () => {
    env = installMockDom();
    const plugin = new NativeNavigationWeb();
    const selectedEvents = [];
    await plugin.addListener('tabSelect', (ev) => selectedEvents.push(ev));

    await plugin.configure({ enabled: true, webChrome: { navbar: false, tabbar: true } });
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

    // Click Activity tab (sourceIndex 2 because index 1 is hidden)
    tabs[1].click();
    expect(selectedEvents).toEqual([{ id: 'activity', index: 2, title: 'Activity' }]);

    // After click, Activity is selected
    const updatedActivity = env.doc.getElementById(WEB_TABBAR_ID).querySelector('[data-tab-id="activity"]');
    expect(updatedActivity.getAttribute('aria-selected')).toBe('true');

    // Hide tabbar removes both tabbar and edge blur
    await plugin.setTabbar({ hidden: true });
    expect(env.doc.getElementById(WEB_TABBAR_ID)).toBeNull();
    expect(env.doc.getElementById(WEB_EDGE_BLUR_ID)).toBeNull();
  });

  it('supports detached trailing tab, curve shape, and sidebar rail placement', async () => {
    env = installMockDom();
    const plugin = new NativeNavigationWeb();
    await plugin.configure({ webChrome: true });

    await plugin.setTabbar({
      selectedId: 'home',
      style: { shape: 'floating', alignment: 'start' },
      tabs: [
        { id: 'home', title: 'Home' },
        { id: 'search', title: 'Search', role: 'search' },
      ],
    });
    const floating = env.doc.getElementById(WEB_TABBAR_ID);
    expect(floating.classList.contains('shape-floating')).toBe(true);
    expect(floating.classList.contains('align-start')).toBe(true);
    expect(floating.querySelector('.is-detached')).not.toBeNull();

    await plugin.setTabbar({
      selectedId: 'home',
      style: { shape: 'curve', centerItemId: 'capture' },
      tabs: [
        { id: 'home', title: 'Home' },
        { id: 'capture', title: 'Capture' },
        { id: 'profile', title: 'Profile' },
      ],
    });
    const curve = env.doc.getElementById(WEB_TABBAR_ID);
    expect(curve.classList.contains('shape-curve')).toBe(true);
    expect(curve.querySelector('.is-center')?.dataset.tabId).toBe('capture');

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
    expect(sidebar.classList.contains('shape-sidebar')).toBe(true);
    expect(sidebar.getAttribute('dir')).toBe('rtl');
    expect(sidebarRes.insets.left).toBe(96);
    expect(sidebarRes.insets.bottom).toBe(0);
  });

  it('mounts navbar with back button, items, search, and segments when webChrome is true', async () => {
    env = installMockDom();
    const plugin = new NativeNavigationWeb();
    const backEvents = [];
    const itemEvents = [];
    const segmentEvents = [];
    await plugin.addListener('navbarBack', (ev) => backEvents.push(ev));
    await plugin.addListener('navbarItemTap', (ev) => itemEvents.push(ev));
    await plugin.addListener('navbarSegmentSelect', (ev) => segmentEvents.push(ev));

    await plugin.configure({ webChrome: true });
    const res = await plugin.setNavbar({
      title: 'Account',
      subtitle: 'Settings',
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

    // 44 (bar) + 52 (search) + 44 (1 segment row) = 140
    expect(res.insets.navbarHeight).toBe(140);
    const navbar = env.doc.getElementById(WEB_NAVBAR_ID);
    expect(navbar).not.toBeNull();
    expect(env.doc.getElementById(WEB_SEARCH_ID)).not.toBeNull();

    navbar.querySelector('.cap-nn-nav-back').click();
    expect(backEvents).toEqual([{ source: 'navbar' }]);

    navbar.querySelector('[data-nav-item-id="save"]').click();
    expect(itemEvents).toEqual([{ id: 'save', title: 'Save', placement: 'right' }]);

    navbar.querySelector('[data-segment-id="billing"]').click();
    expect(segmentEvents).toEqual([{ groupId: 'scope', id: 'billing', index: 1 }]);
  });
});
