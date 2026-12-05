import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { html } from 'lit';
import '@gilav21/elements-base/tokens.css';
import './define.js';
import '../input/define.js';
import { mount, useTheme } from '../test-utils.js';
import type { GeInfiniteCanvas } from './infinite-canvas.js';
import { INFINITE_CANVAS_LOCALES } from './infinite-canvas.locales.js';
import { DEFAULT_MAX_ZOOM, DEFAULT_MIN_ZOOM } from './infinite-canvas.transform.js';
import type { CanvasEdge, CanvasItem, CanvasViewport } from './infinite-canvas.types.js';

// Port of shadcn-angular's infinite-canvas.component.spec.ts, .a11y.spec.ts and .underlay.spec.ts, plus the Lit-only parts:
// the item renderer, the light-DOM item mount, locales, the keys a control inside an item keeps, and reconnecting.

/** Canonicalizes a CSS transform through the browser's own parser (see the Angular spec). */
function normalizeTransform(value: string): string {
    const probe = document.createElement('div');
    probe.style.transform = value;
    return probe.style.transform;
}

/** Waits for the engine's rAF frame to land. */
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function canvasOf(attrs = 'aria-label="Test canvas"', style = 'height:400px;width:600px'): Promise<GeInfiniteCanvas> {
    const page = await mount(`<ge-infinite-canvas ${attrs} style="${style}"></ge-infinite-canvas>`);
    const el = page.firstElementChild as GeInfiniteCanvas;
    await el.updateComplete;
    await nextFrame();
    return el;
}

const rootOf = (el: GeInfiniteCanvas) => el.shadowRoot!.querySelector<HTMLElement>('[data-slot="infinite-canvas"]')!;
const wrapperOf = (el: GeInfiniteCanvas) => el.shadowRoot!.querySelector<HTMLElement>('[data-slot="canvas-viewport"]')!;

