import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import '@gilav21/elements-base/tokens.css';
import './define.js';
import { mount } from '../test-utils.js';
import type { GeScrollArea } from './scroll-area.js';

const rows = (n: number) => Array.from({ length: n }, (_, i) => `<div style="height:2rem;white-space:nowrap">Row ${i + 1} with some text to make it wide enough to overflow sideways when asked</div>`).join('');
const AREA = (attrs: string, n: number, wide = false) => `<ge-scroll-area ${attrs} style="height:10rem;width:12rem"><div style="${wide ? 'width:40rem' : ''}">${rows(n)}</div></ge-scroll-area>`;
const part = (el: Element, selector: string) => el.shadowRoot!.querySelector<HTMLElement>(selector);
const viewport = (el: Element) => part(el, '.viewport')!;
const settle = (el: GeScrollArea) => new Promise((resolve) => setTimeout(resolve, 50)).then(() => el.updateComplete);

describe('ge-scroll-area', () => {
    it('shows a thumb only while the content overflows, sized to the share of it that is visible', async () => {
        const page = await mount(`${AREA('id="few"', 2)}${AREA('id="many"', 20)}`);
        const few = page.querySelector<GeScrollArea>('#few')!;
        const many = page.querySelector<GeScrollArea>('#many')!;
        await Promise.all([settle(few), settle(many)]);

        expect(part(few, '.scrollbar')).toBeNull();
        const v = viewport(many);
        const thumb = part(many, '.thumb')!;
        expect(parseFloat(thumb.style.height)).toBeCloseTo((v.clientHeight / v.scrollHeight) * 100, 1);
        expect(thumb.style.top).toBe('0%');
    });

    it('moves the thumb as the content scrolls, to the end of its track at the bottom', async () => {
        const page = await mount(AREA('', 20));
        const el = page.querySelector<GeScrollArea>('ge-scroll-area')!;
        await settle(el);

        viewport(el).scrollTop = viewport(el).scrollHeight;
        await settle(el);
        const thumb = part(el, '.thumb')!;

        expect(parseFloat(thumb.style.top) + parseFloat(thumb.style.height)).toBeCloseTo(100, 1);
    });

    it('gates the thumbs by orientation: vertical, horizontal, or both with a corner', async () => {
        const page = await mount(`${AREA('id="v"', 20, true)}${AREA('id="h" orientation="horizontal"', 20, true)}${AREA('id="b" orientation="both"', 20, true)}`);
        const [v, h, b] = ['v', 'h', 'b'].map((id) => page.querySelector<GeScrollArea>(`#${id}`)!);
        await Promise.all([v, h, b].map(settle));
        const bars = (el: Element) => [...el.shadowRoot!.querySelectorAll<HTMLElement>('.scrollbar')].map((s) => s.dataset.orientation);

        expect(bars(v)).toEqual(['vertical']);
        expect(bars(h)).toEqual(['horizontal']);
        expect(bars(b)).toEqual(['vertical', 'horizontal']);
        expect(part(b, '.corner')).not.toBeNull();
        expect(part(v, '.corner')).toBeNull();
    });

    it('scrolls the content when the thumb is dragged, scaled so the thumb follows the pointer', async () => {
        const page = await mount(AREA('', 20));
        const el = page.querySelector<GeScrollArea>('ge-scroll-area')!;
        await settle(el);
        const v = viewport(el);
        const thumb = part(el, '.thumb')!;
        const { x, y } = thumb.getBoundingClientRect();
        const trackStep = 20;

        thumb.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: x + 2, clientY: y + 2 }));
        window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: x + 2, clientY: y + 2 + trackStep }));
        const dragged = v.scrollTop;
        window.dispatchEvent(new MouseEvent('mouseup'));
        window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: x + 2, clientY: y + 2 + 2 * trackStep }));
        await settle(el);

        expect(dragged).toBeGreaterThan(0);
        expect(v.scrollTop).toBe(dragged);
        expectNear(thumb.getBoundingClientRect().y - y, trackStep);
    });

    it('scrolls to the bottom on request, after layout, and is keyboard scrollable', async () => {
        const page = await mount(AREA('', 20));
        const el = page.querySelector<GeScrollArea>('ge-scroll-area')!;
        await settle(el);
        const v = viewport(el);

        v.focus();
        await userEvent.keyboard('{ArrowDown}');
        await settle(el);
        expect(v.scrollTop).toBeGreaterThan(0);

        el.scrollToBottom();
        await settle(el);
        expect(v.scrollTop).toBe(v.scrollHeight - v.clientHeight);
    });
});

