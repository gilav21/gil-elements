import { html, unsafeCSS } from 'lit';
import { GeSidebarPart } from './sidebar-part.js';
import css from './sidebar-trigger.css?inline';
import { resolveSidebarLocale, type SidebarLocale } from '../sidebar.locales.js';

/**
 * The button that opens and closes the drawer on mobile and collapses or expands the rail on desktop.
 *
 * @attr {string} locale - Locale id, or a `SidebarLocale` object as a property, for the button's name. Defaults to the page's
 *   `lang`, then `en`.
 * @csspart base - The `<button>`.
 */
export class GeSidebarTrigger extends GeSidebarPart {
    static override readonly styles = [GeSidebarPart.styles, unsafeCSS(css)];
    static override readonly properties = {
        locale: {},
    };

    declare locale: string | SidebarLocale | undefined;

    constructor() {
        super();
        this.locale = undefined;
    }

    protected override render() {
        return html`<button part="base" type="button" data-slot="sidebar-trigger" aria-expanded=${String(this.provider?.isOpen ?? true)} aria-label=${resolveSidebarLocale(this.locale).toggleSidebar} @click=${() => this.provider?.toggle()}>
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2" ry="2" /><line x1="9" x2="9" y1="3" y2="21" /></svg>
        </button>`;
    }
}
