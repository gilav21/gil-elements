import { html, nothing, unsafeCSS } from 'lit';
import { createRef, ref } from 'lit/directives/ref.js';
import { UiElement } from '@gilav21/elements-base';
import css from './scroll-area.css?inline';

export type ScrollAreaOrientation = 'vertical' | 'horizontal' | 'both';
type Axis = 'vertical' | 'horizontal';

interface Metrics {
    scrollTop: number;
    scrollLeft: number;
    scrollHeight: number;
    scrollWidth: number;
    clientHeight: number;
    clientWidth: number;
}

const EMPTY: Metrics = { scrollTop: 0, scrollLeft: 0, scrollHeight: 0, scrollWidth: 0, clientHeight: 0, clientWidth: 0 };

/** Thumb length as a share of the track, never under a tenth so it stays grabbable. */
const thumbPercent = (client: number, scroll: number) => (scroll === 0 ? 100 : Math.max(10, (client / scroll) * 100));

/** Thumb offset as a share of the track, from how far the content has scrolled. */
const offsetPercent = (position: number, scroll: number, client: number, thumb: number) =>
    scroll === client ? 0 : (position / (scroll - client)) * (100 - thumb);

/**
 * A clipped box whose content scrolls under thin custom scrollbars. The native scrollbars are always hidden and
 * the viewport scrolls in both axes; `orientation` only decides which styled thumbs may appear, and each shows only
 * while its content overflows. The host is the root: give it a height (or `max-height`), or there is nothing to scroll.
 *
 * The thumbs are sized on resize, on scroll and when a thumb drag starts. Content that changes height without resizing
 * the box needs a nudge, such as `scrollToBottom()`, to refresh them.
 *
 * @slot - The content to scroll.
 * @attr {'vertical' | 'horizontal' | 'both'} orientation - Which custom scrollbars may appear. Defaults to `vertical`.
 * @csspart viewport - The scrolling element.
 * @csspart scrollbar - A scrollbar track; `data-orientation` says which.
 * @csspart thumb - A scrollbar thumb.
 */
export class GeScrollArea extends UiElement {
    static override readonly styles = [UiElement.styles, unsafeCSS(css)];
    static override readonly properties = {
        orientation: { reflect: true },
        metrics: { state: true },
    };

    declare orientation: ScrollAreaOrientation;
    declare metrics: Metrics;

