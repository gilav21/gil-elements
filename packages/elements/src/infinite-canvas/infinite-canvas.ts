import { html, isServer, unsafeCSS, type PropertyValues } from 'lit';
import { UiElement } from '@gilav21/elements-base';
import css from './infinite-canvas.css?inline';
import { CanvasEdgeRenderer } from './infinite-canvas.edge-renderer.js';
import { CanvasItemLayer, DEFAULT_MAX_MOUNTED } from './infinite-canvas.item-layer.js';
import { CanvasItemViewPool } from './infinite-canvas.item-pool.js';
import { resolveInfiniteCanvasLocale, type InfiniteCanvasLocale } from './infinite-canvas.locales.js';
import { CanvasPointerMachine, type CanvasInteractionMode } from './infinite-canvas.pointer.js';
import {
    DEFAULT_FIT_PADDING,
    DEFAULT_MAX_ZOOM,
    DEFAULT_MIN_ZOOM,
    boundsOf,
    fitView,
    panTo,
    screenToWorld,
    transformCss,
    visibleWorldRect,
    worldToScreen,
    zoomAbout,
    zoomToLevel,
} from './infinite-canvas.transform.js';
import type {
    CanvasEdge,
    CanvasHit,
    CanvasItem,
    CanvasItemRenderer,
    CanvasPoint,
    CanvasRect,
    CanvasSize,
    CanvasSnapshot,
    CanvasViewport,
} from './infinite-canvas.types.js';

/** Screen pixels an arrow key pans; Shift multiplies it. */
const KEYBOARD_PAN_STEP = 64;
const KEYBOARD_PAN_MULTIPLIER = 4;
/** Multiplicative zoom applied by the `+` / `-` keys. */
const KEYBOARD_ZOOM_FACTOR = 1.25;
/** Below this on-screen dot spacing the grid is noise, so it is hidden. */
const MIN_GRID_SPACING_PX = 4;
/** Quiet period after the last input before `viewport-change` is fired. Not an animation, so `--motion` does not scale it. */
const VIEWPORT_SETTLE_MS = 120;
/** Screen-pixel margin of extra items mounted beyond the viewport edge. */
const DEFAULT_OVERSCAN = 240;

const KEYBOARD_PAN: Readonly<Record<string, CanvasPoint>> = {
    ArrowLeft: { x: 1, y: 0 },
    ArrowRight: { x: -1, y: 0 },
    ArrowUp: { x: 0, y: 1 },
    ArrowDown: { x: 0, y: -1 },
};

/**
 * A key typed into one of these belongs to the control, not to the canvas (see `ownsKey`). Native elements and ARIA widget roles only: the
 * key's origin is read from `composedPath()`, so a library control (`ge-input`, `ge-button`) is seen through to the native element in its
 * shadow root.
 */
const CONTROL =
    'input, textarea, select, button, a[href], summary, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="checkbox"], [role="combobox"], [role="link"], [role="listbox"], [role="menuitem"], [role="option"], [role="radio"], [role="searchbox"], [role="slider"], [role="spinbutton"], [role="switch"], [role="tab"], [role="textbox"]';

const defaultTrue = { fromAttribute: (value: string | null) => value !== 'false', toAttribute: (value: boolean) => (value ? null : 'false') };

