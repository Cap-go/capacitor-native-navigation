import type {
  NativeNavigationBarButton,
  NativeNavigationColors,
  NativeNavigationGlassOptions,
  NativeNavigationIcon,
  NativeNavigationNavbarOptions,
  NativeNavigationNavbarSegmentGroup,
  NativeNavigationPlatformStyle,
  NativeNavigationTab,
  NativeNavigationTabbarOptions,
  NativeNavigationTabbarStyle,
} from './definitions';

export const WEB_NAVBAR_ID = 'cap-native-navigation-navbar';
export const WEB_NAVBAR_STYLE_ID = 'cap-native-navigation-navbar-style';
export const WEB_TABBAR_ID = 'cap-native-navigation-tabbar';
export const WEB_TABBAR_STYLE_ID = 'cap-native-navigation-tabbar-style';
export const WEB_EDGE_BLUR_ID = 'cap-native-navigation-edge-blur';
export const WEB_SEARCH_ID = 'cap-native-navigation-search';
export const WEB_SEARCH_STYLE_ID = 'cap-native-navigation-search-style';
export const LARGE_TITLE_ROW_HEIGHT = 48;
export const LARGE_TITLE_WITH_SUBTITLE_ROW_HEIGHT = 56;

const SVG_NS = 'http://www.w3.org/2000/svg';

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
  'defs',
  'lineargradient',
  'radialgradient',
  'stop',
  'clippath',
  'mask',
  'title',
]);

const ALLOWED_SVG_ATTRS = new Map<string, string>([
  ['viewbox', 'viewBox'],
  ['preserveaspectratio', 'preserveAspectRatio'],
  ['fill', 'fill'],
  ['fill-opacity', 'fill-opacity'],
  ['fill-rule', 'fill-rule'],
  ['stroke', 'stroke'],
  ['stroke-width', 'stroke-width'],
  ['stroke-linecap', 'stroke-linecap'],
  ['stroke-linejoin', 'stroke-linejoin'],
  ['stroke-miterlimit', 'stroke-miterlimit'],
  ['stroke-dasharray', 'stroke-dasharray'],
  ['stroke-dashoffset', 'stroke-dashoffset'],
  ['stroke-opacity', 'stroke-opacity'],
  ['opacity', 'opacity'],
  ['d', 'd'],
  ['cx', 'cx'],
  ['cy', 'cy'],
  ['r', 'r'],
  ['rx', 'rx'],
  ['ry', 'ry'],
  ['x', 'x'],
  ['y', 'y'],
  ['x1', 'x1'],
  ['y1', 'y1'],
  ['x2', 'x2'],
  ['y2', 'y2'],
  ['width', 'width'],
  ['height', 'height'],
  ['points', 'points'],
  ['transform', 'transform'],
  ['clip-rule', 'clip-rule'],
  ['clip-path', 'clip-path'],
  ['mask', 'mask'],
  ['id', 'id'],
  ['offset', 'offset'],
  ['stop-color', 'stop-color'],
  ['stop-opacity', 'stop-opacity'],
  ['gradientunits', 'gradientUnits'],
  ['gradienttransform', 'gradientTransform'],
]);

const SEMANTIC_COLORS: Record<string, string> = {
  'ios:label': 'light-dark(#111827, #f8fafc)',
  'system:label': 'light-dark(#111827, #f8fafc)',
  'ios:secondaryLabel': 'light-dark(#64748b, #94a3b8)',
  'system:secondaryLabel': 'light-dark(#64748b, #94a3b8)',
  'ios:systemBackground': 'light-dark(#ffffff, #141821)',
  'system:background': 'light-dark(#ffffff, #141821)',
  'ios:secondarySystemBackground': 'light-dark(#f1f5f9, #1e293b)',
  'system:secondaryBackground': 'light-dark(#f1f5f9, #1e293b)',
};

const SAFE_COLOR_FN_RE = /^(rgba?|hsla?)\(\s*[0-9.%,\s/+-]+\)$/i;
const SAFE_NAMED_COLOR_RE = /^[a-z]{3,24}$/i;
const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const SAFE_IMG_DATA_RE = /^data:image\/(png|jpeg|jpg|webp|gif|avif);/i;
const LOCAL_URL_REF_RE = /^url\(#([-_a-zA-Z0-9]+)\)$/i;

let svgInstanceCounter = 0;

export function resolveCssColor(value?: string): string | undefined {
  if (!value) {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  if (trimmed in SEMANTIC_COLORS) {
    return SEMANTIC_COLORS[trimmed];
  }
  const hexMatch = HEX_RE.exec(trimmed);
  if (hexMatch) {
    const hex = hexMatch[1];
    if (hex.length === 8) {
      // NativeNavigationColors uses #AARRGGBB for 8-digit hex strings.
      const alpha = parseInt(hex.slice(0, 2), 16) / 255;
      const red = parseInt(hex.slice(2, 4), 16);
      const green = parseInt(hex.slice(4, 6), 16);
      const blue = parseInt(hex.slice(6, 8), 16);
      return `rgba(${red}, ${green}, ${blue}, ${Number(alpha.toFixed(3))})`;
    }
    return `#${hex}`;
  }
  if (SAFE_COLOR_FN_RE.test(trimmed) || SAFE_NAMED_COLOR_RE.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function applySurfaceAlpha(color: string | undefined, alpha: number): string | undefined {
  if (!color) {
    return undefined;
  }
  const clamped = Math.max(0, Math.min(1, alpha));
  if (clamped >= 0.999) {
    return color;
  }
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color);
  if (hexMatch) {
    const hex = hexMatch[1];
    const expanded = hex.length === 3 ? `${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}` : hex;
    const red = parseInt(expanded.slice(0, 2), 16);
    const green = parseInt(expanded.slice(2, 4), 16);
    const blue = parseInt(expanded.slice(4, 6), 16);
    return `rgba(${red}, ${green}, ${blue}, ${Number(clamped.toFixed(3))})`;
  }
  const rgbaMatch = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9.]+)\s*\)$/i.exec(color);
  if (rgbaMatch) {
    const nextAlpha = Math.max(0, Math.min(1, Number(rgbaMatch[4]) * clamped));
    return `rgba(${rgbaMatch[1]}, ${rgbaMatch[2]}, ${rgbaMatch[3]}, ${Number(nextAlpha.toFixed(3))})`;
  }
  return `color-mix(in srgb, ${color} ${Math.round(clamped * 100)}%, transparent)`;
}

function isSafeImageSrc(src: string): boolean {
  const trimmed = src.trim();
  if (!trimmed) {
    return false;
  }
  if (trimmed.startsWith('/') || trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return !trimmed.startsWith('//');
  }
  if (SAFE_IMG_DATA_RE.test(trimmed)) {
    return true;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return true;
  }
  // Allow plain relative asset paths with no scheme (e.g. "assets/icon.png").
  return !/^[a-z][a-z0-9+.-]*:/i.test(trimmed);
}

function cloneSafeSvgNode(source: Element, idPrefix: string): Element | null {
  const tag = source.localName.toLowerCase();
  if (!ALLOWED_SVG_TAGS.has(tag)) {
    return null;
  }
  const target = document.createElementNS(
    SVG_NS,
    tag === 'lineargradient'
      ? 'linearGradient'
      : tag === 'radialgradient'
        ? 'radialGradient'
        : tag === 'clippath'
          ? 'clipPath'
          : tag,
  );

  for (const attr of Array.from(source.attributes)) {
    const key = attr.name.toLowerCase();
    const canonical = ALLOWED_SVG_ATTRS.get(key);
    if (!canonical) {
      continue;
    }
    let value = attr.value.trim();
    if (!value) {
      continue;
    }
    if (key === 'id') {
      value = `${idPrefix}${value}`;
    } else if (
      (key === 'clip-path' || key === 'mask' || key === 'fill' || key === 'stroke') &&
      value.toLowerCase().includes('url(')
    ) {
      const refMatch = LOCAL_URL_REF_RE.exec(value);
      if (!refMatch) {
        continue;
      }
      value = `url(#${idPrefix}${refMatch[1]})`;
    }
    target.setAttribute(canonical, value);
  }

  for (const child of Array.from(source.children)) {
    const safeChild = cloneSafeSvgNode(child, idPrefix);
    if (safeChild) {
      target.append(safeChild);
    }
  }
  return target;
}

