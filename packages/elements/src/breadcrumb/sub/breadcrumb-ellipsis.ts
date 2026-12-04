import { html, unsafeCSS } from 'lit';
import { UiElement } from '@gilav21/elements-base';
import css from './breadcrumb-ellipsis.css?inline';
import { resolveBreadcrumbLocale, type BreadcrumbLocale } from '../breadcrumb.locales.js';
import { LOCALE_PART, parentLocale } from '../../shared/parent-locale.js';

/**
 * Stands in for crumbs that were left out.
 *
 * @attr {string} label - Text for screen readers. Unset, it is the locale's `more` ("More").
 * @cssprop --density-button - Size multiplier; falls back to `--density`.
 * @attr {string} locale - Locale id, or a `BreadcrumbLocale` object as a property, for the default text.
 *   Unset, the parent `ge-breadcrumb`'s `locale`, then the page's `lang`, then `en`.
 */
export class GeBreadcrumbEllipsis extends UiElement {
    static override readonly styles = [UiElement.styles, unsafeCSS(css)];
    static readonly [LOCALE_PART] = 'breadcrumb';
    static override readonly properties = {
        locale: {},
        label: {},
    };

    declare label: string | undefined;
    declare locale: string | BreadcrumbLocale | undefined;

    constructor() {
        super();
        this.locale = undefined;
        this.label = undefined;
    }

    protected override render() {
        return html`<span class="dots" role="presentation" aria-hidden="true" data-slot="breadcrumb-ellipsis">
            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /><circle cx="5" cy="12" r="1" /></svg>
            <span class="sr-only">${this.label ?? resolveBreadcrumbLocale(this.locale ?? parentLocale<string | BreadcrumbLocale>(this, 'breadcrumb')).more}</span>
        </span>`;
    }
}