/**
 * An infinitely pannable and zoomable plane: the engine under a node editor, a whiteboard or a mind map. It knows nothing about
 * nodes, ports or connections; it owns the transform, the pointer state machine, culling and recycling of item DOM, and one
 * `<canvas>` of edges.
 *
 * Items are data (`items`, each `{ id, x, y, width, height }` in world units) drawn by `renderItem(item, index)`, which returns a
 * Lit template, a Node or a string. Only the items intersecting the viewport plus `overscan` are in the DOM, in pooled hosts
 * (`[data-slot="canvas-item"]`) placed in the element's light DOM, so page styles reach them. Items must be replaced, never
 * mutated in place.
 *
 * Pan and zoom never re-render: they write one transform from a `requestAnimationFrame` callback, and `viewport-change` fires once
 * the interaction settles. Read `viewport` for the live value.
 *
 * Drag empty space (or middle-drag, or Space+drag anywhere) to pan; wheel pans, Shift+wheel pans sideways, Ctrl/Cmd+wheel and
 * trackpad pinch zoom about the pointer; two fingers pan and pinch. With the canvas focused: arrows pan (Shift: further), `+` and
 * `-` zoom, `0` resets.
 *
 * Give the element a height: it fills its parent's (`height: 100%`).
 *
 * @slot - Overlay content (toolbars, legends) laid over the plane in screen space. A press on it is not a pan.
 * @slot underlay - World-space content behind the items (group frames, region backdrops). It pans and zooms with the plane.
 * @fires viewport-change - `{ x, y, zoom }` once panning or zooming settles, not per frame.
 * @attr {number} min-zoom - Smallest allowed zoom. Defaults to `0.05`.
 * @attr {number} max-zoom - Largest allowed zoom. Defaults to `8`.
 * @attr {number} zoom - Initial zoom. Setting it (or `pan`) later sets the viewport to `pan` at this zoom. Defaults to `1`.
 * @attr {number} overscan - Screen-pixel margin of extra items mounted beyond the viewport edge; also the culling hysteresis. Defaults to `240`.
 * @attr {boolean} show-grid - Paints the reference dot grid; `show-grid="false"` hides it. Defaults to `true`.
 * @attr {number} grid-size - World-space spacing of the grid dots. Defaults to `24`.
 * @attr {number} fit-padding - Screen-pixel gap `fitView()` leaves around the content. Defaults to `48`.
 * @attr {string} aria-label - Accessible name of the canvas region. Defaults to the locale's `canvas`.
 * @attr {string} locale - Locale id or a dictionary object for the region's name and role description; defaults to the page's `lang`, then `en`.
 * @csspart canvas - The focusable region holding the plane.
 * @csspart edges - The `<canvas>` the edges are drawn on.
 * @csspart viewport - The zero-sized transform wrapper the items and the underlay hang from.
 * @cssprop --canvas-grid-color - Colour of the grid dots.
 */
export class GeInfiniteCanvas<T extends CanvasItem = CanvasItem> extends UiElement {
    static override readonly styles = [UiElement.styles, unsafeCSS(css)];
    static override readonly properties = {
        items: { attribute: false },
        edges: { attribute: false },
        renderItem: { attribute: false },
        overscan: { type: Number },
        minZoom: { type: Number, attribute: 'min-zoom' },
        maxZoom: { type: Number, attribute: 'max-zoom' },
        zoom: { type: Number },
        pan: { type: Object },
        showGrid: { attribute: 'show-grid', converter: defaultTrue },
        gridSize: { type: Number, attribute: 'grid-size' },
        fitPadding: { type: Number, attribute: 'fit-padding' },
        ariaLabel: { attribute: 'aria-label' },
        locale: {},
        interacting: { state: true },
        spacePressed: { state: true },
    };

    /** Every item on the plane; only those intersecting the viewport plus `overscan` are in the DOM. */
    declare items: readonly T[];
    /** Edges between items, drawn on one canvas beneath the item layer. Endpoints default to the items' centres. */
    declare edges: readonly CanvasEdge[];
    /** Draws one visible item into its host. Without it no item DOM is mounted (edges still draw). */
    declare renderItem: CanvasItemRenderer<T> | null;
    declare overscan: number;
    declare minZoom: number;
    declare maxZoom: number;
    declare zoom: number;
    /** Initial pan, in screen pixels. */
    declare pan: CanvasPoint;
    declare showGrid: boolean;
    declare gridSize: number;
    declare fitPadding: number;
    declare ariaLabel: string | null;
    declare locale: string | InfiniteCanvasLocale;
    /** True while a pointer interaction is in flight; drives `will-change` and the cursor. */
    declare interacting: boolean;
    /** True while the Space modifier is held. */
    declare spacePressed: boolean;

    private readonly machine = new CanvasPointerMachine({ minZoom: DEFAULT_MIN_ZOOM, maxZoom: DEFAULT_MAX_ZOOM });
    private readonly size: CanvasSize = { width: 0, height: 0 };
    private layer?: CanvasItemLayer<T>;
    private pool?: CanvasItemViewPool<T>;
    private edgeRenderer?: CanvasEdgeRenderer;
    private resizeObserver: ResizeObserver | null = null;
    private frameHandle = 0;
    private settleHandle?: ReturnType<typeof setTimeout>;
    private mounted = false;
    /** The light-DOM container the item hosts live in, slotted into the transform wrapper. Created on the client only. */
    private itemMount?: HTMLElement;