export function sanitizeSvgMarkup(markup: string): SVGElement | null {
  if (typeof DOMParser === 'undefined' || typeof document === 'undefined') {
    return null;
  }
  const trimmed = markup.trim();
  if (!trimmed || !trimmed.toLowerCase().includes('<svg')) {
    return null;
  }
  try {
    const parsed = new DOMParser().parseFromString(trimmed, 'image/svg+xml');
    if (parsed.querySelector('parsererror')) {
      return null;
    }
    const root = parsed.documentElement;
    if (!root || root.localName.toLowerCase() !== 'svg') {
      return null;
    }
    const idPrefix = `cap-nn-svg-${++svgInstanceCounter}-`;
    const safeRoot = cloneSafeSvgNode(root, idPrefix);
    if (!safeRoot) {
      return null;
    }
    safeRoot.setAttribute('aria-hidden', 'true');
    safeRoot.setAttribute('focusable', 'false');
    return safeRoot as unknown as SVGElement;
  } catch {
    return null;
  }
}

export function resolveWebIconElement(
  icon: NativeNavigationIcon | undefined,
  platformStyle: NativeNavigationPlatformStyle = 'auto',
  defaultSize = 24,
): HTMLElement | null {
  if (!icon || typeof document === 'undefined') {
    return null;
  }

  const svgMarkup =
    icon.svg ?? (platformStyle === 'ios' ? (icon.ios?.svg ?? icon.android?.svg) : (icon.android?.svg ?? icon.ios?.svg));

  const width = icon.width && icon.width > 0 ? icon.width : defaultSize;
  const height = icon.height && icon.height > 0 ? icon.height : defaultSize;

  if (svgMarkup) {
    const svg = sanitizeSvgMarkup(svgMarkup);
    if (svg) {
      const wrapper = document.createElement('span');
      wrapper.className = 'cap-nn-icon';
      wrapper.setAttribute('aria-hidden', 'true');
      wrapper.style.width = `${width}px`;
      wrapper.style.height = `${height}px`;
      wrapper.append(svg);
      return wrapper;
    }
  }

  if (icon.src && isSafeImageSrc(icon.src)) {
    const wrapper = document.createElement('span');
    wrapper.className = 'cap-nn-icon';
    wrapper.setAttribute('aria-hidden', 'true');
    wrapper.style.width = `${width}px`;
    wrapper.style.height = `${height}px`;
    const img = document.createElement('img');
    img.src = icon.src.trim();
    img.alt = '';
    img.draggable = false;
    img.setAttribute('aria-hidden', 'true');
    wrapper.append(img);
    return wrapper;
  }

  return null;
}

function createBackIconSvg(role: 'back' | 'close'): SVGElement | null {
  if (role === 'close') {
    return sanitizeSvgMarkup(
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
    );
  }
  return sanitizeSvgMarkup(
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
  );
}

export interface VisibleTabEntry {
  tab: NativeNavigationTab;
  sourceIndex: number;
}

export function resolveVisibleTabs(
  tabs: NativeNavigationTab[] | undefined,
  selectedId: string | undefined,
): VisibleTabEntry[] {
  if (!tabs || tabs.length === 0) {
    return [];
  }
  const result: VisibleTabEntry[] = [];
  tabs.forEach((tab, sourceIndex) => {
    if (!tab.hidden || tab.id === selectedId) {
      result.push({ tab, sourceIndex });
    }
  });
  return result;
}

