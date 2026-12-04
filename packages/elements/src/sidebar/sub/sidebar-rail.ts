import { html, unsafeCSS } from 'lit';
import { GeSidebarPart } from './sidebar-part.js';
import css from './sidebar-rail.css?inline';
import { resolveSidebarLocale, type SidebarLocale } from '../sidebar.locales.js';
import { LOCALE_PART, parentLocale } from '../../shared/parent-locale.js';

/**
 * A thin hit target on the sidebar's outer edge that collapses and expands the rail; a line appears on hover or
 * focus. Desktop only. Place it inside the `ge-sidebar`.
 *
 * @attr {string} label - Accessible name and title. Unset, it is the locale's `expandSidebar` or `collapseSidebar` for the
 *   current state ("Expand sidebar", "Collapse sidebar").
 * @attr {'left' | 'right'} side - The edge of the sidebar it sits on; match the sidebar's `side`.
 * @csspart base - The `<button>`.
 * @attr {string} locale - Locale id, or a `SidebarLocale` object as a property, for the default name.
 *   Defaults to the page's `lang`, then `en`.
 */
export class GeSidebarRail extends GeSidebarPart {
    static override readonly styles = [GeSidebarPart.styles, unsafeCSS(css)];
    static readonly [LOCALE_PART] = 'sidebar';
    static override readonly properties = {
        locale: {},
        label: {},
        side: { reflect: true },
    };

    declare label: string;
    declare side: 'left' | 'right';
    declare locale: string | SidebarLocale | undefined;

    constructor() {
        super();
        this.locale = undefined;
        this.label = '';
        this.side = 'left';
    }

    protected override render() {
        const collapsed = this.provider?.isCollapsed ?? false;
        const t = resolveSidebarLocale(this.locale ?? parentLocale<string | SidebarLocale>(this, 'sidebar'));
        const label = this.label || (collapsed ? t.expandSidebar : t.collapseSidebar);
        return html`<button
            part="base"
            type="button"
            data-slot="sidebar-rail"
            data-state=${collapsed ? 'collapsed' : 'expanded'}
            data-side=${this.side}
            ?data-collapsed=${collapsed}
            aria-label=${label}
            aria-expanded=${String(!collapsed)}
            title=${label}
            @click=${() => this.provider?.toggle()}
        >
            <span class="line" aria-hidden="true"></span>
        </button>`;
    }
}