// Within the track's 1px padding plus sub-pixel rounding of percentage offsets.
function expectNear(actual: number, expected: number): void {
    expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1.5);
}

/** A 100px x 200px area over 300px-tall content of `width`, in a box that may be RTL and scaled. */
async function overflowing({ dir = 'ltr', orientation = 'both', scale = 1, width = 1000 } = {}) {
    const page = await mount(
        `<div dir="${dir}" style="transform:scale(${scale});transform-origin:0 0"><ge-scroll-area orientation="${orientation}" style="height:100px;width:200px"><div style="width:${width}px;height:300px">Wide and tall content</div></ge-scroll-area></div>`,
    );
    const el = page.querySelector<GeScrollArea>('ge-scroll-area')!;
    await settle(el);
    return el;
}
const thumbOf = (el: Element, axis: string) => part(el, `[data-orientation="${axis}"] .thumb`);
const sync = async (el: GeScrollArea) => {
    viewport(el).dispatchEvent(new Event('scroll'));
    await el.updateComplete;
};

describe('ge-scroll-area thumbs with both bars, in RTL, scaled, or over grown content (shadcn-angular #295)', () => {
    it.each([
        { name: 'ltr, both bars', dir: 'ltr', orientation: 'both', scale: 1, grownTo: 0 },
        { name: 'rtl, both bars', dir: 'rtl', orientation: 'both', scale: 1, grownTo: 0 },
        { name: 'ltr, horizontal bar only', dir: 'ltr', orientation: 'horizontal', scale: 1, grownTo: 0 },
        { name: 'rtl, both bars, scaled 0.5', dir: 'rtl', orientation: 'both', scale: 0.5, grownTo: 0 },
        { name: 'ltr, both bars, content grown without a scroll', dir: 'ltr', orientation: 'both', scale: 1, grownTo: 2000 },
    ])('$name: the horizontal thumb starts at the inline-start edge and follows drag and scroll to the track end', async ({ dir, orientation, scale, grownTo }) => {
        const el = await overflowing({ dir, orientation, scale });
        if (grownTo > 0) el.querySelector<HTMLElement>(':scope > div')!.style.width = `${grownTo}px`;
        const towardEnd = dir === 'rtl' ? -1 : 1;
        const v = viewport(el);
        const track = part(el, '[data-orientation="horizontal"]')!;
        const thumb = thumbOf(el, 'horizontal')!;
        const trackRect = track.getBoundingClientRect();
        const startEdge = (rect: DOMRect) => (dir === 'rtl' ? rect.right : rect.left);
        const endEdge = (rect: DOMRect) => (dir === 'rtl' ? rect.left : rect.right);
        const hit = (x: number, y: number) => el.shadowRoot!.elementFromPoint(x, y);

        expectNear(startEdge(thumb.getBoundingClientRect()), startEdge(trackRect));

        // Grabbed at its start end (the corner both tracks share must not cover it), the thumb stays under the cursor.
        const grab = thumb.getBoundingClientRect();
        const grabX = startEdge(grab) + 3 * towardEnd;
        const grabY = grab.top + grab.height / 2;
        hit(grabX, grabY)!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: grabX, clientY: grabY }));
        globalThis.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: grabX + 40 * towardEnd, clientY: grabY }));
        globalThis.dispatchEvent(new MouseEvent('mouseup'));
        await sync(el);
        expect(v.scrollLeft * towardEnd).toBeGreaterThan(0);
        expectNear((thumb.getBoundingClientRect().left - grab.left) * towardEnd, 40);

        // At the end of the range the thumb reaches its track's end, which stops short of the shared corner only when
        // both bars show, and it is grabbable right up to that end.
        v.scrollLeft = (v.scrollWidth - v.clientWidth) * towardEnd;
        v.scrollTop = v.scrollHeight - v.clientHeight;
        await sync(el);
        const viewportRect = v.getBoundingClientRect();
        const end = thumb.getBoundingClientRect();
        const cornerGap = orientation === 'both' ? 10 * scale : 0;
        expectNear(endEdge(end), endEdge(track.getBoundingClientRect()));
        expectNear(Math.abs(endEdge(viewportRect) - endEdge(track.getBoundingClientRect())), cornerGap);
        expect(hit(endEdge(end) - 2 * towardEnd, end.top + end.height / 2)).toBe(thumb);

        const vertical = thumbOf(el, 'vertical');
        if (orientation === 'both') {
            const bottom = vertical!.getBoundingClientRect();
            expectNear(viewportRect.bottom - vertical!.parentElement!.getBoundingClientRect().bottom, cornerGap);
            expect(hit(bottom.left + bottom.width / 2, bottom.bottom - 2)).toBe(vertical);
        } else {
            expect(vertical).toBeNull();
        }
    });

    it('a vertical drag that starts as grown content turns the horizontal bar on keeps the thumb under the pointer', async () => {
        const el = await overflowing({ width: 150 });
        // Widened without a scroll or resize of the viewport: only the grab notices, and the horizontal bar it turns on
        // shortens the vertical track by the corner.
        el.querySelector<HTMLElement>(':scope > div')!.style.width = '1000px';
        const thumb = thumbOf(el, 'vertical')!;
        expect(part(el, '[data-orientation="horizontal"]')).toBeNull();

        const grab = thumb.getBoundingClientRect();
        const grabX = grab.left + grab.width / 2;
        const grabY = grab.top + 3;
        thumb.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: grabX, clientY: grabY }));
        globalThis.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: grabX, clientY: grabY + 40 }));
        globalThis.dispatchEvent(new MouseEvent('mouseup'));
        await sync(el);

        expect(part(el, '[data-orientation="horizontal"]')).not.toBeNull();
        expectNear(thumb.getBoundingClientRect().top - grab.top, 40);
    });
});

