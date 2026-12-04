import { html, unsafeCSS } from 'lit';
import { UiElement } from '@gilav21/elements-base';
import css from './pagination-next.css?inline';
import { resolvePaginationLocale, type PaginationLocale } from '../pagination.locales.js';
import { LOCALE_PART, parentLocale } from '../../shared/parent-locale.js';

/**
 * The "next page" button.
 *
 * @attr {string} label - Button text. Unset, it is the locale's `next` ("Next").
 * @attr {boolean} disabled - Blocks and dims it.
 * @csspart base - The `<button>`.
 * @attr {string} locale - Locale id, or a `PaginationLocale` object as a property, for the default text.
 *   Unset, the parent `ge-pagination`'s `locale`, then the page's `lang`, then `en`.
 */
export class GePaginationNext extends UiElement {
    static override readonly styles = [UiElement.styles, unsafeCSS(css)];
    static readonly [LOCALE_PART] = 'pagination';
    static override readonly shadowRootOptions: ShadowRootInit = { ...UiElement.shadowRootOptions, delegatesFocus: true };
    static override readonly properties = {
        locale: {},
        label: {},
        disabled: { type: Boolean, reflect: true },
    };

    declare label: string | undefined;
    declare disabled: boolean;
    declare locale: string | PaginationLocale | undefined;

    constructor() {
        super();
        this.locale = undefined;
        this.label = undefined;
        this.disabled = false;
    }

    protected override render() {
        return html`<button part="base" type="button" data-slot="pagination-next" ?disabled=${this.disabled}>
            <span>${this.label ?? resolvePaginationLocale(this.locale ?? parentLocale<string | PaginationLocale>(this, 'pagination')).next}</span>
            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" /></svg>
        </button>`;
    }
}
