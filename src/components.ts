import type {
  NativeNavigationConfigureOptions,
  NativeNavigationNavbarOptions,
  NativeNavigationTabbarOptions,
} from './definitions';

const parseBoolean = (value: string | null, defaultValue = false): boolean => {
  if (value === null) {
    return defaultValue;
  }
  return value === '' || value === 'true' || value === '1';
};

const normalizeAttribute = (value: string | null): string | undefined => (value ? value : undefined);

const typedAttribute = <T extends string>(element: Element, name: string): T | undefined =>
  normalizeAttribute(element.getAttribute(name)) as T | undefined;

const parseJsonAttribute = <T>(element: Element, name: string, fallback: T): T => {
  const value = element.getAttribute(name);
  if (!value) {
    return fallback;
  }

  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
};

const getNativeNavigation = async () => (await import('./index')).NativeNavigation;

export function defineNativeNavigationElements(): void {
  if (typeof customElements === 'undefined' || typeof HTMLElement === 'undefined') {
    return;
  }

  class CapNativeNavigationProvider extends HTMLElement {
    private hadWebChromeAttribute = false;

    static get observedAttributes(): string[] {
      return [
        'enabled',
        'platform-style',
        'content-inset-mode',
        'animation-duration',
        'colors',
        'glass',
        'vertical-bar-behavior',
        'web-chrome',
      ];
    }

    connectedCallback(): void {
      void this.sync();
    }

    attributeChangedCallback(): void {
      if (this.isConnected) {
        void this.sync();
      }
    }

    private async sync(): Promise<void> {
      const duration = this.getAttribute('animation-duration');
      const options: NativeNavigationConfigureOptions = {
        enabled: parseBoolean(this.getAttribute('enabled'), true),
        platformStyle:
          typedAttribute<NonNullable<NativeNavigationConfigureOptions['platformStyle']>>(this, 'platform-style') ??
          'auto',
        contentInsetMode:
          typedAttribute<NonNullable<NativeNavigationConfigureOptions['contentInsetMode']>>(
            this,
            'content-inset-mode',
          ) ?? 'css',
        colors: parseJsonAttribute(this, 'colors', undefined as NativeNavigationConfigureOptions['colors']),
        glass: parseJsonAttribute(this, 'glass', undefined as NativeNavigationConfigureOptions['glass']),
        verticalBarBehavior: typedAttribute<NonNullable<NativeNavigationConfigureOptions['verticalBarBehavior']>>(
          this,
          'vertical-bar-behavior',
        ),
      };

      if (duration) {
        options.animationDuration = Number(duration);
      }

      if (this.hasAttribute('web-chrome')) {
        this.hadWebChromeAttribute = true;
        const rawWebChrome = this.getAttribute('web-chrome');
        if (rawWebChrome && rawWebChrome.trim().startsWith('{')) {
          options.webChrome = parseJsonAttribute(
            this,
            'web-chrome',
            undefined as NativeNavigationConfigureOptions['webChrome'],
          );
        } else {
          options.webChrome = parseBoolean(rawWebChrome, true);
        }
      } else if (this.hadWebChromeAttribute) {
        this.hadWebChromeAttribute = false;
        options.webChrome = false;
      }

      const NativeNavigation = await getNativeNavigation();
      await NativeNavigation.configure(options);
    }
  }

  class CapNativeNavbar extends HTMLElement {
    static get observedAttributes(): string[] {
      return [
        'hidden',
        'title',
        'subtitle',
        'large',
        'transparent',
        'blur-effect',
        'back-button',
        'back-title',
        'back-role',
        'back-display',
        'back-supplements',
        'vertical-bar-compression',
        'left-items',
        'right-items',
        'colors',
        'glass',
        'animated',
        'scroll-behavior',
        'scroll-threshold',
        'search',
      ];
    }

    connectedCallback(): void {
      void this.sync();
    }

    attributeChangedCallback(): void {
      if (this.isConnected) {
        void this.sync();
      }
    }

    private async sync(): Promise<void> {
      const options: NativeNavigationNavbarOptions = {
        hidden: parseBoolean(this.getAttribute('hidden')),
        title: this.getAttribute('title') ?? undefined,
        subtitle: this.getAttribute('subtitle') ?? undefined,
        large: parseBoolean(this.getAttribute('large')),
        transparent: parseBoolean(this.getAttribute('transparent')),
        blurEffect: typedAttribute<NonNullable<NativeNavigationNavbarOptions['blurEffect']>>(this, 'blur-effect'),
        backButton: this.backButtonOptions(),
        verticalBarCompression: typedAttribute<NonNullable<NativeNavigationNavbarOptions['verticalBarCompression']>>(
          this,
          'vertical-bar-compression',
        ),
        leftItems: parseJsonAttribute(this, 'left-items', []),
        rightItems: parseJsonAttribute(this, 'right-items', []),
        colors: parseJsonAttribute(this, 'colors', undefined as NativeNavigationNavbarOptions['colors']),
        glass: parseJsonAttribute(this, 'glass', undefined as NativeNavigationNavbarOptions['glass']),
        animated: parseBoolean(this.getAttribute('animated')),
        scrollBehavior: typedAttribute<NonNullable<NativeNavigationNavbarOptions['scrollBehavior']>>(
          this,
          'scroll-behavior',
        ),
        scrollThreshold:
          this.getAttribute('scroll-threshold') !== null &&
          Number.isFinite(Number(this.getAttribute('scroll-threshold')))
            ? Number(this.getAttribute('scroll-threshold'))
            : undefined,
      };
      if (this.hasAttribute('search')) {
        options.search = parseJsonAttribute(this, 'search', undefined as NativeNavigationNavbarOptions['search']);
      }

      const NativeNavigation = await getNativeNavigation();
      await NativeNavigation.setNavbar(options);
    }

    private backButtonOptions(): NativeNavigationNavbarOptions['backButton'] {
      const backButton: NonNullable<NativeNavigationNavbarOptions['backButton']> = {
        visible: parseBoolean(this.getAttribute('back-button')),
        title: normalizeAttribute(this.getAttribute('back-title')),
        role: typedAttribute(this, 'back-role'),
        display: typedAttribute(this, 'back-display'),
      };
      if (this.hasAttribute('back-supplements')) {
        backButton.supplements = parseBoolean(this.getAttribute('back-supplements'));
      }
      return backButton;
    }
  }

  class CapNativeTabbar extends HTMLElement {
    static get observedAttributes(): string[] {
      return [
        'hidden',
        'tabs',
        'selected-id',
        'labels',
        'label-visibility-mode',
        'icons',
        'colors',
        'glass',
        'blur-effect',
        'disable-indicator',
        'indicator-color',
        'ripple-color',
        'badge-background-color',
        'badge-text-color',
        'experimental-baked-tint-colors',
        'animated',
        'layout-direction',
        'tabbar-style',
      ];
    }

    connectedCallback(): void {
      void this.sync();
    }

    attributeChangedCallback(): void {
      if (this.isConnected) {
        void this.sync();
      }
    }

    private async sync(): Promise<void> {
      const options: NativeNavigationTabbarOptions = {
        hidden: parseBoolean(this.getAttribute('hidden')),
        tabs: parseJsonAttribute(this, 'tabs', []),
        selectedId: normalizeAttribute(this.getAttribute('selected-id')),
        labels: parseBoolean(this.getAttribute('labels'), true),
        labelVisibilityMode: typedAttribute<NonNullable<NativeNavigationTabbarOptions['labelVisibilityMode']>>(
          this,
          'label-visibility-mode',
        ),
        icons: parseBoolean(this.getAttribute('icons'), true),
        colors: parseJsonAttribute(this, 'colors', undefined as NativeNavigationTabbarOptions['colors']),
        glass: parseJsonAttribute(this, 'glass', undefined as NativeNavigationTabbarOptions['glass']),
        blurEffect: typedAttribute<NonNullable<NativeNavigationTabbarOptions['blurEffect']>>(this, 'blur-effect'),
        disableIndicator: parseBoolean(this.getAttribute('disable-indicator')),
        indicatorColor: normalizeAttribute(this.getAttribute('indicator-color')),
        rippleColor: normalizeAttribute(this.getAttribute('ripple-color')),
        badgeBackgroundColor: normalizeAttribute(this.getAttribute('badge-background-color')),
        experimentalBakedTintColors: parseBoolean(this.getAttribute('experimental-baked-tint-colors')),
        badgeTextColor: normalizeAttribute(this.getAttribute('badge-text-color')),
        animated: parseBoolean(this.getAttribute('animated')),
        layoutDirection: typedAttribute<NonNullable<NativeNavigationTabbarOptions['layoutDirection']>>(
          this,
          'layout-direction',
        ),
      };
      if (this.hasAttribute('tabbar-style')) {
        options.style = parseJsonAttribute(this, 'tabbar-style', undefined as NativeNavigationTabbarOptions['style']);
      }

      const NativeNavigation = await getNativeNavigation();
      await NativeNavigation.setTabbar(options);
    }
  }

  if (!customElements.get('cap-native-navigation-provider')) {
    customElements.define('cap-native-navigation-provider', CapNativeNavigationProvider);
  }
  if (!customElements.get('cap-native-navbar')) {
    customElements.define('cap-native-navbar', CapNativeNavbar);
  }
  if (!customElements.get('cap-native-tabbar')) {
    customElements.define('cap-native-tabbar', CapNativeTabbar);
  }
}