describe('ge-infinite-canvas (phase 1: transform, pointer, keyboard)', () => {
    let canvas: GeInfiniteCanvas;
    let root: HTMLElement;
    let wrapper: HTMLElement;

    function pointer(type: string, init: PointerEventInit): void {
        root.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 1, button: 0, ...init }));
    }

    function key(type: 'keydown' | 'keyup', init: KeyboardEventInit, target: Element = root): KeyboardEvent {
        const event = new KeyboardEvent(type, { bubbles: true, cancelable: true, composed: true, ...init });
        target.dispatchEvent(event);
        return event;
    }

    beforeEach(async () => {
        canvas = await canvasOf();
        root = rootOf(canvas);
        wrapper = wrapperOf(canvas);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('structure', () => {
        it('keeps the transform wrapper ZERO-SIZED (no giant composited layer)', () => {
            const rect = wrapper.getBoundingClientRect();
            expect(rect.width).toBe(0);
            expect(rect.height).toBe(0);
        });

        it('anchors the wrapper transform at its top-left corner', () => {
            expect(getComputedStyle(wrapper).transformOrigin).toBe('0px 0px');
        });

        it('is reachable by Tab and exposes an accessible name', () => {
            expect(root.getAttribute('tabindex')).toBe('0');
            expect(root.getAttribute('aria-label')).toBe('Test canvas');
            // A named <section> IS a region landmark, so no explicit role.
            expect(root.tagName).toBe('SECTION');
            expect(root.hasAttribute('role')).toBe(false);
            expect(root.getAttribute('aria-roledescription')).toBe('pannable and zoomable canvas');
        });

        it('disables browser touch gestures so pinch reaches the engine', () => {
            expect(getComputedStyle(root).touchAction).toBe('none');
        });

        it('fills the host, which takes the height it is given', () => {
            const box = root.getBoundingClientRect();
            expect(box.width).toBe(600);
            expect(box.height).toBe(400);
            expect(getComputedStyle(root).overflow).toBe('hidden');
            expect(getComputedStyle(root).userSelect).toBe('none');
        });
    });

    describe('pan by dragging empty space', () => {
        it('writes the pan straight onto the wrapper transform', async () => {
            pointer('pointerdown', { clientX: 100, clientY: 100 });
            pointer('pointermove', { clientX: 160, clientY: 130 });
            await nextFrame();

            expect(canvas.viewport.x).toBe(60);
            expect(canvas.viewport.y).toBe(30);
            expect(wrapper.style.transform).toBe(normalizeTransform('translate3d(60px, 30px, 0) scale(1)'));
        });

        it('marks the root as panning while the drag is live and clears it after', async () => {
            pointer('pointerdown', { clientX: 0, clientY: 0 });
            await canvas.updateComplete;
            expect(root.dataset['panning']).toBe('true');
            expect(getComputedStyle(root).cursor).toBe('grabbing');

            pointer('pointerup', { clientX: 0, clientY: 0 });
            await canvas.updateComplete;
            expect(root.dataset['panning']).toBe('false');
        });

        it('promotes the wrapper only while interacting (no permanent layer)', () => {
            expect(wrapper.style.willChange).not.toBe('transform');

            pointer('pointerdown', { clientX: 0, clientY: 0 });
            expect(wrapper.style.willChange).toBe('transform');

            pointer('pointerup', { clientX: 0, clientY: 0 });
            expect(wrapper.style.willChange).toBe('auto');
        });

        it('stops panning when the canvas loses focus mid-drag', async () => {
            pointer('pointerdown', { clientX: 0, clientY: 0 });
            pointer('pointermove', { clientX: 50, clientY: 0 });
            root.dispatchEvent(new FocusEvent('blur', { bubbles: false }));

            expect(canvas.mode).toBe('idle');
            pointer('pointermove', { clientX: 500, clientY: 0 });
            await nextFrame();
            expect(canvas.viewport.x).toBe(50);
        });
    });

    describe('a release delivered outside the root still ends the gesture', () => {
        /** A press on an ITEM: tracked with mode `idle`, so only the window listener or blur can forget it. */
        function pressItem(clientX: number, clientY: number, pointerId = 1): void {
            const card = document.createElement('div');
            card.dataset['slot'] = 'canvas-item';
            card.slot = 'items';
            canvas.append(card);
            card.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, composed: true, pointerId, button: 0, clientX, clientY }));
        }

        it('forgets an item press released on the document, not on the canvas', () => {
            pressItem(100, 100);
            expect(canvas.mode).toBe('idle');

            globalThis.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 400, clientY: 400 }));

            pointer('pointerdown', { clientX: 200, clientY: 200, pointerId: 2 });
            expect(canvas.mode).toBe('panning');
        });

        it('forgets an item press whose release the item stopped from propagating', () => {
            pressItem(100, 100);
            const card = canvas.querySelector<HTMLElement>('[data-slot="canvas-item"]')!;
            card.addEventListener('pointerup', event => event.stopPropagation());

            card.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, composed: true, pointerId: 1, clientX: 120, clientY: 100 }));

            // Were the press still tracked, this second pointer would pinch against it.
            pointer('pointerdown', { clientX: 200, clientY: 200, pointerId: 2 });
            expect(canvas.mode).toBe('panning');
        });

        it('starts a pinch from where a finger dragging an item is now, not where it pressed', async () => {
            pressItem(100, 100);
            const card = canvas.querySelector<HTMLElement>('[data-slot="canvas-item"]')!;
            card.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1, clientX: 250, clientY: 100 }));

            pointer('pointerdown', { clientX: 350, clientY: 100, pointerId: 2 });
            expect(canvas.mode).toBe('pinching');
            const before = { ...canvas.viewport };

            // Finger 1 moves 1px further: a near-still pinch, not a jump by the 150px it travelled before finger 2 landed.
            card.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1, clientX: 251, clientY: 100 }));
            await nextFrame();

            expect(canvas.viewport.zoom).toBeCloseTo(before.zoom * (99 / 100), 5);
            expect(Math.abs(canvas.viewport.x - before.x)).toBeLessThan(5);
        });

        it('forgets an item press when the canvas loses focus', () => {
            pressItem(100, 100);
            expect(canvas.mode).toBe('idle');

            root.dispatchEvent(new FocusEvent('blur', { bubbles: false }));

            pointer('pointerdown', { clientX: 200, clientY: 200, pointerId: 2 });
            expect(canvas.mode).toBe('panning');
        });

        it('stops listening on the window once removed', () => {
            pressItem(100, 100);
            canvas.remove();
            expect(() => globalThis.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }))).not.toThrow();
            expect(canvas.mode).toBe('idle');
        });
    });

    describe('wheel', () => {
        it('pans on a plain wheel and does not change zoom', async () => {
            root.dispatchEvent(new WheelEvent('wheel', { deltaX: 0, deltaY: 120, bubbles: true, cancelable: true }));
            await nextFrame();

            expect(canvas.viewport.zoom).toBe(1);
            expect(canvas.viewport.y).toBe(-120);
        });

        it('zooms on ctrl+wheel', async () => {
            root.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true }));
            await nextFrame();

            expect(canvas.viewport.zoom).toBeGreaterThan(1);
            expect(wrapper.style.transform).toBe(normalizeTransform(`translate3d(${canvas.viewport.x}px, ${canvas.viewport.y}px, 0) scale(${canvas.viewport.zoom})`));
        });

        it('zooms about the pointer, measured from the canvas origin', async () => {
            const box = root.getBoundingClientRect();
            const at = { x: box.left + 150, y: box.top + 100 };
            const before = canvas.screenToWorld(at);
            root.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, clientX: at.x, clientY: at.y, bubbles: true, cancelable: true }));
            const after = canvas.screenToWorld(at);

            expect(after.x).toBeCloseTo(before.x, 6);
            expect(after.y).toBeCloseTo(before.y, 6);
        });

        it('prevents the default so the page does not scroll behind the canvas', () => {
            const event = new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true });
            root.dispatchEvent(event);
            expect(event.defaultPrevented).toBe(true);
        });

        it('ignores a zero-delta wheel event', () => {
            const event = new WheelEvent('wheel', { deltaX: 0, deltaY: 0, bubbles: true, cancelable: true });
            root.dispatchEvent(event);
            expect(event.defaultPrevented).toBe(false);
        });
    });

    describe('keyboard operability', () => {
        it('pans with the arrow keys', async () => {
            key('keydown', { key: 'ArrowRight' });
            await nextFrame();
            expect(canvas.viewport.x).toBeLessThan(0);

            const afterRight = canvas.viewport.x;
            key('keydown', { key: 'ArrowLeft' });
            await nextFrame();
            expect(canvas.viewport.x).toBeGreaterThan(afterRight);
        });

        it('pans further when Shift is held', async () => {
            key('keydown', { key: 'ArrowDown' });
            await nextFrame();
            const plain = Math.abs(canvas.viewport.y);

            canvas.resetView();
            key('keydown', { key: 'ArrowDown', shiftKey: true });
            await nextFrame();

            expect(Math.abs(canvas.viewport.y)).toBeGreaterThan(plain);
        });

        it('zooms with + and -', async () => {
            key('keydown', { key: '+' });
            await nextFrame();
            expect(canvas.viewport.zoom).toBeGreaterThan(1);

            key('keydown', { key: '-' });
            key('keydown', { key: '-' });
            await nextFrame();
            expect(canvas.viewport.zoom).toBeLessThan(1);
        });

        it('resets the view with 0', async () => {
            key('keydown', { key: 'ArrowRight' });
            key('keydown', { key: '+' });
            key('keydown', { key: '0' });
            await nextFrame();

            expect({ ...canvas.viewport }).toEqual({ x: 0, y: 0, zoom: 1 });
        });

        it('leaves Ctrl/Cmd +, - and 0 to the browser page zoom and Alt+arrows to history', async () => {
            for (const init of [
                { key: '+', ctrlKey: true },
                { key: '-', ctrlKey: true },
                { key: '0', metaKey: true },
                { key: 'ArrowLeft', altKey: true },
            ]) {
                expect(key('keydown', init).defaultPrevented).toBe(false);
            }
            await nextFrame();

            expect({ ...canvas.viewport }).toEqual({ x: 0, y: 0, zoom: 1 });
        });

        it('consumes the keys it handles and leaves others alone', () => {
            expect(key('keydown', { key: 'ArrowUp' }).defaultPrevented).toBe(true);
            expect(key('keydown', { key: 'q' }).defaultPrevented).toBe(false);
        });

        it('treats space as the pan modifier without scrolling the page', async () => {
            const event = key('keydown', { key: ' ' });
            expect(event.defaultPrevented).toBe(true);
            expect(canvas.spacePressed).toBe(true);
            await canvas.updateComplete;
            expect(root.dataset['panReady']).toBe('true');
            expect(getComputedStyle(root).cursor).toBe('grab');

            key('keyup', { key: ' ' });
            expect(canvas.spacePressed).toBe(false);
        });

        it('pans from a press on an item while space is held', async () => {
            const card = document.createElement('div');
            card.dataset['slot'] = 'canvas-item';
            card.slot = 'items';
            canvas.append(card);
            key('keydown', { key: ' ' });
            card.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, composed: true, pointerId: 1, button: 0 }));
            expect(canvas.mode).toBe('panning');
        });

        it('focus() moves keyboard focus to the canvas region', () => {
            canvas.focus();
            expect(canvas.shadowRoot!.activeElement).toBe(root);
        });

        // Not in Angular, which pans, zooms and resets on keys typed into a field inside an item (candidate bug, see the port doc).
        it('leaves Space, 0, + and the arrows to a field or button inside an item or overlay', async () => {
            canvas.innerHTML = '<input id="field" /><button id="btn">Go</button>';
            const field = canvas.querySelector('#field')!;
            const button = canvas.querySelector('#btn')!;
            for (const k of [' ', '0', '+', '-', 'ArrowLeft']) {
                expect(key('keydown', { key: k }, field).defaultPrevented, k).toBe(false);
            }
            expect(key('keydown', { key: ' ' }, button).defaultPrevented).toBe(false);
            expect(canvas.spacePressed).toBe(false);
            expect({ ...canvas.viewport }).toEqual({ x: 0, y: 0, zoom: 1 });
        });

        it('leaves keys typed into a library control (its shadow input) alone', async () => {
            const input = document.createElement('ge-input');
            canvas.append(input);
            await (input as unknown as { updateComplete: Promise<unknown> }).updateComplete;
            const inner = input.shadowRoot!.querySelector('input')!;
            expect(key('keydown', { key: '0' }, inner).defaultPrevented).toBe(false);
            expect(key('keydown', { key: ' ' }, inner).defaultPrevented).toBe(false);
            expect({ ...canvas.viewport }).toEqual({ x: 0, y: 0, zoom: 1 });
        });

        it('ignores a key something inside already handled', () => {
            const card = document.createElement('div');
            card.tabIndex = 0;
            canvas.append(card);
            card.addEventListener('keydown', (event) => event.preventDefault());
            key('keydown', { key: 'ArrowRight' }, card);
            expect(canvas.viewport.x).toBe(0);
        });
    });

    describe('imperative API', () => {
        function centreOfRoot(): { x: number; y: number } {
            const rect = root.getBoundingClientRect();
            return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        }

        it('screenToWorld and worldToScreen round-trip through the host offset', () => {
            canvas.zoomTo(2);
            canvas.panTo({ x: 10, y: 10 });

            const screen = canvas.worldToScreen({ x: 42, y: -8 });
            const world = canvas.screenToWorld(screen);

            expect(world.x).toBeCloseTo(42, 6);
            expect(world.y).toBeCloseTo(-8, 6);
        });

        it('screenToWorld accounts for the canvas origin, not just the pan', () => {
            const origin = root.getBoundingClientRect();
            const world = canvas.screenToWorld({ x: origin.left, y: origin.top });
            expect(world.x).toBeCloseTo(0, 6);
            expect(world.y).toBeCloseTo(0, 6);
        });

        it('zoomTo clamps to the configured limits', () => {
            canvas.zoomTo(9999);
            expect(canvas.viewport.zoom).toBe(DEFAULT_MAX_ZOOM);

            canvas.zoomTo(0);
            expect(canvas.viewport.zoom).toBe(DEFAULT_MIN_ZOOM);
        });

        it('zoomBy zooms about the viewport centre by default', () => {
            const before = canvas.screenToWorld(centreOfRoot());
            canvas.zoomBy(2);
            const after = canvas.screenToWorld(centreOfRoot());

            expect(after.x).toBeCloseTo(before.x, 4);
            expect(after.y).toBeCloseTo(before.y, 4);
            expect(canvas.viewport.zoom).toBeCloseTo(2, 6);
        });

        it('panTo centres the requested world point', () => {
            canvas.panTo({ x: 100, y: -50 });
            const screen = canvas.worldToScreen({ x: 100, y: -50 });
            const centre = centreOfRoot();

            expect(screen.x).toBeCloseTo(centre.x, 4);
            expect(screen.y).toBeCloseTo(centre.y, 4);
        });

        it('takes min-zoom, max-zoom, zoom and pan from attributes and re-clamps when the limits change', async () => {
            const el = await canvasOf('min-zoom="0.5" max-zoom="2" zoom="1.5" pan=\'{"x":30,"y":-10}\'');
            expect({ ...el.viewport }).toEqual({ x: 30, y: -10, zoom: 1.5 });
            el.zoomTo(10);
            expect(el.viewport.zoom).toBe(2);
            el.maxZoom = 1.2;
            await el.updateComplete;
            expect(el.viewport.zoom).toBe(1.2);
        });
    });

    describe('viewport-change event', () => {
        it('does NOT fire per frame, only once the interaction settles', async () => {
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
            const seen: CanvasViewport[] = [];
            canvas.addEventListener('viewport-change', (event) => seen.push((event as CustomEvent<CanvasViewport>).detail));

            pointer('pointerdown', { clientX: 0, clientY: 0 });
            for (let i = 1; i <= 10; i++) pointer('pointermove', { clientX: i * 10, clientY: 0 });
            await nextFrame();

            expect(seen).toHaveLength(0);

            pointer('pointerup', { clientX: 100, clientY: 0 });
            await vi.advanceTimersByTimeAsync(200);

            expect(seen).toHaveLength(1);
            expect(seen[0]).toEqual({ x: 100, y: 0, zoom: 1 });
        });

        it('bubbles out of the element and is composed', async () => {
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
            const outer: Event[] = [];
            document.body.addEventListener('viewport-change', (event) => outer.push(event), { once: true });
            canvas.zoomTo(2);
            await vi.advanceTimersByTimeAsync(200);
            expect(outer).toHaveLength(1);
            expect(outer[0]!.composed).toBe(true);
        });
    });

    describe('reference grid', () => {
        it('tracks the pan and zoom', async () => {
            pointer('pointerdown', { clientX: 0, clientY: 0 });
            pointer('pointermove', { clientX: 12, clientY: 34 });
            await nextFrame();

            expect(root.style.backgroundPosition).toBe('12px 34px');
            expect(root.style.backgroundSize).toBe('24px 24px');
        });

        it('is removed when disabled', async () => {
            canvas.showGrid = false;
            await canvas.updateComplete;
            await nextFrame();

            expect(root.style.backgroundImage).toBe('none');
            expect(root.dataset['grid']).toBe('false');
        });

        it('is removed by show-grid="false" and follows grid-size', async () => {
            const off = await canvasOf('show-grid="false"');
            expect(rootOf(off).style.backgroundImage).toBe('none');
            const wide = await canvasOf('grid-size="40"');
            expect(rootOf(wide).style.backgroundSize).toBe('40px 40px');
        });

        it('is hidden when the dots would be too dense to read', async () => {
            canvas.zoomTo(DEFAULT_MIN_ZOOM);
            await nextFrame();

            expect(root.style.backgroundImage).toBe('none');
        });
    });

    describe('teardown', () => {
        it('removes cleanly with a frame in flight', async () => {
            pointer('pointerdown', { clientX: 0, clientY: 0 });
            pointer('pointermove', { clientX: 40, clientY: 40 });
            expect(() => canvas.remove()).not.toThrow();
            await nextFrame();
        });
    });
});

