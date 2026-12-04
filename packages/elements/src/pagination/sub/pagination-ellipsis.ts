import { html, unsafeCSS } from 'lit';
import { UiElement } from '@gilav21/elements-base';
import css from './pagination-ellipsis.css?inline';
import { resolvePaginationLocale, type PaginationLocale } from '../pagination.locales.js';
import { LOCALE_PART, parentLocale } from '../../shared/parent-locale.js';

/**
 * Stands in for page numbers that were left out.
 *
 * @attr {string} label - Screen-reader text. Unset, it is the locale's `morePages` ("More pages").
 * @attr {string} locale - Locale id, or a `PaginationLocale` object as a property, for the default text.
 *   Unset, the parent `ge-pagination`'s `locale`, then the page's `lang`, then `en`.
 */
export class GePaginationEllipsis extends UiElement {
    static override readonly styles = [UiElement.styles, unsafeCSS(css)];
    static readonly [LOCALE_PART] = 'pagination';
    static override readonly properties = {
        locale: {},
        label: {},
    };

    declare label: string | undefined;
    declare locale: string | PaginationLocale | undefined;

    constructor() {
        super();
        this.locale = undefined;
        this.label = undefined;
    }

    protected override render() {
        return html`<span class="dots" data-slot="pagination-ellipsis" aria-hidden="true">
            <svg fill="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /><circle cx="5" cy="12" r="1.5" /></svg>
            <span class="sr-only">${this.label ?? resolvePaginationLocale(this.locale ?? parentLocale<string | PaginationLocale>(this, 'pagination')).morePages}</span>
        </span>`;
    }
}