export function formatBadgeValue(badge: string | number | undefined): string | null {
  if (badge === undefined || badge === null) {
    return null;
  }
  if (typeof badge === 'number') {
    return badge > 0 ? String(badge) : null;
  }
  const trimmed = badge.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function shouldShowTabLabel(
  options: NativeNavigationTabbarOptions,
  selected: boolean,
  minimized: boolean,
  hasIcon: boolean,
): boolean {
  if (minimized && hasIcon) {
    return false;
  }
  const mode = options.labelVisibilityMode;
  if (mode === 'labeled') {
    return true;
  }
  if (mode === 'unlabeled') {
    return !hasIcon;
  }
  if (mode === 'selected') {
    return selected || !hasIcon;
  }
  if (options.labels === false) {
    return !hasIcon;
  }
  return true;
}

export interface TabbarChromeSyncParams {
  visible: boolean;
  tabbar: NativeNavigationTabbarOptions;
  colors: NativeNavigationColors;
  glass: NativeNavigationGlassOptions;
  platformStyle: NativeNavigationPlatformStyle;
  minimized: boolean;
  barHeight: number;
  bottomGap: number;
  totalHeight: number;
  onSelect: (entry: VisibleTabEntry) => void;
}

export interface NavbarChromeSyncParams {
  visible: boolean;
  collapsed: boolean;
  navbar: NativeNavigationNavbarOptions;
  colors: NativeNavigationColors;
  glass: NativeNavigationGlassOptions;
  platformStyle: NativeNavigationPlatformStyle;
  sidebarEdges: { left: number; right: number };
  searchElement: HTMLFormElement | null;
  onBack: () => void;
  onItemTap: (item: NativeNavigationBarButton, placement: 'left' | 'right') => void;
  onSegmentSelect: (group: NativeNavigationNavbarSegmentGroup, itemId: string, index: number) => void;
}

export class WebChromeRenderer {
  private tabbarHideTimer: ReturnType<typeof setTimeout> | null = null;

  ensureTabbarStyles(): void {
    if (typeof document === 'undefined' || document.getElementById(WEB_TABBAR_STYLE_ID)) {
      return;
    }
    const style = document.createElement('style');
    style.id = WEB_TABBAR_STYLE_ID;
    style.textContent = `
      #${WEB_EDGE_BLUR_ID} {
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        z-index: 29;
        pointer-events: none;
        -webkit-backdrop-filter: blur(14px);
        backdrop-filter: blur(14px);
        -webkit-mask-image: linear-gradient(to top, #000 0%, #000 55%, transparent 100%);
        mask-image: linear-gradient(to top, #000 0%, #000 55%, transparent 100%);
        transition: opacity 180ms cubic-bezier(0.23, 1, 0.32, 1);
      }
      #${WEB_TABBAR_ID} {
        --cap-nn-tint: #0a84ff;
        --cap-nn-inactive: light-dark(#64748b, #94a3b8);
        --cap-nn-bg: light-dark(rgba(255, 255, 255, 0.88), rgba(20, 24, 33, 0.86));
        --cap-nn-border: light-dark(rgba(17, 24, 39, 0.08), rgba(255, 255, 255, 0.12));
        --cap-nn-shadow: 0 18px 42px rgba(15, 23, 42, 0.18);
        --cap-nn-indicator: color-mix(in srgb, var(--cap-nn-tint) 14%, transparent);
        --cap-nn-badge-bg: #ff3b30;
        --cap-nn-badge-text: #ffffff;
        --cap-nn-blur: 18px;
        --cap-nn-bar-height: 64px;
        --cap-nn-radius: 32px;
        --cap-nn-margin: 24px;
        --cap-nn-max-width: 430px;
        --cap-nn-bottom-gap: 10px;
        --cap-nn-center-diameter: 56px;
        --cap-nn-center-lift: 28px;
        --cap-nn-center-bg: var(--cap-nn-tint);
        --cap-nn-center-fg: #ffffff;
        position: fixed;
        z-index: 30;
        box-sizing: border-box;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
        color: var(--cap-nn-inactive);
        pointer-events: none;
        user-select: none;
        -webkit-user-select: none;
        transition: opacity 180ms cubic-bezier(0.23, 1, 0.32, 1), transform 200ms cubic-bezier(0.23, 1, 0.32, 1);
      }
      #${WEB_TABBAR_ID} * {
        box-sizing: border-box;
      }
      #${WEB_TABBAR_ID}.is-hiding {
        opacity: 0;
        transform: translateY(12px);
        pointer-events: none;
      }
      #${WEB_TABBAR_ID}.is-hiding * {
        pointer-events: none !important;
      }
      #${WEB_TABBAR_ID}.shape-floating {
        left: 0;
        right: 0;
        bottom: calc(env(safe-area-inset-bottom, 0px) + var(--cap-nn-bottom-gap));
        display: flex;
        justify-content: center;
        padding-left: max(var(--cap-nn-margin), env(safe-area-inset-left, 0px));
        padding-right: max(var(--cap-nn-margin), env(safe-area-inset-right, 0px));
      }
      #${WEB_TABBAR_ID}.shape-floating.align-start {
        justify-content: flex-start;
      }
      #${WEB_TABBAR_ID}.shape-floating.align-end {
        justify-content: flex-end;
      }
      #${WEB_TABBAR_ID}.shape-floating .cap-nn-tabbar-track {
        display: flex;
        align-items: stretch;
        gap: 10px;
        width: min(100%, var(--cap-nn-max-width));
        height: var(--cap-nn-bar-height);
        pointer-events: none;
        transition: height 180ms cubic-bezier(0.23, 1, 0.32, 1);
      }
      #${WEB_TABBAR_ID}.shape-floating.is-minimized .cap-nn-tabbar-track {
        height: max(46px, calc(var(--cap-nn-bar-height) - 14px));
      }
      #${WEB_TABBAR_ID}.shape-floating .cap-nn-tabbar-capsule {
        flex: 1 1 auto;
        min-width: 0;
        display: grid;
        grid-template-columns: repeat(var(--cap-nn-tab-count, 1), minmax(0, 1fr));
        align-items: stretch;
        gap: 2px;
        padding: 4px;
        border-radius: var(--cap-nn-radius);
        background: var(--cap-nn-bg);
        box-shadow: var(--cap-nn-shadow), inset 0 0 0 1px var(--cap-nn-border);
        -webkit-backdrop-filter: blur(var(--cap-nn-blur));
        backdrop-filter: blur(var(--cap-nn-blur));
        pointer-events: auto;
      }
      #${WEB_TABBAR_ID}.shape-floating .cap-nn-tab-item.is-detached {
        flex: 0 0 var(--cap-nn-bar-height);
        width: var(--cap-nn-bar-height);
        height: 100%;
        border-radius: 999px;
        background: var(--cap-nn-bg);
        box-shadow: var(--cap-nn-shadow), inset 0 0 0 1px var(--cap-nn-border);
        -webkit-backdrop-filter: blur(var(--cap-nn-blur));
        backdrop-filter: blur(var(--cap-nn-blur));
        color: var(--cap-nn-tint);
        pointer-events: auto;
      }
      #${WEB_TABBAR_ID}.shape-floating.is-minimized .cap-nn-tab-item.is-detached {
        flex-basis: max(46px, calc(var(--cap-nn-bar-height) - 14px));
        width: max(46px, calc(var(--cap-nn-bar-height) - 14px));
      }
      #${WEB_TABBAR_ID}.shape-sidebar {
        top: max(12px, env(safe-area-inset-top, 0px));
        bottom: max(12px, env(safe-area-inset-bottom, 0px));
        right: max(12px, env(safe-area-inset-right, 0px));
        left: auto;
        width: 84px;
        display: flex;
      }
      #${WEB_TABBAR_ID}.shape-sidebar[dir="rtl"] {
        right: auto;
        left: max(12px, env(safe-area-inset-left, 0px));
      }
      #${WEB_TABBAR_ID}.shape-sidebar .cap-nn-tabbar-track {
        display: flex;
        flex: 1;
        width: 100%;
        min-height: 0;
      }
      #${WEB_TABBAR_ID}.shape-sidebar .cap-nn-tabbar-capsule {
        flex: 1;
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
        gap: 4px;
        min-height: 0;
        overflow-y: auto;
        padding: 8px;
        border-radius: 28px;
        background: var(--cap-nn-bg);
        box-shadow: var(--cap-nn-shadow), inset 0 0 0 1px var(--cap-nn-border);
        -webkit-backdrop-filter: blur(var(--cap-nn-blur));
        backdrop-filter: blur(var(--cap-nn-blur));
        pointer-events: auto;
      }
      #${WEB_TABBAR_ID}.shape-sidebar .cap-nn-tab-item {
        flex: 0 0 auto;
        min-height: 52px;
        padding: 6px 4px;
        border-radius: 16px;
      }
      #${WEB_TABBAR_ID}.shape-sidebar .cap-nn-tab-item:first-child {
        margin-top: auto;
      }
      #${WEB_TABBAR_ID}.shape-sidebar .cap-nn-tab-item:last-child {
        margin-bottom: auto;
      }
      #${WEB_TABBAR_ID}.shape-curve {
        left: 0;
        right: 0;
        bottom: var(--cap-nn-bottom-gap);
        display: flex;
        justify-content: center;
      }
      #${WEB_TABBAR_ID}.shape-curve .cap-nn-tabbar-track {
        position: relative;
        width: var(--cap-nn-curve-width, 100%);
        padding-top: var(--cap-nn-center-lift);
        pointer-events: none;
        filter: drop-shadow(0 -10px 24px rgba(15, 23, 42, 0.12));
      }
      #${WEB_TABBAR_ID}.shape-curve .cap-nn-tabbar-capsule {
        position: relative;
        display: grid;
        grid-template-columns: repeat(var(--cap-nn-tab-count, 1), minmax(0, 1fr));
        align-items: center;
        min-height: calc(var(--cap-nn-bar-height) + env(safe-area-inset-bottom, 0px));
        padding: 4px max(10px, env(safe-area-inset-right, 0px)) calc(4px + env(safe-area-inset-bottom, 0px))
          max(10px, env(safe-area-inset-left, 0px));
        border-radius: var(--cap-nn-radius);
        background: var(--cap-nn-bg);
        box-shadow: inset 0 1px 0 var(--cap-nn-border);
        -webkit-backdrop-filter: blur(var(--cap-nn-blur));
        backdrop-filter: blur(var(--cap-nn-blur));
        pointer-events: auto;
      }
      #${WEB_TABBAR_ID}.shape-curve .cap-nn-curve-cradle {
        position: absolute;
        left: var(--cap-nn-center-x, 50%);
        top: calc(var(--cap-nn-center-lift) - (var(--cap-nn-center-diameter) / 2) - 4px);
        width: calc(var(--cap-nn-center-diameter) + 12px);
        height: calc((var(--cap-nn-center-diameter) + 12px) / 2);
        border-radius: 999px 999px 0 0;
        background: var(--cap-nn-bg);
        transform: translateX(-50%);
        pointer-events: none;
        z-index: 0;
      }
      #${WEB_TABBAR_ID} .cap-nn-tab-item {
        position: relative;
        z-index: 1;
        appearance: none;
        -webkit-appearance: none;
        border: 0;
        margin: 0;
        padding: 4px 6px;
        min-width: 0;
        border-radius: calc(var(--cap-nn-radius) - 4px);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 3px;
        background: transparent;
        color: var(--cap-nn-inactive);
        font: inherit;
        cursor: pointer;
        touch-action: manipulation;
        -webkit-tap-highlight-color: transparent;
        transition:
          color 150ms cubic-bezier(0.23, 1, 0.32, 1),
          background-color 150ms cubic-bezier(0.23, 1, 0.32, 1),
          transform 120ms cubic-bezier(0.23, 1, 0.32, 1);
      }
      #${WEB_TABBAR_ID}.shape-curve .cap-nn-tab-item:not(.is-center) {
        border-radius: 12px;
      }
      #${WEB_TABBAR_ID} .cap-nn-tab-item:not(.is-center) .cap-nn-icon {
        max-width: 24px;
        max-height: 24px;
      }
      #${WEB_TABBAR_ID}.is-compact .cap-nn-tab-item:not(.is-center) .cap-nn-icon {
        max-width: 20px;
        max-height: 20px;
      }
      #${WEB_TABBAR_ID}.is-compact .cap-nn-tab-item {
        padding: 2px 6px;
        gap: 2px;
      }
      #${WEB_TABBAR_ID}.is-compact .cap-nn-tab-label {
        font-size: 10px;
      }
      #${WEB_TABBAR_ID} .cap-nn-tab-item:active:not(:disabled) {
        transform: scale(0.95);
      }
      #${WEB_TABBAR_ID} .cap-nn-tab-item:focus-visible {
        outline: 2px solid var(--cap-nn-tint);
        outline-offset: -2px;
      }
      #${WEB_TABBAR_ID} .cap-nn-tab-item:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }
      #${WEB_TABBAR_ID} .cap-nn-tab-item.is-selected:not(.is-center) {
        color: var(--cap-nn-tint);
        background: var(--cap-nn-indicator);
      }
      #${WEB_TABBAR_ID}.no-indicator .cap-nn-tab-item.is-selected:not(.is-center) {
        background: transparent;
      }
      #${WEB_TABBAR_ID} .cap-nn-tab-item.is-detached.is-selected {
        background: var(--cap-nn-bg);
        box-shadow:
          var(--cap-nn-shadow),
          inset 0 0 0 2px var(--cap-nn-tint);
      }
      #${WEB_TABBAR_ID} .cap-nn-tab-item.is-center {
        width: var(--cap-nn-center-diameter);
        height: var(--cap-nn-center-diameter);
        padding: 4px;
        border-radius: 50%;
        justify-self: center;
        align-self: start;
        margin-top: calc(-1 * var(--cap-nn-center-lift));
        background: var(--cap-nn-center-bg);
        color: var(--cap-nn-center-fg);
        box-shadow: 0 8px 20px rgba(15, 23, 42, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.28);
      }
      #${WEB_TABBAR_ID} .cap-nn-tab-item.is-center .cap-nn-tab-label {
        color: var(--cap-nn-center-fg);
        font-size: 10px;
      }
      #${WEB_TABBAR_ID} .cap-nn-icon-wrap {
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 auto;
      }
      #${WEB_TABBAR_ID} .cap-nn-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 0;
      }
      #${WEB_TABBAR_ID} .cap-nn-icon svg,
      #${WEB_TABBAR_ID} .cap-nn-icon img {
        width: 100%;
        height: 100%;
        object-fit: contain;
        display: block;
      }
      #${WEB_TABBAR_ID} .cap-nn-tab-label {
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 11px;
        font-weight: 600;
        line-height: 1.1;
      }
      #${WEB_TABBAR_ID} .cap-nn-tab-badge {
        position: absolute;
        top: -5px;
        inset-inline-end: -10px;
        min-width: 17px;
        height: 17px;
        padding: 0 5px;
        border-radius: 999px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: var(--cap-nn-badge-bg);
        color: var(--cap-nn-badge-text);
        font-size: 10px;
        font-weight: 700;
        line-height: 1;
        font-variant-numeric: tabular-nums;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
      }
      @media (prefers-reduced-motion: reduce) {
        #${WEB_EDGE_BLUR_ID},
        #${WEB_TABBAR_ID},
        #${WEB_TABBAR_ID} .cap-nn-tabbar-track,
        #${WEB_TABBAR_ID} .cap-nn-tab-item {
          transition: none;
        }
      }
    `;
    document.head.append(style);
  }

  ensureNavbarStyles(): void {
    if (typeof document === 'undefined' || document.getElementById(WEB_NAVBAR_STYLE_ID)) {
      return;
    }
    const style = document.createElement('style');
    style.id = WEB_NAVBAR_STYLE_ID;
    style.textContent = `
      #${WEB_NAVBAR_ID} {
        --cap-nn-nav-tint: #0a84ff;
        --cap-nn-nav-fg: light-dark(#111827, #f8fafc);
        --cap-nn-nav-muted: light-dark(#64748b, #94a3b8);
        --cap-nn-nav-bg: light-dark(rgba(255, 255, 255, 0.86), rgba(16, 19, 26, 0.86));
        --cap-nn-nav-border: light-dark(rgba(17, 24, 39, 0.08), rgba(255, 255, 255, 0.1));
        --cap-nn-nav-blur: 18px;
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        z-index: 31;
        box-sizing: border-box;
        padding-top: env(safe-area-inset-top, 0px);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
        color: var(--cap-nn-nav-fg);
        background: var(--cap-nn-nav-bg);
        box-shadow: inset 0 -1px 0 var(--cap-nn-nav-border);
        -webkit-backdrop-filter: blur(var(--cap-nn-nav-blur));
        backdrop-filter: blur(var(--cap-nn-nav-blur));
        transition: transform 200ms cubic-bezier(0.23, 1, 0.32, 1), opacity 180ms cubic-bezier(0.23, 1, 0.32, 1);
      }
      #${WEB_NAVBAR_ID} * {
        box-sizing: border-box;
      }
      #${WEB_NAVBAR_ID}.is-collapsed {
        transform: translateY(-100%);
        opacity: 0;
        pointer-events: none;
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-bar {
        position: relative;
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
        align-items: center;
        gap: 8px;
        height: 44px;
        padding-left: max(12px, env(safe-area-inset-left, 0px));
        padding-right: max(12px, env(safe-area-inset-right, 0px));
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-leading,
      #${WEB_NAVBAR_ID} .cap-nn-nav-trailing {
        display: flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-leading {
        justify-content: flex-start;
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-trailing {
        justify-content: flex-end;
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-center {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        min-width: 0;
        max-width: min(56vw, 320px);
        text-align: center;
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-title {
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 17px;
        font-weight: 600;
        line-height: 1.2;
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-subtitle {
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 11px;
        font-weight: 500;
        line-height: 1.15;
        color: var(--cap-nn-nav-muted);
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-btn {
        appearance: none;
        -webkit-appearance: none;
        border: 0;
        margin: 0;
        padding: 6px 8px;
        min-height: 36px;
        min-width: 36px;
        border-radius: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        background: transparent;
        color: var(--cap-nn-nav-tint);
        font: inherit;
        font-size: 15px;
        font-weight: 500;
        line-height: 1;
        cursor: pointer;
        white-space: nowrap;
        touch-action: manipulation;
        -webkit-tap-highlight-color: transparent;
        transition: background-color 140ms ease, opacity 140ms ease;
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-btn:hover:not(:disabled) {
        background: color-mix(in srgb, var(--cap-nn-nav-tint) 10%, transparent);
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-btn:focus-visible {
        outline: 2px solid var(--cap-nn-nav-tint);
        outline-offset: 1px;
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-btn:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-btn.is-prominent {
        background: var(--cap-nn-nav-tint);
        color: #ffffff;
        font-weight: 600;
        padding-inline: 12px;
        border-radius: 999px;
      }
      #${WEB_NAVBAR_ID} .cap-nn-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 0;
        flex: 0 0 auto;
      }
      #${WEB_NAVBAR_ID} .cap-nn-icon svg,
      #${WEB_NAVBAR_ID} .cap-nn-icon img {
        width: 100%;
        height: 100%;
        object-fit: contain;
        display: block;
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-large {
        display: flex;
        flex-direction: column;
        justify-content: center;
        height: ${LARGE_TITLE_ROW_HEIGHT}px;
        padding: 2px max(16px, env(safe-area-inset-right, 0px)) 6px max(16px, env(safe-area-inset-left, 0px));
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-large.has-subtitle {
        height: ${LARGE_TITLE_WITH_SUBTITLE_ROW_HEIGHT}px;
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-large-title {
        margin: 0;
        font-size: 28px;
        font-weight: 700;
        letter-spacing: -0.02em;
        line-height: 1.15;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-search-slot {
        display: flex;
        align-items: center;
        height: 52px;
        padding-left: max(16px, env(safe-area-inset-left, 0px));
        padding-right: max(16px, env(safe-area-inset-right, 0px));
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-search-slot #${WEB_SEARCH_ID} {
        position: static;
        width: 100%;
        height: 100%;
        top: auto;
        left: auto;
        right: auto;
      }
      #${WEB_NAVBAR_ID} .cap-nn-nav-segments {
        display: flex;
        flex-direction: column;
      }
      #${WEB_NAVBAR_ID} .cap-nn-segment-row {
        display: flex;
        align-items: center;
        height: 44px;
        padding: 4px max(16px, env(safe-area-inset-right, 0px)) 6px max(16px, env(safe-area-inset-left, 0px));
      }
      #${WEB_NAVBAR_ID} .cap-nn-segment-control {
        display: grid;
        grid-auto-flow: column;
        grid-auto-columns: minmax(0, 1fr);
        width: 100%;
        padding: 2px;
        border-radius: 10px;
        background: light-dark(rgba(120, 120, 128, 0.14), rgba(120, 120, 128, 0.28));
      }
      #${WEB_NAVBAR_ID} .cap-nn-segment-scroll {
        display: flex;
        align-items: center;
        gap: 6px;
        width: 100%;
        overflow-x: auto;
        scrollbar-width: none;
        -webkit-overflow-scrolling: touch;
      }
      #${WEB_NAVBAR_ID} .cap-nn-segment-scroll::-webkit-scrollbar {
        display: none;
      }
      #${WEB_NAVBAR_ID} .cap-nn-segment-item {
        appearance: none;
        -webkit-appearance: none;
        border: 0;
        margin: 0;
        min-width: 0;
        height: 30px;
        padding: 0 12px;
        border-radius: 8px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        background: transparent;
        color: var(--cap-nn-nav-fg);
        font: inherit;
        font-size: 13px;
        font-weight: 500;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        cursor: pointer;
        touch-action: manipulation;
        -webkit-tap-highlight-color: transparent;
      }
      #${WEB_NAVBAR_ID} .cap-nn-segment-scroll .cap-nn-segment-item {
        flex: 0 0 auto;
        border-radius: 999px;
        background: light-dark(rgba(120, 120, 128, 0.12), rgba(120, 120, 128, 0.24));
      }
      #${WEB_NAVBAR_ID} .cap-nn-segment-item.is-selected {
        background: light-dark(#ffffff, rgba(255, 255, 255, 0.16));
        color: var(--cap-nn-nav-tint);
        font-weight: 600;
        box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12);
      }
      #${WEB_NAVBAR_ID} .cap-nn-segment-scroll .cap-nn-segment-item.is-selected {
        background: var(--cap-nn-nav-tint);
        color: #ffffff;
        box-shadow: none;
      }
      #${WEB_NAVBAR_ID} .cap-nn-segment-item:focus-visible {
        outline: 2px solid var(--cap-nn-nav-tint);
        outline-offset: 1px;
      }
      #${WEB_NAVBAR_ID} .cap-nn-segment-item:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }
      @media (prefers-reduced-motion: reduce) {
        #${WEB_NAVBAR_ID} {
          transition: none;
        }
      }
    `;
    document.head.append(style);
  }

  private clearTabbarHideTimer(): void {
    if (this.tabbarHideTimer !== null) {
      clearTimeout(this.tabbarHideTimer);
      this.tabbarHideTimer = null;
    }
  }

  private removeEdgeBlur(): void {
    if (typeof document === 'undefined') {
      return;
    }
    document.getElementById(WEB_EDGE_BLUR_ID)?.remove();
  }

  syncTabbar(params: TabbarChromeSyncParams): void {
    if (typeof document === 'undefined') {
      return;
    }

    const { visible, tabbar, colors, glass, platformStyle, minimized, barHeight, bottomGap, totalHeight, onSelect } =
      params;
    const visibleEntries = resolveVisibleTabs(tabbar.tabs, tabbar.selectedId);
    const shouldMount = visible && visibleEntries.length > 0;
    const existing = document.getElementById(WEB_TABBAR_ID);

    if (!shouldMount) {
      this.removeEdgeBlur();
      if (!existing) {
        return;
      }
      this.clearTabbarHideTimer();
      if (tabbar.animated) {
        existing.classList.add('is-hiding');
        this.setInert(existing, true);
        this.tabbarHideTimer = setTimeout(() => {
          this.tabbarHideTimer = null;
          document.getElementById(WEB_TABBAR_ID)?.remove();
        }, 180);
      } else {
        existing.remove();
      }
      return;
    }

    this.clearTabbarHideTimer();
    this.ensureTabbarStyles();

    const styleConfig: NativeNavigationTabbarStyle = tabbar.style ?? {};
    const isCurve = styleConfig.shape === 'curve';
    const isSidebar = !isCurve && styleConfig.placement === 'sidebar';
    const shapeClass = isSidebar ? 'shape-sidebar' : isCurve ? 'shape-curve' : 'shape-floating';
    const alignment = styleConfig.alignment ?? 'center';

    let nav = existing as HTMLElement | null;
    if (!nav) {
      nav = document.createElement('nav');
      nav.id = WEB_TABBAR_ID;
      nav.setAttribute('role', 'tablist');
      nav.setAttribute('aria-label', 'Tab bar');
      document.body.append(nav);
    }

    const activeEl = document.activeElement as HTMLElement | null;
    const focusedTabId = activeEl && nav.contains(activeEl) ? (activeEl.dataset?.tabId ?? null) : null;
    const previousSidebarScrollTop = isSidebar
      ? ((nav.querySelector('.cap-nn-tabbar-capsule') as HTMLElement | null)?.scrollTop ?? 0)
      : 0;

    this.setInert(nav, false);
    nav.className = shapeClass;
    nav.classList.toggle('is-compact', !isSidebar && !isCurve && barHeight < 56);
    nav.classList.toggle('is-minimized', !isSidebar && !isCurve && minimized);
    nav.classList.toggle('no-indicator', tabbar.disableIndicator === true);
    if (!isSidebar && !isCurve) {
      nav.classList.add(`align-${alignment}`);
    }
    if (tabbar.layoutDirection === 'rtl' || tabbar.layoutDirection === 'ltr') {
      nav.setAttribute('dir', tabbar.layoutDirection);
    } else {
      nav.removeAttribute('dir');
    }
    nav.setAttribute('aria-orientation', isSidebar ? 'vertical' : 'horizontal');

    const tint = resolveCssColor(colors.tint);
    const inactive = resolveCssColor(colors.inactiveTint);
    const rawBg = resolveCssColor(colors.background);
    const indicator = resolveCssColor(tabbar.indicatorColor ?? colors.indicator);
    const badgeBg = resolveCssColor(tabbar.badgeBackgroundColor ?? colors.badgeBackground);
    const badgeText = resolveCssColor(tabbar.badgeTextColor ?? colors.badgeText);

    const glassEffect = glass.effect ?? (isCurve ? 'none' : 'liquidGlass');
    const isGlass = glassEffect === 'liquidGlass';
    const surfaceAlpha = glass.surfaceAlpha ?? (isGlass ? 0.86 : 1);
    const blurRadius = isGlass ? (glass.blurRadius ?? 18) : 0;
    const resolvedBg = rawBg ? (isGlass ? applySurfaceAlpha(rawBg, surfaceAlpha) : rawBg) : undefined;

    this.setCssVar(nav, '--cap-nn-tint', tint);
    this.setCssVar(nav, '--cap-nn-inactive', inactive);
    this.setCssVar(nav, '--cap-nn-bg', resolvedBg);
    this.setCssVar(nav, '--cap-nn-indicator', indicator);
    this.setCssVar(nav, '--cap-nn-badge-bg', badgeBg);
    this.setCssVar(nav, '--cap-nn-badge-text', badgeText);
    nav.style.setProperty('--cap-nn-blur', `${blurRadius}px`);
    nav.style.setProperty('--cap-nn-bar-height', `${barHeight}px`);
    nav.style.setProperty('--cap-nn-bottom-gap', `${bottomGap}px`);

    const defaultRadius = isCurve ? 0 : Math.round(barHeight / 2);
    const radius = styleConfig.cornerRadius !== undefined ? styleConfig.cornerRadius : defaultRadius;
    nav.style.setProperty('--cap-nn-radius', `${radius}px`);

    const margin = styleConfig.horizontalMargin !== undefined ? styleConfig.horizontalMargin : isCurve ? 0 : 24;
    nav.style.setProperty('--cap-nn-margin', `${margin}px`);

    const maxWidth =
      styleConfig.maxWidth !== undefined && styleConfig.maxWidth > 0 ? styleConfig.maxWidth : isCurve ? 0 : 430;
    nav.style.setProperty('--cap-nn-max-width', maxWidth > 0 ? `${maxWidth}px` : '100%');
    nav.style.setProperty('--cap-nn-curve-width', maxWidth > 0 ? `min(100%, ${maxWidth}px)` : '100%');

    const centerDiameter = styleConfig.centerButtonDiameter ?? 56;
    const centerLift = styleConfig.centerButtonLift ?? Math.round(centerDiameter / 2);
    nav.style.setProperty('--cap-nn-center-diameter', `${centerDiameter}px`);
    nav.style.setProperty('--cap-nn-center-lift', `${centerLift}px`);
    this.setCssVar(nav, '--cap-nn-center-bg', resolveCssColor(styleConfig.centerButtonColor) ?? tint);
    this.setCssVar(nav, '--cap-nn-center-fg', resolveCssColor(styleConfig.centerButtonIconColor));

    // Identify detached trailing tab (floating bottom bar only; last search/prominent tab wins).
    let trailingEntry: VisibleTabEntry | null = null;
    if (!isSidebar && !isCurve) {
      for (let i = visibleEntries.length - 1; i >= 0; i -= 1) {
        const role = visibleEntries[i].tab.role;
        if (role === 'search' || role === 'prominent') {
          trailingEntry = visibleEntries[i];
          break;
        }
      }
    }

    const capsuleEntries = trailingEntry ? visibleEntries.filter((entry) => entry !== trailingEntry) : visibleEntries;

    // Identify center action tab for curve layout.
    let centerEntry: VisibleTabEntry | null = null;
    let centerIndex = -1;
    if (isCurve && capsuleEntries.length > 0) {
      if (styleConfig.centerItemId) {
        centerIndex = capsuleEntries.findIndex((entry) => entry.tab.id === styleConfig.centerItemId);
      }
      if (centerIndex < 0) {
        centerIndex = Math.floor(capsuleEntries.length / 2);
      }
      centerEntry = capsuleEntries[centerIndex] ?? null;
    }

    nav.style.setProperty('--cap-nn-tab-count', String(Math.max(1, capsuleEntries.length)));
    if (isCurve && centerIndex >= 0 && capsuleEntries.length > 0) {
      const centerRatio = this.isRtlElement(nav)
        ? (capsuleEntries.length - 0.5 - centerIndex) / capsuleEntries.length
        : (centerIndex + 0.5) / capsuleEntries.length;
      nav.style.setProperty(
        '--cap-nn-center-x',
        `calc(max(10px, env(safe-area-inset-left, 0px)) + (100% - max(10px, env(safe-area-inset-left, 0px)) - max(10px, env(safe-area-inset-right, 0px))) * ${centerRatio})`,
      );
    }

    const defaultIconSize = barHeight < 56 ? 20 : 22;
    const renderedButtons: HTMLButtonElement[] = [];

    const buildTabButton = (
      entry: VisibleTabEntry,
      opts: { isCenter: boolean; isDetached: boolean },
    ): HTMLButtonElement => {
      const { tab } = entry;
      const selected = tab.id === tabbar.selectedId;
      const enabled = tab.enabled !== false;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cap-nn-tab-item';
      if (selected) {
        button.classList.add('is-selected');
      }
      if (opts.isCenter) {
        button.classList.add('is-center');
      }
      if (opts.isDetached) {
        button.classList.add('is-detached');
      }
      button.dataset.tabId = tab.id;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', selected ? 'true' : 'false');
      button.tabIndex = selected && enabled ? 0 : -1;

      const badgeTextValue = formatBadgeValue(tab.badge);
      const accessibleTitle = tab.title || tab.id;
      button.setAttribute('aria-label', badgeTextValue ? `${accessibleTitle}, ${badgeTextValue}` : accessibleTitle);
      if (!enabled) {
        button.disabled = true;
        button.setAttribute('aria-disabled', 'true');
      }

      const iconDescriptor = selected && tab.selectedIcon ? tab.selectedIcon : tab.icon;
      const iconSize = opts.isCenter ? Math.min(30, Math.round(centerDiameter * 0.52)) : defaultIconSize;
      const iconElement =
        tabbar.icons !== false ? resolveWebIconElement(iconDescriptor, platformStyle, iconSize) : null;

      if (iconElement || badgeTextValue) {
        const iconWrap = document.createElement('span');
        iconWrap.className = 'cap-nn-icon-wrap';
        if (iconElement) {
          iconWrap.append(iconElement);
        }
        if (badgeTextValue) {
          const badge = document.createElement('span');
          badge.className = 'cap-nn-tab-badge';
          badge.textContent = badgeTextValue;
          badge.setAttribute('aria-hidden', 'true');
          iconWrap.append(badge);
        }
        button.append(iconWrap);
      }

      const showLabel =
        (!opts.isCenter || !iconElement) &&
        (!opts.isDetached || !iconElement) &&
        shouldShowTabLabel(tabbar, selected, !isSidebar && !isCurve && minimized, Boolean(iconElement));

      if (showLabel && (tab.title || !iconElement)) {
        const label = document.createElement('span');
        label.className = 'cap-nn-tab-label';
        label.textContent = tab.title || tab.id;
        button.append(label);
      }

      button.addEventListener('click', () => {
        if (!enabled) {
          return;
        }
        onSelect(entry);
      });

      renderedButtons.push(button);
      return button;
    };

    const track = document.createElement('div');
    track.className = 'cap-nn-tabbar-track';

    if (isCurve && centerEntry) {
      const cradle = document.createElement('div');
      cradle.className = 'cap-nn-curve-cradle';
      cradle.setAttribute('aria-hidden', 'true');
      track.append(cradle);
    }

    const capsule = document.createElement('div');
    capsule.className = 'cap-nn-tabbar-capsule';
    for (const entry of capsuleEntries) {
      capsule.append(buildTabButton(entry, { isCenter: entry === centerEntry, isDetached: false }));
    }
    track.append(capsule);

    if (trailingEntry) {
      track.append(buildTabButton(trailingEntry, { isCenter: false, isDetached: true }));
    }

    // Ensure at least one enabled button is keyboard focusable when the selected tab is disabled or absent.
    const enabledRenderedButtons = renderedButtons.filter((btn) => !btn.disabled);
    if (enabledRenderedButtons.length > 0 && !enabledRenderedButtons.some((btn) => btn.tabIndex === 0)) {
      enabledRenderedButtons[0].tabIndex = 0;
    }

    // Roving keyboard navigation across tabs.
    const navKeyHandler = (event: KeyboardEvent) => {
      const isRtl = !isSidebar && this.isRtlElement(nav);
      const prevKey = isSidebar ? 'ArrowUp' : isRtl ? 'ArrowRight' : 'ArrowLeft';
      const nextKey = isSidebar ? 'ArrowDown' : isRtl ? 'ArrowLeft' : 'ArrowRight';
      if (event.key !== prevKey && event.key !== nextKey && event.key !== 'Home' && event.key !== 'End') {
        return;
      }
      const enabledButtons = renderedButtons.filter((btn) => !btn.disabled);
      if (enabledButtons.length === 0) {
        return;
      }
      const currentIndex = enabledButtons.indexOf(document.activeElement as HTMLButtonElement);
      let nextIndex = 0;
      if (event.key === 'Home') {
        nextIndex = 0;
      } else if (event.key === 'End') {
        nextIndex = enabledButtons.length - 1;
      } else if (event.key === nextKey) {
        nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % enabledButtons.length;
      } else {
        nextIndex = currentIndex <= 0 ? enabledButtons.length - 1 : currentIndex - 1;
      }
      event.preventDefault();
      enabledButtons.forEach((btn, idx) => {
        btn.tabIndex = idx === nextIndex ? 0 : -1;
      });
      enabledButtons[nextIndex].focus();
    };
    track.addEventListener('keydown', navKeyHandler);

    nav.replaceChildren(track);

    if (isSidebar && previousSidebarScrollTop > 0) {
      capsule.scrollTop = previousSidebarScrollTop;
    }

    // Preserve keyboard focus inside the tablist when a tab rerenders.
    if (focusedTabId) {
      const restored =
        enabledRenderedButtons.find((btn) => btn.dataset.tabId === focusedTabId) ??
        enabledRenderedButtons.find((btn) => btn.tabIndex === 0) ??
        null;
      if (restored) {
        enabledRenderedButtons.forEach((btn) => {
          btn.tabIndex = btn === restored ? 0 : -1;
        });
        restored.focus({ preventScroll: true });
      }
    }

    // Optional progressive edge blur behind bottom tabbars.
    if (tabbar.edgeBlur && !isSidebar) {
      let edgeBlur = document.getElementById(WEB_EDGE_BLUR_ID);
      if (!edgeBlur) {
        edgeBlur = document.createElement('div');
        edgeBlur.id = WEB_EDGE_BLUR_ID;
        edgeBlur.setAttribute('aria-hidden', 'true');
        document.body.append(edgeBlur);
      }
      edgeBlur.style.height = `calc(env(safe-area-inset-bottom, 0px) + ${totalHeight + 24}px)`;
    } else {
      this.removeEdgeBlur();
    }
  }

  syncNavbar(params: NavbarChromeSyncParams): void {
    if (typeof document === 'undefined') {
      return;
    }

    const {
      visible,
      collapsed,
      navbar,
      colors,
      glass,
      platformStyle,
      sidebarEdges,
      searchElement,
      onBack,
      onItemTap,
      onSegmentSelect,
    } = params;

    const existing = document.getElementById(WEB_NAVBAR_ID);
    if (!visible) {
      existing?.remove();
      return;
    }

    this.ensureNavbarStyles();

    let header = existing as HTMLElement | null;
    if (!header) {
      header = document.createElement('header');
      header.id = WEB_NAVBAR_ID;
      header.setAttribute('role', 'banner');
      document.body.append(header);
    }

    header.classList.toggle('is-collapsed', collapsed);
    this.setInert(header, collapsed);
    header.style.left =
      sidebarEdges.left > 0
        ? `max(${sidebarEdges.left}px, calc(env(safe-area-inset-left, 0px) + ${Math.max(0, sidebarEdges.left - 12)}px))`
        : '0px';
    header.style.right =
      sidebarEdges.right > 0
        ? `max(${sidebarEdges.right}px, calc(env(safe-area-inset-right, 0px) + ${Math.max(0, sidebarEdges.right - 12)}px))`
        : '0px';

    const tint = resolveCssColor(colors.tint);
    const fg = resolveCssColor(colors.foreground);
    const rawBg = resolveCssColor(colors.background);
    const isTransparent = navbar.transparent === true;
    const isGlass = glass.effect === 'liquidGlass' || isTransparent;
    const surfaceAlpha = glass.surfaceAlpha ?? (isTransparent ? 0.78 : isGlass ? 0.86 : 1);
    const blurRadius = isGlass ? (glass.blurRadius ?? 18) : 0;
    const resolvedBg = rawBg ? (isGlass ? applySurfaceAlpha(rawBg, surfaceAlpha) : rawBg) : undefined;

    this.setCssVar(header, '--cap-nn-nav-tint', tint);
    this.setCssVar(header, '--cap-nn-nav-fg', fg);
    this.setCssVar(header, '--cap-nn-nav-bg', resolvedBg);
    header.style.setProperty('--cap-nn-nav-blur', `${blurRadius}px`);

    // Persistent top, search, and segments slots keep a live search form connected during updates.
    let topRegion = header.querySelector('.cap-nn-nav-top-region') as HTMLElement | null;
    let searchSlot = header.querySelector('.cap-nn-nav-search-slot') as HTMLElement | null;
    let segmentsRegion = header.querySelector('.cap-nn-nav-segments-region') as HTMLElement | null;

    if (!topRegion) {
      topRegion = document.createElement('div');
      topRegion.className = 'cap-nn-nav-top-region';
      header.append(topRegion);
    }
    if (!segmentsRegion) {
      segmentsRegion = document.createElement('div');
      segmentsRegion.className = 'cap-nn-nav-segments-region';
      header.append(segmentsRegion);
    }

    const topNodes: HTMLElement[] = [];
    const activeTopEl = document.activeElement as HTMLElement | null;
    let focusedTopControl: { kind: 'back' } | { kind: 'item'; id: string; placement: string } | null = null;
    if (activeTopEl && topRegion.contains(activeTopEl)) {
      if (activeTopEl.classList.contains('cap-nn-nav-back')) {
        focusedTopControl = { kind: 'back' };
      } else if (activeTopEl.dataset?.navItemId) {
        focusedTopControl = {
          kind: 'item',
          id: activeTopEl.dataset.navItemId,
          placement: activeTopEl.dataset.navItemPlacement ?? '',
        };
      }
    }

    // Main 44px bar row
    const bar = document.createElement('div');
    bar.className = 'cap-nn-nav-bar';

    const leading = document.createElement('div');
    leading.className = 'cap-nn-nav-leading';

    let backButtonEl: HTMLButtonElement | null = null;
    const renderedNavButtons: HTMLButtonElement[] = [];

    if (navbar.backButton?.visible) {
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'cap-nn-nav-btn cap-nn-nav-back';
      const role = navbar.backButton.role ?? 'back';
      const rawTitle = navbar.backButton.title;
      const showBackText =
        navbar.backButton.display === 'title' ||
        (navbar.backButton.display !== 'icon' && role !== 'close' && rawTitle !== '');
      const backText = rawTitle ?? 'Back';
      backBtn.setAttribute('aria-label', backText || (role === 'close' ? 'Close' : 'Back'));

      const iconSvg = createBackIconSvg(role);
      if (iconSvg) {
        const iconSpan = document.createElement('span');
        iconSpan.className = 'cap-nn-icon';
        iconSpan.style.width = '20px';
        iconSpan.style.height = '20px';
        iconSpan.append(iconSvg);
        backBtn.append(iconSpan);
      }
      if (showBackText && backText) {
        const textSpan = document.createElement('span');
        textSpan.textContent = backText;
        backBtn.append(textSpan);
      }
      backBtn.addEventListener('click', onBack);
      backButtonEl = backBtn;
      leading.append(backBtn);
    }

    const renderNavButton = (item: NativeNavigationBarButton, placement: 'left' | 'right') => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cap-nn-nav-btn';
      if (item.dock === 'prominent') {
        btn.classList.add('is-prominent');
      }
      btn.dataset.navItemId = item.id;
      btn.dataset.navItemPlacement = placement;
      const accessibleLabel = item.accessibilityLabel || item.title || item.id;
      btn.setAttribute('aria-label', accessibleLabel);
      const enabled = item.enabled !== false;
      if (!enabled) {
        btn.disabled = true;
        btn.setAttribute('aria-disabled', 'true');
      }
      const iconEl = resolveWebIconElement(item.icon, platformStyle, 20);
      if (iconEl) {
        btn.append(iconEl);
      }
      if (item.title && (!iconEl || item.dock === 'prominent')) {
        const span = document.createElement('span');
        span.textContent = item.title;
        btn.append(span);
      } else if (!iconEl) {
        const span = document.createElement('span');
        span.textContent = item.id;
        btn.append(span);
      }
      btn.addEventListener('click', () => {
        if (!enabled) {
          return;
        }
        onItemTap(item, placement);
      });
      renderedNavButtons.push(btn);
      return btn;
    };

    for (const item of navbar.leftItems ?? []) {
      leading.append(renderNavButton(item, 'left'));
    }

    const center = document.createElement('div');
    center.className = 'cap-nn-nav-center';
    const useLargeTitle = navbar.large === true && Boolean(navbar.title);
    if (!useLargeTitle && navbar.title) {
      const titleEl = document.createElement('div');
      titleEl.className = 'cap-nn-nav-title';
      titleEl.textContent = navbar.title;
      center.append(titleEl);
    }
    if (!useLargeTitle && navbar.subtitle) {
      const subtitleEl = document.createElement('div');
      subtitleEl.className = 'cap-nn-nav-subtitle';
      subtitleEl.textContent = navbar.subtitle;
      center.append(subtitleEl);
    }

    const trailing = document.createElement('div');
    trailing.className = 'cap-nn-nav-trailing';
    for (const item of navbar.rightItems ?? []) {
      trailing.append(renderNavButton(item, 'right'));
    }

    bar.append(leading, center, trailing);
    topNodes.push(bar);

    // Optional large title row
    if (useLargeTitle && navbar.title) {
      const largeRow = document.createElement('div');
      largeRow.className = navbar.subtitle ? 'cap-nn-nav-large has-subtitle' : 'cap-nn-nav-large';
      const heading = document.createElement('div');
      heading.className = 'cap-nn-nav-large-title';
      heading.textContent = navbar.title;
      largeRow.append(heading);
      if (navbar.subtitle) {
        const subtitleEl = document.createElement('div');
        subtitleEl.className = 'cap-nn-nav-subtitle';
        subtitleEl.textContent = navbar.subtitle;
        largeRow.append(subtitleEl);
      }
      topNodes.push(largeRow);
    }

    topRegion.replaceChildren(...topNodes);

    if (focusedTopControl && !collapsed) {
      if (focusedTopControl.kind === 'back') {
        backButtonEl?.focus({ preventScroll: true });
      } else {
        const { id, placement } = focusedTopControl;
        const restored = renderedNavButtons.find(
          (btn) => !btn.disabled && btn.dataset.navItemId === id && btn.dataset.navItemPlacement === placement,
        );
        restored?.focus({ preventScroll: true });
      }
    }

    // Optional search row: keep existing connected slot untouched so typing never blurs the input.
    if (searchElement) {
      const activeSearchInput =
        document.activeElement && searchElement.contains(document.activeElement)
          ? (document.activeElement as HTMLInputElement)
          : null;
      const selStart = activeSearchInput?.selectionStart ?? null;
      const selEnd = activeSearchInput?.selectionEnd ?? null;

      if (!searchSlot) {
        searchSlot = document.createElement('div');
        searchSlot.className = 'cap-nn-nav-search-slot';
        if (typeof header.insertBefore === 'function') {
          header.insertBefore(searchSlot, segmentsRegion);
        } else {
          header.append(searchSlot);
        }
      }
      if (searchElement.parentElement !== searchSlot) {
        searchSlot.replaceChildren(searchElement);
      }

      if (activeSearchInput && document.activeElement !== activeSearchInput && !collapsed) {
        activeSearchInput.focus({ preventScroll: true });
        if (selStart !== null && selEnd !== null) {
          try {
            activeSearchInput.setSelectionRange(selStart, selEnd);
          } catch {
            // Input types like search may restrict selection range in some engines.
          }
        }
      }
    } else if (searchSlot) {
      searchSlot.remove();
    }

    // Optional segment rows
    const activeSegmentEl = document.activeElement as HTMLElement | null;
    const focusedSegmentGroupId =
      activeSegmentEl && segmentsRegion.contains(activeSegmentEl)
        ? (activeSegmentEl.dataset?.segmentGroupId ?? null)
        : null;
    const focusedSegmentId =
      activeSegmentEl && segmentsRegion.contains(activeSegmentEl) ? (activeSegmentEl.dataset?.segmentId ?? null) : null;
    const previousSegmentScrollLeft = new Map<string, number>();
    segmentsRegion.querySelectorAll('.cap-nn-segment-scroll').forEach((node) => {
      const el = node as HTMLElement;
      const groupId = el.dataset?.segmentGroupId;
      if (groupId) {
        previousSegmentScrollLeft.set(groupId, el.scrollLeft);
      }
    });

    const segmentGroups = (navbar.segments ?? []).filter((group) => group.items && group.items.length > 0);
    if (segmentGroups.length > 0) {
      const segmentsContainer = document.createElement('div');
      segmentsContainer.className = 'cap-nn-nav-segments';
      const renderedSegmentButtons: HTMLButtonElement[] = [];
      const renderedScrollGroups: { groupId: string; el: HTMLElement }[] = [];
      for (const group of segmentGroups) {
        const row = document.createElement('div');
        row.className = 'cap-nn-segment-row';
        const effectiveStyle =
          group.style === 'segmented' || group.style === 'scroll'
            ? group.style
            : group.items.length <= 4
              ? 'segmented'
              : 'scroll';
        const groupEl = document.createElement('div');
        groupEl.className = effectiveStyle === 'scroll' ? 'cap-nn-segment-scroll' : 'cap-nn-segment-control';
        groupEl.setAttribute('role', 'tablist');
        groupEl.dataset.segmentGroupId = group.id;
        if (effectiveStyle === 'scroll') {
          renderedScrollGroups.push({ groupId: group.id, el: groupEl });
        }

        group.items.forEach((item, index) => {
          const selected = group.selectedId === item.id;
          const enabled = item.enabled !== false;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'cap-nn-segment-item';
          if (selected) {
            btn.classList.add('is-selected');
          }
          btn.dataset.segmentGroupId = group.id;
          btn.dataset.segmentId = item.id;
          btn.setAttribute('role', 'tab');
          btn.setAttribute('aria-selected', selected ? 'true' : 'false');
          const accessibleLabel = item.accessibilityLabel || item.title || item.id;
          btn.setAttribute('aria-label', accessibleLabel);
          if (!enabled) {
            btn.disabled = true;
            btn.setAttribute('aria-disabled', 'true');
          }
          const iconEl = resolveWebIconElement(item.icon, platformStyle, 15);
          if (iconEl) {
            btn.append(iconEl);
          }
          if (item.title || !iconEl) {
            const label = document.createElement('span');
            label.textContent = item.title || item.id;
            btn.append(label);
          }
          btn.addEventListener('click', () => {
            if (!enabled) {
              return;
            }
            onSegmentSelect(group, item.id, index);
          });
          renderedSegmentButtons.push(btn);
          groupEl.append(btn);
        });

        row.append(groupEl);
        segmentsContainer.append(row);
      }
      segmentsRegion.replaceChildren(segmentsContainer);

      for (const { groupId, el } of renderedScrollGroups) {
        const savedScrollLeft = previousSegmentScrollLeft.get(groupId);
        if (savedScrollLeft !== undefined) {
          el.scrollLeft = savedScrollLeft;
        }
      }

      if (focusedSegmentGroupId && focusedSegmentId && !collapsed) {
        const restored = renderedSegmentButtons.find(
          (btn) =>
            !btn.disabled &&
            btn.dataset.segmentGroupId === focusedSegmentGroupId &&
            btn.dataset.segmentId === focusedSegmentId,
        );
        restored?.focus({ preventScroll: true });
      }
    } else {
      segmentsRegion.replaceChildren();
    }
  }

  private isRtlElement(element: HTMLElement | null): boolean {
    const attr = element?.getAttribute('dir')?.toLowerCase();
    if (attr === 'rtl') {
      return true;
    }
    if (attr === 'ltr') {
      return false;
    }
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function' && element) {
      return window.getComputedStyle(element).direction === 'rtl';
    }
    return typeof document !== 'undefined' && document.documentElement.getAttribute('dir')?.toLowerCase() === 'rtl';
  }

  private setInert(element: HTMLElement, inert: boolean): void {
    (element as HTMLElement & { inert?: boolean }).inert = inert;
    if (inert) {
      element.setAttribute('inert', '');
      element.setAttribute('aria-hidden', 'true');
    } else {
      element.removeAttribute('inert');
      element.removeAttribute('aria-hidden');
    }
  }

  private setCssVar(element: HTMLElement, name: string, value: string | undefined): void {
    if (value) {
      element.style.setProperty(name, value);
    } else {
      element.style.removeProperty(name);
    }
  }
}