    private readonly viewport = createRef<HTMLElement>();
    private readonly resizeObserver = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => this.measure());
    /** Ends the thumb drag in progress; undefined when none is. */
    private dragCleanup?: () => void;
    /** The identifier of the finger dragging a thumb; undefined when no touch drag is registered. */
    private dragTouchId?: number;

    constructor() {
        super();
        this.orientation = 'vertical';
        this.metrics = EMPTY;
    }

    override connectedCallback(): void {
        super.connectedCallback();
        this.dataset.slot = 'scroll-area';
    }

    override disconnectedCallback(): void {
        super.disconnectedCallback();
        this.resizeObserver?.disconnect();
        this.endDrag();
    }

    protected override firstUpdated(): void {
        this.measure();
        const viewport = this.viewport.value;
        if (viewport) this.resizeObserver?.observe(viewport);
    }

    /** Jumps to the end of the content, after layout, so it is safe to call right after appending (the chat or log case). Instant, never smooth. */
    scrollToBottom(): void {
        requestAnimationFrame(() => {
            const viewport = this.viewport.value;
            if (!viewport) return;
            viewport.scrollTop = viewport.scrollHeight;
            this.measure();
        });
    }

    private measure(): void {
        const v = this.viewport.value;
        if (!v) return;
        const { scrollTop, scrollLeft, scrollHeight, scrollWidth, clientHeight, clientWidth } = v;
        this.metrics = { scrollTop, scrollLeft, scrollHeight, scrollWidth, clientHeight, clientWidth };
    }

    private get showVertical(): boolean {
        const { scrollHeight, clientHeight } = this.metrics;
        return (this.orientation === 'vertical' || this.orientation === 'both') && scrollHeight > clientHeight;
    }

    private get showHorizontal(): boolean {
        const { scrollWidth, clientWidth } = this.metrics;
        return (this.orientation === 'horizontal' || this.orientation === 'both') && scrollWidth > clientWidth;
    }

    protected override render() {
        const m = this.metrics;
        const height = thumbPercent(m.clientHeight, m.scrollHeight);
        const width = thumbPercent(m.clientWidth, m.scrollWidth);
        const both = this.showVertical && this.showHorizontal;
        return html`<div ${ref(this.viewport)} class="viewport" part="viewport" data-slot="scroll-area-viewport" tabindex="0" @scroll=${this.measure}>
                <slot></slot>
            </div>
            ${this.showVertical
                ? html`<div class="scrollbar vertical ${both ? 'both' : ''}" part="scrollbar" data-slot="scroll-area-scrollbar" data-orientation="vertical">
                      <div
                          class="thumb"
                          part="thumb"
                          data-slot="scroll-area-thumb"
                          style="height:${height}%;top:${offsetPercent(m.scrollTop, m.scrollHeight, m.clientHeight, height)}%"
                          @mousedown=${(e: MouseEvent) => this.startDrag(e, 'vertical')}
                          @touchstart=${(e: TouchEvent) => this.startDrag(e, 'vertical')}
                      ></div>
                  </div>`
                : nothing}
            ${this.showHorizontal
                ? html`<div class="scrollbar horizontal ${both ? 'both' : ''}" part="scrollbar" data-slot="scroll-area-scrollbar" data-orientation="horizontal">
                      <div
                          class="thumb"
                          part="thumb"
                          data-slot="scroll-area-thumb"
                          style="width:${width}%;left:${offsetPercent(m.scrollLeft, m.scrollWidth, m.clientWidth, width)}%"
                          @mousedown=${(e: MouseEvent) => this.startDrag(e, 'horizontal')}
                          @touchstart=${(e: TouchEvent) => this.startDrag(e, 'horizontal')}
                      ></div>
                  </div>`
                : nothing}
            ${both ? html`<div class="corner"></div>` : nothing}`;
    }

    /**
     * Drags a thumb with the mouse or a finger, scaled so the thumb stays under the pointer. Only the primary mouse button
     * starts a drag, and a finger landing while another finger is already dragging a thumb is ignored; any other grab
     * replaces a drag still registered. A mouse drag ends on a move with no button held (its mouseup was lost outside the
     * window), and a move of the other input kind neither moves nor ends it. The track may be scaled but not rotated.
     */
    private startDrag(event: MouseEvent | TouchEvent, axis: Axis): void {
        // Stops text selection, page panning and pinch-zoom for the length of the drag.
        event.preventDefault();
        const fromTouch = 'touches' in event;
        // A second finger must not end the first finger's drag. A registered drag whose finger is no longer down is stale
        // (its touchend never reached the window) and must not block the grab.
        if (fromTouch && this.isDragFingerDown(event.touches)) return;
        if (!fromTouch && event.button !== 0) return;
        const viewport = this.viewport.value;
        if (!viewport) return;
        // The finger that landed on this thumb, not whichever finger happens to be first on the screen.
        const start = fromTouch ? event.changedTouches[0] : event;
        if (!start) return;
        const { clientX: startX, clientY: startY } = start;
        const { scrollTop, scrollLeft } = viewport;
        // The thumb sizes come from metrics sampled on scroll and resize; content that grew since then would pair a stale
        // thumb size with the live scroll range. Rendering before measuring applies a corner inset the new metrics turn on.
        this.measure();
        if (this.isUpdatePending) this.performUpdate();
        const scrollPerPixel = this.scrollPerThumbPixel(viewport, event.currentTarget, axis);

        this.endDrag();
        const touchId = fromTouch ? (start as Touch).identifier : undefined;
        this.dragTouchId = touchId;
        // Own listeners rather than shared/touch's onPointerDrag, which would bundle the whole touch module here.
        const drag = new AbortController();
        const { signal } = drag;
        const move = (moveEvent: MouseEvent | TouchEvent) => {
            const moveIsTouch = 'touches' in moveEvent;
            // A move of the other input kind (a brushed touchpad mid touch drag, a finger mid mouse drag) is not this
            // drag's pointer: it neither moves nor ends it.
            if (moveIsTouch !== fromTouch) return;
            if (!moveIsTouch && moveEvent.buttons === 0) {
                this.endDrag();
                return;
            }
            const point = moveIsTouch ? Array.from(moveEvent.touches).find((touch) => touch.identifier === touchId) : moveEvent;
            if (!point) return;
            if (axis === 'vertical') viewport.scrollTop = scrollTop + (point.clientY - startY) * scrollPerPixel;
            else viewport.scrollLeft = scrollLeft + (point.clientX - startX) * scrollPerPixel;
        };
        globalThis.addEventListener('mousemove', move, { signal });
        globalThis.addEventListener('touchmove', move, { signal, passive: false });
        globalThis.addEventListener('mouseup', () => this.endDrag(), { signal });
        // Only the dragging finger lifting ends the drag; another finger lifting leaves it running.
        const touchEnd = (endEvent: TouchEvent) => {
            if (Array.from(endEvent.changedTouches).some((touch) => touch.identifier === touchId)) this.endDrag();
        };
        globalThis.addEventListener('touchend', touchEnd, { signal });
        globalThis.addEventListener('touchcancel', touchEnd, { signal });
        this.dragCleanup = () => drag.abort();
    }

    private endDrag(): void {
        this.dragCleanup?.();
        this.dragCleanup = undefined;
        this.dragTouchId = undefined;
    }

    private isDragFingerDown(touches: TouchList): boolean {
        return this.dragTouchId !== undefined && Array.from(touches).some((touch) => touch.identifier === this.dragTouchId);
    }

    /**
     * Scroll distance per pixel of thumb movement: the inverse of the thumb offset, measured on the rendered track so a
     * track shortened by the corner, or a thumb held at its minimum size, still keeps the thumb under the pointer. Without
     * layout it falls back to the content-to-box ratio.
     */
    private scrollPerThumbPixel(viewport: HTMLElement, thumb: EventTarget | null, axis: Axis): number {
        const vertical = axis === 'vertical';
        const scroll = vertical ? viewport.scrollHeight : viewport.scrollWidth;
        const client = vertical ? viewport.clientHeight : viewport.clientWidth;
        const share = thumbPercent(client, scroll);
        const track = thumb instanceof HTMLElement ? this.trackContentLength(thumb, axis) : 0;
        const travel = track * (1 - share / 100);
        return travel > 0 ? (scroll - client) / travel : scroll / client;
    }

    /**
     * Length, in viewport pixels, of the box the thumb's percentages resolve against: its track minus padding. Pointer
     * deltas are viewport pixels, so the layout length is scaled by the track's rendered size, which differs inside a
     * CSS `transform: scale()`. 0 without layout.
     */
    private trackContentLength(thumb: HTMLElement, axis: Axis): number {
        const track = thumb.parentElement;
        if (!track) return 0;
        const vertical = axis === 'vertical';
        const layout = vertical ? track.offsetHeight : track.offsetWidth;
        if (layout <= 0) return 0;
        const rect = track.getBoundingClientRect();
        const scale = (vertical ? rect.height : rect.width) / layout;
        const style = getComputedStyle(track);
        const content = vertical
            ? track.clientHeight - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom)
            : track.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
        return content * scale;
    }
}