    constructor() {
        super();
        this.items = [];
        this.edges = [];
        this.renderItem = null;
        this.overscan = DEFAULT_OVERSCAN;
        this.minZoom = DEFAULT_MIN_ZOOM;
        this.maxZoom = DEFAULT_MAX_ZOOM;
        this.zoom = 1;
        this.pan = { x: 0, y: 0 };
        this.showGrid = true;
        this.gridSize = 24;
        this.fitPadding = DEFAULT_FIT_PADDING;
        this.ariaLabel = null;
        this.locale = '';
        this.interacting = false;
        this.spacePressed = false;
    }

    // ---------------------------------------------------------------- lifecycle

    override connectedCallback(): void {
        super.connectedCallback();
        if (isServer) return;
        this.itemMount ??= this.createItemMount();
        if (this.itemMount.parentNode !== this) this.append(this.itemMount);
        globalThis.addEventListener('pointerup', this.onWindowRelease, { capture: true });
        globalThis.addEventListener('pointercancel', this.onWindowRelease, { capture: true });
        // Reconnected after a move: the first update does not run again, so the engine is brought back here.
        if (this.hasUpdated && !this.mounted) this.start();
    }

    override disconnectedCallback(): void {
        super.disconnectedCallback();
        globalThis.removeEventListener('pointerup', this.onWindowRelease, { capture: true });
        globalThis.removeEventListener('pointercancel', this.onWindowRelease, { capture: true });
        this.stop();
    }

    protected override willUpdate(changed: PropertyValues<this>): void {
        if (changed.has('minZoom') || changed.has('maxZoom')) {
            this.machine.setLimits(this.limits());
            this.requestFrame();
        }
        if (changed.has('pan') || changed.has('zoom')) {
            this.machine.setViewport({ x: this.pan?.x ?? 0, y: this.pan?.y ?? 0, zoom: this.zoom });
            this.requestFrame();
        }
        if (changed.has('showGrid') || changed.has('gridSize')) this.requestFrame();
        // One pass for all three, as Angular's single effect: every change to either rebuilds the layer and the edges once.
        if (changed.has('items') || changed.has('edges') || changed.has('renderItem')) {
            this.rebuildLayer(this.items);
            this.rebuildEdges(this.items, this.edges);
            this.requestFrame();
        }
    }

    protected override firstUpdated(): void {
        this.start();
    }

    protected override render() {
        const t = this.t;
        return html`<section
            part="canvas"
            class="root"
            data-slot="infinite-canvas"
            data-panning=${String(this.interacting)}
            data-pan-ready=${String(this.spacePressed)}
            data-grid=${String(this.showGrid)}
            aria-label=${this.ariaLabel ?? t.canvas}
            aria-roledescription=${t.roleDescription}
            tabindex="0"
            @pointerdown=${this.onPointerDown}
            @pointermove=${this.onPointerMove}
            @pointerup=${this.onPointerUp}
            @pointercancel=${this.onPointerUp}
            @lostpointercapture=${this.onPointerUp}
            @wheel=${this.onWheel}
            @keydown=${this.onKeyDown}
            @keyup=${this.onKeyUp}
            @blur=${this.onBlur}
        >
            <canvas part="edges" class="edges" data-slot="canvas-edges"></canvas>
            <div part="viewport" class="viewport" data-slot="canvas-viewport"><slot name="underlay"></slot><slot name="items"></slot></div>
            <slot></slot>
        </section>`;
    }

    /** The dictionary in use: `locale`, else the page `lang`, else English. */
    get t(): InfiniteCanvasLocale {
        return resolveInfiniteCanvasLocale(this.locale);
    }

    // ----------------------------------------------------------- imperative API

    /** The live viewport. Mutated in place every frame: copy it before storing. */
    get viewport(): Readonly<CanvasViewport> {
        return this.machine.viewport;
    }

    /** Current interaction state of the pointer machine. */
    get mode(): CanvasInteractionMode {
        return this.machine.mode;
    }

    /** Converts a point in client pixels to world coordinates. */
    screenToWorld(point: CanvasPoint): CanvasPoint {
        return screenToWorld(this.toLocal(point), this.machine.viewport);
    }