interface DemoNode extends CanvasItem {
    label: string;
}

const NODES: DemoNode[] = Array.from({ length: 12 }, (_, i) => ({
    id: i,
    x: (i % 4) * 200,
    y: Math.floor(i / 4) * 140,
    width: 160,
    height: 90,
    label: `Node ${i + 1}`,
}));

const EDGES: CanvasEdge[] = [
    { id: 'a', source: 0, target: 1 },
    { id: 'b', source: 1, target: 5, dash: [4, 4] },
];

const renderNode = (item: DemoNode) => html`<div class="node" style="height:100%;border:1px solid var(--border);border-radius:var(--radius);background:var(--card);color:var(--card-foreground);padding:.5rem;font-size:.75rem">${item.label}</div>`;

async function diagram(): Promise<GeInfiniteCanvas<DemoNode>> {
    const el = (await canvasOf('aria-label="Diagram canvas"')) as unknown as GeInfiniteCanvas<DemoNode>;
    el.renderItem = renderNode;
    el.items = NODES;
    el.edges = EDGES;
    await el.updateComplete;
    await nextFrame();
    return el;
}

/** Axe over the canvas host, with the default ruleset. */
async function audit(target: Element): Promise<string[]> {
    const results = await axe.run(target, { resultTypes: ['violations'] });
    return results.violations.map((v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`);
}

describe('ge-infinite-canvas accessibility', () => {
    it('has no axe violations with items and edges rendered, in light and dark', async () => {
        const el = await diagram();
        for (const theme of ['light', 'dark']) {
            useTheme(theme);
            await nextFrame();
            expect(await audit(el), theme).toEqual([]);
        }
        useTheme('light');
    });

    it('has no axe violations when empty', async () => {
        const el = await diagram();
        el.items = [];
        el.edges = [];
        await el.updateComplete;
        await nextFrame();
        expect(await audit(el)).toEqual([]);
    });

    it('has no axe violations in an RTL container', async () => {
        const el = await diagram();
        el.parentElement!.setAttribute('dir', 'rtl');
        await nextFrame();
        expect(await audit(el)).toEqual([]);
    });

    it('names the region from the locale when no aria-label is set, and an aria-label wins', async () => {
        const el = await canvasOf('locale="he"');
        expect(rootOf(el).getAttribute('aria-label')).toBe(INFINITE_CANVAS_LOCALES.he!.canvas);
        expect(rootOf(el).getAttribute('aria-roledescription')).toBe(INFINITE_CANVAS_LOCALES.he!.roleDescription);
        el.ariaLabel = 'Plan';
        await el.updateComplete;
        expect(rootOf(el).getAttribute('aria-label')).toBe('Plan');
        expect(await audit(el)).toEqual([]);
    });

    it('follows the page lang when no locale is set, then English', async () => {
        document.documentElement.lang = 'de';
        try {
            const el = await canvasOf('');
            expect(rootOf(el).getAttribute('aria-label')).toBe('Arbeitsfläche');
            el.locale = 'xx';
            await el.updateComplete;
            expect(rootOf(el).getAttribute('aria-label')).toBe('Arbeitsfläche');
        } finally {
            document.documentElement.lang = '';
        }
        const el = await canvasOf('');
        expect(rootOf(el).getAttribute('aria-label')).toBe('Canvas');
    });

    it('takes a partial dictionary object, filling the rest from English', async () => {
        const el = await canvasOf('');
        el.locale = { code: 'xx', canvas: 'Board' } as never;
        await el.updateComplete;
        expect(rootOf(el).getAttribute('aria-label')).toBe('Board');
        expect(rootOf(el).getAttribute('aria-roledescription')).toBe('pannable and zoomable canvas');
    });

    it('keeps the decorative edge canvas out of the accessibility tree without hiding it', async () => {
        const el = await diagram();
        const edges = el.shadowRoot!.querySelector('[data-slot="canvas-edges"]')!;
        expect(edges.hasAttribute('role')).toBe(false);
        expect(edges.hasAttribute('aria-hidden')).toBe(false);
        expect(edges.childElementCount).toBe(0);
    });

    it('draws a focus ring when focused from the keyboard', async () => {
        const el = await diagram();
        const root = rootOf(el);
        root.focus({ focusVisible: true } as FocusOptions);
        expect(root.matches(':focus-visible')).toBe(true);
        expect(getComputedStyle(root).boxShadow).not.toBe('none');
    });
});

describe('the world-space underlay slot', () => {
    async function withUnderlay(): Promise<{ el: GeInfiniteCanvas; frame: HTMLElement }> {
        const page = await mount(`<ge-infinite-canvas style="display:block;height:400px;width:400px">
            <div slot="underlay" data-testid="frame" style="position:absolute;left:20px;top:30px">behind</div>
        </ge-infinite-canvas>`);
        const el = page.firstElementChild as GeInfiniteCanvas;
        el.renderItem = (item) => html`<div data-testid="item">${item.id}</div>`;
        el.items = [{ id: 'a', x: 0, y: 0, width: 100, height: 60 }];
        await el.updateComplete;
        await nextFrame();
        return { el, frame: el.querySelector<HTMLElement>('[data-testid="frame"]')! };
    }

    it('puts it inside the ONE transform wrapper, so it cannot desync', async () => {
        const { el, frame } = await withUnderlay();
        expect(frame.assignedSlot!.parentElement).toBe(wrapperOf(el));
    });

    it('renders it before the items, so items paint on top', async () => {
        const { el, frame } = await withUnderlay();
        const slots = [...wrapperOf(el).querySelectorAll('slot')].map((slot) => slot.name);
        expect(slots).toEqual(['underlay', 'items']);
        const item = el.querySelector('[data-testid="item"]')!;
        expect(item.closest('[data-slot="canvas-items"]')!.assignedSlot!.name).toBe('items');
        expect(frame.getBoundingClientRect()).toBeTruthy();
    });

    it('pans and zooms with the plane, because it shares the wrapper', async () => {
        const { el, frame } = await withUnderlay();
        const before = frame.getBoundingClientRect().left;

        el.panTo({ x: 500, y: 0 });
        await nextFrame();

        expect(frame.getBoundingClientRect().left).not.toBe(before);
    });

    it('counts as the plane: a press on it pans', async () => {
        const { el, frame } = await withUnderlay();
        frame.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, composed: true, pointerId: 1, button: 0 }));
        expect(el.mode).toBe('panning');
    });
});

describe('overlay content in the default slot', () => {
    it('sits over the plane in screen space and keeps its own presses', async () => {
        const page = await mount(`<ge-infinite-canvas style="height:300px;width:300px">
            <div style="position:absolute;top:8px;left:8px"><button id="zoom-in">Zoom in</button></div>
        </ge-infinite-canvas>`);
        const el = page.firstElementChild as GeInfiniteCanvas;
        await el.updateComplete;
        await nextFrame();
        const button = el.querySelector('button')!;
        const clicks: Event[] = [];
        button.addEventListener('click', (event) => clicks.push(event));

        const down = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, composed: true, pointerId: 1, button: 0 });
        button.dispatchEvent(down);
        expect(el.mode).toBe('idle');
        expect(down.defaultPrevented).toBe(false);

        el.panTo({ x: 900, y: 900 });
        await nextFrame();
        const box = button.getBoundingClientRect();
        const host = el.getBoundingClientRect();
        expect(box.left - host.left).toBe(8);
    });
});

describe('items, the renderer and reconnecting', () => {
    it('mounts the item hosts in the light DOM, so page styles reach them', async () => {
        const el = await diagram();
        const node = el.querySelector<HTMLElement>('.node')!;
        expect(node).not.toBeNull();
        expect(node.closest('[data-slot="canvas-item"]')!.parentElement!.parentElement).toBe(el);
        expect(el.querySelectorAll('[data-slot="canvas-item"]')).toHaveLength(12);
    });

    it('renders no item DOM without a renderer, and does once one is set', async () => {
        const el = (await canvasOf('')) as unknown as GeInfiniteCanvas<DemoNode>;
        el.items = NODES;
        await el.updateComplete;
        await nextFrame();
        expect(el.querySelectorAll('[data-slot="canvas-item"]')).toHaveLength(0);

        el.renderItem = renderNode;
        await el.updateComplete;
        await nextFrame();
        expect(el.querySelectorAll('.node')).toHaveLength(12);
    });

    it('re-renders mounted items with a new renderer, and unmounts them when it is removed', async () => {
        const el = await diagram();
        el.renderItem = (item) => html`<b class="other">${item.label}</b>`;
        await el.updateComplete;
        expect(el.querySelectorAll('.node')).toHaveLength(0);
        expect(el.querySelectorAll('.other')).toHaveLength(12);

        el.renderItem = null;
        await el.updateComplete;
        expect(el.querySelectorAll('[data-slot="canvas-item"]')).toHaveLength(0);
    });

    it('hands the renderer the item and its index', async () => {
        const el = await diagram();
        const seen: [string | number, number][] = [];
        el.renderItem = (item, index) => {
            seen.push([item.id, index]);
            return item.label;
        };
        await el.updateComplete;
        expect(seen.sort((a, b) => a[1] - b[1])).toEqual(NODES.map((node, i) => [node.id, i]));
    });

    it('comes back after being moved to another parent', async () => {
        const el = await diagram();
        const other = document.createElement('div');
        document.body.append(other);
        other.append(el);
        await nextFrame();
        expect(el.querySelectorAll('.node')).toHaveLength(12);
        el.panTo({ x: 0, y: 0 });
        await nextFrame();
        expect(wrapperOf(el).style.transform).not.toBe('');
        other.remove();
    });

    it('moveItems moves a mounted item and its edges without replacing items', async () => {
        const el = await diagram();
        const moved = { ...NODES[0]!, x: 40, y: 400 };
        el.moveItems([moved]);
        await nextFrame();
        const host = [...el.querySelectorAll<HTMLElement>('[data-slot="canvas-item"]')].find((h) => h.textContent === 'Node 1')!;
        expect(host.style.transform).toBe('translate(40px, 400px)');
        expect(el.hitTest(el.worldToScreen({ x: 50, y: 410 }))).toEqual({ kind: 'item', id: 0 });
        expect(el.items[0]).toBe(NODES[0]);
    });
});
