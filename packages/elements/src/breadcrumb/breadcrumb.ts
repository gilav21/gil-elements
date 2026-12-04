import { html, unsafeCSS, type PropertyValues } from 'lit';
import { UiElement } from '@gilav21/elements-base';
import css from './breadcrumb.css?inline';
import { resolveBreadcrumbLocale, type BreadcrumbLocale } from './breadcrumb.locales.js';
import { LOCALE_HOST, refreshParts } from '../shared/parent-locale.js';

/**
 * The navigation landmark around a breadcrumb trail. Put a `ge-breadcrumb-list` inside.
 *
 * @slot - A `ge-breadcrumb-list`.
 * @attr {string} aria-label - Name of the landmark. Unset, it is the locale's `breadcrumb` ("breadcrumb").
 * @attr {string} locale - Locale id, or a `BreadcrumbLocale` object as a property, for the landmark's default name.
 *   Defaults to the page's `lang`, then `en`.
 */
export class GeBreadcrumb extends UiElement {
    static override readonly styles = [UiElement.styles, unsafeCSS(css)];
    static readonly [LOCALE_HOST] = 'breadcrumb';
    static override readonly properties = {
        locale: {},
        ariaLabel: { attribute: 'aria-label' },
    };

    declare ariaLabel: string | null;
    declare locale: string | BreadcrumbLocale | undefined;

    constructor() {
        super();
        this.locale = undefined;
        this.ariaLabel = null;
    }

    // A hand-placed ellipsis with no locale of its own reads this one.
    protected override updated(changed: PropertyValues<this>): void {
        super.updated(changed);
        if (changed.has('locale')) refreshParts(this, 'breadcrumb');
    }

    protected override render() {
        return html`<nav aria-label=${this.ariaLabel ?? resolveBreadcrumbLocale(this.locale).breadcrumb} data-slot="breadcrumb"><slot></slot></nav>`;
    }
}