    /** Converts a world point to client pixels. */
    worldToScreen(point: CanvasPoint): CanvasPoint {
        const local = worldToScreen(point, this.machine.viewport);
        const origin = this.originOffset();
        return { x: local.x + origin.x, y: local.y + origin.y };
    }

    /** Zooms to an absolute level about the centre of the viewport. */
    zoomTo(zoom: number): void {
        this.machine.setViewport(zoomToLevel(this.machine.viewport, zoom, this.size, this.limits()));
        this.commit();
    }

    /** Multiplies the current zoom, about a client-pixel anchor or the viewport centre. */
    zoomBy(factor: number, anchor?: CanvasPoint): void {
        const point = anchor ? this.toLocal(anchor) : { x: this.size.width / 2, y: this.size.height / 2 };
        this.machine.setViewport(zoomAbout(this.machine.viewport, factor, point, this.limits()));
        this.commit();
    }

    /** Centres the given world point in the viewport. */
    panTo(worldPoint: CanvasPoint): void {
        this.machine.setViewport(panTo(this.machine.viewport, worldPoint, this.size));
        this.commit();
    }

    /**
     * Scales and centres the content so it all fits, leaving `fit-padding` around it; the identity viewport when there is no
     * content. The scale is clamped to `min-zoom` / `max-zoom`, so content needing a smaller scale is centred but not fully visible.
     */
    fitView(): void {
        this.machine.setViewport(fitView(this.contentBounds(), this.size, { padding: this.fitPadding, ...this.limits() }));
        this.commit();
    }

    /** Returns to pan (0, 0) at zoom 1. */
    resetView(): void {
        this.machine.setViewport({ x: 0, y: 0, zoom: 1 });
        this.commit();
    }

    /** The world-space rectangle currently on screen. */
    visibleWorldRect(): CanvasRect {
        return visibleWorldRect(this.machine.viewport, this.size);
    }

    /**
     * Moves a few items now, without going through `items`: the drag path. Replacing `items` makes everything derived from it re-run
     * over the whole graph to learn that one item moved; this re-indexes and re-positions only the moved ones and re-anchors their
     * edges. Hand the whole array back through `items` once, on drop.
     */
    moveItems(moved: readonly T[]): void {
        if (moved.length === 0) return;
        this.layer?.moveItems(moved);
        this.edgeRenderer?.moveItems(moved);
        this.requestFrame();
    }

    /**
     * The item or edge under a client point, or `null`. The one entry point for both hit tests, with a defined z-order: items win
     * over edges, as the item layer paints above the edge canvas.
     */
    hitTest(point: CanvasPoint): CanvasHit | null {
        const world = this.screenToWorld(point);

        const item = this.layer?.hitTest(world.x, world.y);
        if (item) return { kind: 'item', id: item.id };

        const edge = this.edgeRenderer?.hitTest(world.x, world.y, this.machine.viewport);
        return edge ? { kind: 'edge', id: edge.id } : null;
    }

    /** Serializes the viewport and content. Round-trips through {@link fromJSON}. */
    toJSON(): CanvasSnapshot {
        const { x, y, zoom } = this.machine.viewport;
        return {
            version: 1,
            viewport: { x, y, zoom },
            items: this.items.map((item) => ({ ...item })),
            edges: this.edges.map((edge) => ({ ...edge })),
        };
    }

    /**
     * Restores the viewport from a snapshot. Items and edges stay the page's own: read them off the snapshot and set them, so the
     * data flow stays one-directional.
     */
    fromJSON(snapshot: CanvasSnapshot): void {
        this.machine.setViewport(snapshot.viewport);
        this.layer?.invalidate();
        this.commit();
    }

    /** Moves keyboard focus to the canvas region. */
    override focus(options?: FocusOptions): void {
        this.root?.focus(options);
    }

    // -------------------------------------------------------------- event entry

    private readonly onPointerDown = (event: PointerEvent): void => {
        const started = this.machine.pointerDown(
            { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, button: event.button },
            this.isEmptySpace(event),
        );
        if (!started) return;

        event.preventDefault();
        this.captureQuietly(event.pointerId);
        this.beginInteraction();
    };

