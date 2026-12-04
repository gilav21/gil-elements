import { css, html } from 'lit';
import { UiElement } from '@gilav21/elements-base';
import { findParent } from '../../shared/compound.js';
import { CAROUSEL_REGISTER, type CarouselHost } from '../carousel.js';
import { resolveCarouselLocale, type CarouselLocale } from '../carousel.locales.js';

/**
 * One slide. It takes the full width of the track (one slide per view): set `flex-basis` on it to show several
 * at once, such as `50%`. Its start gutter pairs with the track's negative margin, so keep them together.
 *
 * @attr {string} locale - Locale id, or a `CarouselLocale` object as a property, for its `aria-roledescription`. Unset, the
 *   carousel's `locale`, then the page's `lang`, then `en`.
 */
export class GeCarouselItem extends UiElement {
    static override readonly styles = [
        UiElement.styles,
        css`
            :host {
                display: block;
                box-sizing: border-box;
                flex: 0 0 100%;
                min-width: 0;
                padding-inline-start: 1rem;
                scroll-snap-align: start;
            }
            :host([data-orientation='vertical']) {
                padding-inline-start: 0;
                padding-top: 1rem;
            }
        `,
    ];
    static override readonly properties = { locale: {} };
    declare locale: string | CarouselLocale | undefined;
    private host?: CarouselHost;

    constructor() {
        super();
        this.locale = undefined;
    }

    override connectedCallback(): void {
        super.connectedCallback();
        this.setAttribute('role', 'group');
        this.dataset.slot = 'carousel-item';
        this.host = findParent<CarouselHost, GeCarouselItem>(this, CAROUSEL_REGISTER);
        this.host?.attach(this);
    }

    override disconnectedCallback(): void {
        super.disconnectedCallback();
        this.host?.detach(this);
        this.host = undefined;
    }

    // The carousel asks its parts to update when it does, so a new carousel `locale` reaches the slides too.
    protected override updated(): void {
        const roleDescription = resolveCarouselLocale(this.locale ?? this.host?.locale).slide;
        if (this.getAttribute('aria-roledescription') !== roleDescription) this.setAttribute('aria-roledescription', roleDescription);
    }

    protected override render() {
        return html`<slot></slot>`;
    }
}
