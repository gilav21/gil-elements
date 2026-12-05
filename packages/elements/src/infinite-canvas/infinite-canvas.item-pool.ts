import { nothing, render, type RootPart } from 'lit';
import type { CanvasItem, CanvasItemContext, CanvasItemRenderer } from './infinite-canvas.types.js';

/**
 * Recycles the hosts used to render culled canvas items.
 *
 * Angular's pool recycles `EmbeddedViewRef`s instantiated from the item `TemplateRef`. Here an item is a host `div`
 * (`data-slot="canvas-item"`, absolutely positioned in world coordinates) into which the item renderer's result is rendered
 * with Lit's `render()`. Re-rendering the same template into a recycled host reuses its DOM, which is what Angular's
 * `detectChanges()` on a reused view buys.
 *
 * A released host is removed from the DOM and its Lit part is disconnected (`setConnected(false)`), so an async directive in an
 * off-screen item stops its work as an Angular view detached from change detection does; acquiring reconnects it. Nothing is
 * destroyed while the pool has room, so scrolling a 10k graph creates hosts only up to the peak visible count. The same
 * `createCount` / `recycleCount` counters as Angular's pool keep the recycling assertions readable.
 */

/** One mounted item: the pool-owned host element and the context last rendered into it. */
export interface CanvasItemView<T extends CanvasItem = CanvasItem> {
    /** Absolutely positioned, world-coordinate host. Carries `data-slot="canvas-item"`. */
    readonly host: HTMLElement;
    /** The item and index rendered into `host`; the layer writes it, then calls {@link CanvasItemViewPool.render}. */
    readonly context: CanvasItemContext<T>;
}

interface PooledView<T extends CanvasItem> extends CanvasItemView<T> {
    part: RootPart | null;
}

/**
 * How many detached hosts the pool will hoard. Must be at least the layer's mount cap, and is deliberately the same number
 * (Angular `DEFAULT_MAX_POOL_SIZE`): a pool smaller than the mounted set destroys and rebuilds the surplus on every cull.
 */
const DEFAULT_MAX_POOL_SIZE = 600;

export class CanvasItemViewPool<T extends CanvasItem = CanvasItem> {
    private readonly pool: PooledView<T>[] = [];
    private readonly active = new Set<PooledView<T>>();

    private _createCount = 0;
    private _recycleCount = 0;

    constructor(
        /** Element the item hosts are appended to. */
        private readonly mount: HTMLElement,
        private renderer: CanvasItemRenderer<T>,
        private readonly maxPoolSize: number = DEFAULT_MAX_POOL_SIZE,
    ) {}

    /** Hosts created since construction. Should plateau. */
    get createCount(): number {
        return this._createCount;
    }

    /** Hosts taken from the pool instead of created. Should keep rising. */
    get recycleCount(): number {
        return this._recycleCount;
    }

    /** Hosts currently mounted and visible. */
    get activeCount(): number {
        return this.active.size;
    }

    /** Hosts held detached, ready to be reused. */
    get poolSize(): number {
        return this.pool.length;
    }

    /** Every live host, mounted or pooled. */
    get totalViews(): number {
        return this.active.size + this.pool.length;
    }

    /** Swaps the renderer and re-renders every mounted host with it. Pooled hosts take it when they are next rendered. */
    setRenderer(renderer: CanvasItemRenderer<T>): void {
        if (renderer === this.renderer) return;
        this.renderer = renderer;
        for (const view of this.active) this.render(view);
    }

    /** Returns a mounted host, recycled when one is available. The caller writes `context` and then calls {@link render}. */
    acquire(): CanvasItemView<T> {
        const recycled = this.pool.pop();
        if (recycled) {
            this._recycleCount++;
            this.mount.append(recycled.host);
            recycled.part?.setConnected(true);
            this.active.add(recycled);
            return recycled;
        }

        const created = this.create();
        this._createCount++;
        this.mount.append(created.host);
        this.active.add(created);
        return created;
    }

    /** Renders the host's current context. */
    render(view: CanvasItemView<T>): void {
        const pooled = view as PooledView<T>;
        const { item, index } = pooled.context;
        pooled.part = render(this.renderer(item, index), pooled.host);
    }

    /**
     * Unmounts a host and returns it to the pool. Hosts beyond the cap are destroyed rather than hoarded, so a huge one-off zoom-out
     * cannot leave the pool permanently bloated.
     */
    release(view: CanvasItemView<T>): void {
        const pooled = view as PooledView<T>;
        if (!this.active.delete(pooled)) return;
        pooled.host.remove();
        pooled.part?.setConnected(false);

        if (this.pool.length < this.maxPoolSize) {
            this.pool.push(pooled);
        } else {
            this.destroy(pooled);
        }
    }

    /** Destroys every host, mounted or pooled: their Lit parts are cleared, so nothing a renderer started is left running. */
    clear(): void {
        for (const view of this.active) this.destroy(view);
        this.active.clear();

        for (const view of this.pool) this.destroy(view);
        this.pool.length = 0;
    }

    private destroy(view: PooledView<T>): void {
        view.host.remove();
        if (!view.part) return;
        view.part.setConnected(false);
        render(nothing, view.host);
        view.part = null;
    }

    private create(): PooledView<T> {
        // The mount's own document, not the global one.
        const host = this.mount.ownerDocument.createElement('div');
        host.dataset['slot'] = 'canvas-item';
        host.style.position = 'absolute';
        host.style.left = '0';
        host.style.top = '0';
        return { host, part: null, context: { item: undefined as unknown as T, index: 0 } };
    }
}