    /**
     * Every move is fed, idle too: a finger resting on an item is tracked in `idle`, and its position must be current when a
     * second finger turns the two into a pinch (else the pinch starts from the press point and jumps on the first move).
     * While idle the machine only records the position and answers false.
     */
    private readonly onPointerMove = (event: PointerEvent): void => {
        if (this.machine.pointerMove({ pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY })) this.requestFrame();
    };

    /** A lifted pointer is always forgotten, even one the engine was not acting on, so the next press finds no stale partner. */
    private readonly onPointerUp = (event: PointerEvent): void => {
        const wasInteracting = this.machine.mode !== 'idle';
        this.machine.pointerUp(event.pointerId);
        this.releaseCapture(event.pointerId);
        if (wasInteracting) this.endInteractionIfIdle();
    };

    /**
     * The release is caught on the window as well: it is delivered wherever the pointer is, and after an item drag that is often
     * outside the canvas (the capturing item host was recycled, or the drop landed on a sibling). Only a pointer this engine tracks.
     * In the capture phase, so item code that stops the release's propagation cannot leave the pointer tracked; the region's own
     * listener then finds it already released and does nothing.
     */
    private readonly onWindowRelease = (event: PointerEvent): void => {
        if (!this.machine.tracks(event.pointerId)) return;
        this.onPointerUp(event);
    };

    /** Losing focus mid-drag must not leave the machine stuck, nor a pointer tracked for ever. */
    private readonly onBlur = (): void => {
        this.machine.setSpacePressed(false);
        this.spacePressed = false;
        const interacting = this.machine.mode !== 'idle';
        this.machine.cancel();
        if (interacting) this.endInteraction();
    };

    private readonly onWheel = (event: WheelEvent): void => {
        const local = this.toLocal({ x: event.clientX, y: event.clientY });
        const changed = this.machine.wheel({
            deltaX: event.deltaX,
            deltaY: event.deltaY,
            deltaMode: event.deltaMode,
            ctrlKey: event.ctrlKey,
            metaKey: event.metaKey,
            shiftKey: event.shiftKey,
            clientX: local.x,
            clientY: local.y,
        });
        if (!changed) return;

        event.preventDefault();
        this.requestFrame();
        this.scheduleSettle();
    };

    private readonly onKeyDown = (event: KeyboardEvent): void => {
        if (!this.ownsKey(event)) return;
        if (event.key === ' ') {
            this.setSpace(true);
            event.preventDefault();
            return;
        }
        if (this.applyKeyboardCommand(event)) event.preventDefault();
    };

    private readonly onKeyUp = (event: KeyboardEvent): void => {
        if (event.key === ' ') this.setSpace(false);
    };

    // ------------------------------------------------------------------ helpers

    private get root(): HTMLElement | null {
        return this.renderRoot?.querySelector<HTMLElement>('[data-slot="infinite-canvas"]') ?? null;
    }

    private get wrapper(): HTMLElement | null {
        return this.renderRoot?.querySelector<HTMLElement>('[data-slot="canvas-viewport"]') ?? null;
    }

    private createItemMount(): HTMLElement {
        const mount = this.ownerDocument.createElement('div');
        mount.slot = 'items';
        mount.dataset['slot'] = 'canvas-items';
        // No box of its own: the hosts are positioned against the zero-sized transform wrapper.
        mount.style.display = 'contents';
        return mount;
    }