describe('ge-scroll-area: one thumb drag at a time (shadcn-angular #295)', () => {
    type Point = { identifier: number; clientX: number; clientY: number };
    /** `changed` defaults to the last finger in `touches` (the one that just landed or moved). */
    const touch = (target: EventTarget, type: string, touches: Point[], changed: Point[] = touches.slice(-1)) => {
        const make = (t: Point) => new Touch({ ...t, target: target as Element });
        const event = new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: touches.map(make), changedTouches: changed.map(make) });
        target.dispatchEvent(event);
        return event;
    };

    it('keeps following the first finger when a second finger lands on the other thumb, and still cancels the second touch', async () => {
        const el = await overflowing();
        const v = viewport(el);
        const vertical = thumbOf(el, 'vertical')!.getBoundingClientRect();
        const first = { identifier: 1, clientX: vertical.left + 2, clientY: vertical.top + 2 };
        try {
            touch(thumbOf(el, 'vertical')!, 'touchstart', [first]);
            const second = touch(thumbOf(el, 'horizontal')!, 'touchstart', [first, { identifier: 2, clientX: 20, clientY: 95 }]);
            touch(globalThis, 'touchmove', [{ ...first, clientY: first.clientY + 20 }]);

            expect(v.scrollTop).toBeGreaterThan(0);
            expect(v.scrollLeft).toBe(0);
            expect(second.defaultPrevented).toBe(true);
        } finally {
            touch(globalThis, 'touchend', [], [first]);
        }
    });

    it('follows the finger that grabbed the thumb, and only that finger lifting ends the drag', async () => {
        const el = await overflowing();
        const v = viewport(el);
        const at = thumbOf(el, 'vertical')!.getBoundingClientRect();
        // A finger already resting elsewhere comes first in `touches`; the drag must track the grabbing finger, not it.
        const resting = { identifier: 5, clientX: 20, clientY: 20 };
        const grab = { identifier: 6, clientX: at.left + 2, clientY: at.top + 2 };
        try {
            touch(thumbOf(el, 'vertical')!, 'touchstart', [resting, grab]);
            touch(globalThis, 'touchmove', [resting, { ...grab, clientY: grab.clientY + 20 }]);
            const top = v.scrollTop;
            expect(top).toBeGreaterThan(0);
            // The resting finger moving does not drag the thumb.
            touch(globalThis, 'touchmove', [{ ...resting, clientY: 80 }, { ...grab, clientY: grab.clientY + 20 }], [{ ...resting, clientY: 80 }]);
            expect(v.scrollTop).toBe(top);
            // The resting finger lifting leaves the drag running.
            touch(globalThis, 'touchend', [{ ...grab, clientY: grab.clientY + 20 }], [resting]);
            touch(globalThis, 'touchmove', [{ ...grab, clientY: grab.clientY + 40 }]);
            expect(v.scrollTop).toBeGreaterThan(top);
            const later = v.scrollTop;
            // The grabbing finger lifting ends it.
            touch(globalThis, 'touchend', [], [grab]);
            touch(globalThis, 'touchmove', [{ ...grab, clientY: grab.clientY + 60 }]);
            expect(v.scrollTop).toBe(later);
        } finally {
            touch(globalThis, 'touchend', [], [grab]);
        }
    });

    it('a drag whose mouseup never reached the window ends on a new grab or on a move with no button held', async () => {
        const el = await overflowing();
        const v = viewport(el);
        const vThumb = thumbOf(el, 'vertical')!;
        const hThumb = thumbOf(el, 'horizontal')!;
        const at = vThumb.getBoundingClientRect();
        vThumb.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: at.left + 2, clientY: at.top + 2 }));
        // A new grab of the other thumb replaces the lost drag: moving now scrolls only the horizontal axis.
        const h = hThumb.getBoundingClientRect();
        hThumb.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: h.left + 2, clientY: h.top + 2 }));
        globalThis.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: h.left + 22, clientY: h.top + 22 }));
        expect(v.scrollTop).toBe(0);
        const left = v.scrollLeft;
        expect(left).toBeGreaterThan(0);
        // No button held: the mouseup was lost outside the window, so the drag ends and later moves do nothing.
        globalThis.dispatchEvent(new MouseEvent('mousemove', { buttons: 0, clientX: h.left + 42, clientY: h.top + 2 }));
        globalThis.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: h.left + 62, clientY: h.top + 2 }));
        expect(v.scrollLeft).toBe(left);
    });

    it('starts no drag from a secondary button, and a touch move does not move or end a mouse drag', async () => {
        const el = await overflowing();
        const v = viewport(el);
        const thumb = thumbOf(el, 'vertical')!;
        const at = thumb.getBoundingClientRect();
        thumb.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 2, clientX: at.left + 2, clientY: at.top + 2 }));
        globalThis.dispatchEvent(new MouseEvent('mousemove', { buttons: 2, clientX: at.left + 2, clientY: at.top + 30 }));
        expect(v.scrollTop).toBe(0);

        thumb.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: at.left + 2, clientY: at.top + 2 }));
        touch(globalThis, 'touchmove', [{ identifier: 7, clientX: at.left + 2, clientY: at.top + 60 }]);
        expect(v.scrollTop).toBe(0);
        globalThis.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: at.left + 2, clientY: at.top + 22 }));
        expect(v.scrollTop).toBeGreaterThan(0);
        globalThis.dispatchEvent(new MouseEvent('mouseup'));
    });
});