    /** Brings the engine up: measuring, the resize observer, the edge canvas, the item layer, and a first paint. */
    private start(): void {
        const root = this.root;
        const edgeCanvas = this.renderRoot.querySelector<HTMLCanvasElement>('[data-slot="canvas-edges"]');
        if (!root || !edgeCanvas) return;
        this.mounted = true;
        this.measure();

        if (typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => {
                this.measure();
                this.resizeEdgeCanvas();
                this.layer?.invalidate();
                this.requestFrame();
            });
            this.resizeObserver.observe(root);
        }
        this.edgeRenderer ??= createEdgeRenderer(edgeCanvas);
        this.resizeEdgeCanvas();
        this.rebuildLayer(this.items);
        this.rebuildEdges(this.items, this.edges);
        this.paint();
    }

    /** Tears down what {@link start} built; a reconnect starts again. */
    private stop(): void {
        this.mounted = false;
        this.edgeRenderer?.clear();
        this.pool?.clear();
        this.pool = undefined;
        this.layer = undefined;
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
        if (this.frameHandle) cancelAnimationFrame(this.frameHandle);
        this.frameHandle = 0;
        if (this.settleHandle) clearTimeout(this.settleHandle);
        this.settleHandle = undefined;
        this.machine.cancel();
        this.interacting = false;
    }

    /**
     * Whether a press landed on the plane rather than on a mounted item. The underlay counts as the plane (as in Angular); overlay
     * content in the default slot does not, so a press on a toolbar button is the button's.
     */
    private isEmptySpace(event: PointerEvent): boolean {
        for (const node of event.composedPath()) {
            if (node === this) break;
            if (!(node instanceof Element)) continue;
            if (node.getAttribute('data-slot') === 'canvas-item') return false;
            if (node.parentNode === this && node !== this.itemMount && node.slot !== 'underlay') return false;
        }
        return true;
    }

    /**
     * Whether a key is the canvas's own. Not one already handled, and not one typed into a control (a field, a button, a widget)
     * inside an item or an overlay: Space, `0`, `+`, `-` and the arrows are that control's.
     */
    private ownsKey(event: KeyboardEvent): boolean {
        if (event.defaultPrevented) return false;
        const origin = event.composedPath()[0];
        if (origin === this.root || !(origin instanceof Element)) return true;
        return !origin.closest(CONTROL);
    }

    /**
     * World bounds of every item, or `null` when there are none. Read from `items`, not the layer: the layer receives a new
     * array only in the next update, and `canvas.items = next; canvas.fitView()` must fit `next`.
     */
    private contentBounds(): CanvasRect | null {
        return boundsOf(this.items);
    }

    /**
     * Culls to the current viewport. Runs at the end of every frame but exits immediately while the viewport is still inside the
     * overscan window, so the spatial index is queried on viewport crossings, not per frame.
     */
    private cull(): void {
        this.layer?.update(visibleWorldRect(this.machine.viewport, this.size), this.overscan / this.machine.viewport.zoom);
    }

    private rebuildLayer(items: readonly T[]): void {
        if (!this.mounted || !this.itemMount) return;

        const renderer = this.renderItem;
        if (!renderer) {
            this.pool?.clear();
            this.pool = undefined;
            this.layer = undefined;
            return;
        }

        if (this.pool) this.pool.setRenderer(renderer);
        // The pool holds at least as many hosts as the layer will mount, or every cull past it destroys and rebuilds the surplus.
        else this.pool = new CanvasItemViewPool<T>(this.itemMount, renderer, DEFAULT_MAX_MOUNTED);
        this.layer ??= new CanvasItemLayer<T>(this.pool);
        this.layer.setItems(items);
    }

    /** Hands the edge renderer the edges and the layer's id index (built here only when there is no layer). */
    private rebuildEdges(items: readonly T[], edges: readonly CanvasEdge[]): void {
        if (!this.edgeRenderer) return;
        const byId = this.layer?.itemsById ?? new Map(items.map((item) => [item.id, item]));
        this.edgeRenderer.setEdges(edges, byId);
    }

    private limits(): { minZoom: number; maxZoom: number } {
        return { minZoom: this.minZoom, maxZoom: this.maxZoom };
    }

    private measure(): void {
        const rect = this.root?.getBoundingClientRect();
        this.size.width = rect?.width ?? 0;
        this.size.height = rect?.height ?? 0;
    }

    private originOffset(): CanvasPoint {
        const rect = this.root?.getBoundingClientRect();
        return { x: rect?.left ?? 0, y: rect?.top ?? 0 };
    }

    /** Client coordinates to coordinates relative to the canvas region. */
    private toLocal(point: CanvasPoint): CanvasPoint {
        const origin = this.originOffset();
        return { x: point.x - origin.x, y: point.y - origin.y };
    }

    private setSpace(down: boolean): void {
        if (this.machine.spacePressed === down) return;
        this.machine.setSpacePressed(down);
        this.spacePressed = down;
    }

    /** Returns true when the key was handled. */
    private applyKeyboardCommand(event: KeyboardEvent): boolean {
        // Ctrl/Cmd +, - and 0 are the browser's page zoom (an accessibility feature) and Alt+arrows its history: never take them.
        if (event.ctrlKey || event.metaKey || event.altKey) return false;
        const pan = KEYBOARD_PAN[event.key];
        if (pan) {
            const step = event.shiftKey ? KEYBOARD_PAN_STEP * KEYBOARD_PAN_MULTIPLIER : KEYBOARD_PAN_STEP;
            const { x, y, zoom } = this.machine.viewport;
            this.machine.setViewport({ x: x + pan.x * step, y: y + pan.y * step, zoom });
            this.commit();
            return true;
        }
        if (event.key === '+' || event.key === '=') {
            this.zoomBy(KEYBOARD_ZOOM_FACTOR);
            return true;
        }
        if (event.key === '-' || event.key === '_') {
            this.zoomBy(1 / KEYBOARD_ZOOM_FACTOR);
            return true;
        }
        if (event.key === '0') {
            this.resetView();
            return true;
        }
        return false;
    }

    /** Takes the pointer, or carries on without it: `setPointerCapture` throws for a pointer the browser does not consider active. */
    private captureQuietly(pointerId: number): void {
        try {
            this.root?.setPointerCapture(pointerId);
        } catch {
            // No active pointer with that id. Events still arrive by bubbling.
        }
    }

    private releaseCapture(pointerId: number): void {
        const root = this.root;
        if (root?.hasPointerCapture(pointerId)) root.releasePointerCapture(pointerId);
    }

    /** Split out so the mode check gets fresh control-flow analysis: re-reading the getter after its own guard sees it narrowed. */
    private endInteractionIfIdle(): void {
        if (this.machine.mode === 'idle') this.endInteraction();
    }

    private beginInteraction(): void {
        this.interacting = true;
        const wrapper = this.wrapper;
        if (wrapper) wrapper.style.willChange = 'transform';
        if (this.settleHandle) clearTimeout(this.settleHandle);
    }

    private endInteraction(): void {
        this.interacting = false;
        const wrapper = this.wrapper;
        if (wrapper) wrapper.style.willChange = 'auto';
        this.scheduleSettle();
    }

    /** Applies an imperative viewport change: repaint now, notify once settled. */
    private commit(): void {
        this.requestFrame();
        this.scheduleSettle();
    }

    private scheduleSettle(): void {
        if (this.settleHandle) clearTimeout(this.settleHandle);
        this.settleHandle = setTimeout(() => {
            this.settleHandle = undefined;
            const { x, y, zoom } = this.machine.viewport;
            this.dispatchEvent(new CustomEvent<CanvasViewport>('viewport-change', { detail: { x, y, zoom }, bubbles: true, composed: true }));
        }, VIEWPORT_SETTLE_MS);
    }

    private requestFrame(): void {
        if (this.frameHandle || !this.mounted) return;
        this.frameHandle = requestAnimationFrame(this.renderFrame);
    }

    private readonly renderFrame = (): void => {
        this.frameHandle = 0;
        this.paint();
    };

    /** The entire hot path: one style write on the wrapper and up to three on the region's grid background. No re-render, no layout read. */
    private paint(): void {
        if (!this.mounted) return;
        const viewport = this.machine.viewport;
        const wrapper = this.wrapper;
        if (wrapper) wrapper.style.transform = transformCss(viewport);
        this.paintGrid(viewport);
        this.edgeRenderer?.draw(viewport, visibleWorldRect(viewport, this.size));
        this.cull();
    }

    private resizeEdgeCanvas(): void {
        this.edgeRenderer?.resize(this.size.width, this.size.height, globalThis.devicePixelRatio || 1);
    }

    private paintGrid(viewport: CanvasViewport): void {
        const root = this.root;
        if (!root) return;
        const spacing = this.gridSize * viewport.zoom;

        if (!this.showGrid || spacing < MIN_GRID_SPACING_PX) {
            root.style.backgroundImage = 'none';
            return;
        }

        root.style.backgroundImage = '';
        root.style.backgroundSize = `${spacing}px ${spacing}px`;
        root.style.backgroundPosition = `${viewport.x}px ${viewport.y}px`;
    }
}

/** The edge renderer, or none where the browser has no 2D canvas context (the items still work; Angular throws instead). */
function createEdgeRenderer(canvas: HTMLCanvasElement): CanvasEdgeRenderer | undefined {
    try {
        return new CanvasEdgeRenderer(canvas);
    } catch {
        return undefined;
    }
}
