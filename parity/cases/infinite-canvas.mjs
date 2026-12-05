// shadcn-angular infinite-canvas.component.html + .css (class strings and the component stylesheet copied by hand): a
// `canvas-root` section painted with the dot grid, an edge canvas, and a zero-sized transform wrapper holding the pooled
// item hosts (`data-slot="canvas-item"`, absolutely placed with a translate). The grid's size and position and the wrapper's
// transform are the inline styles Angular's paint() writes for the viewport. Edges are canvas pixels drawn by script, which a
// static reference cannot reproduce: the browser tests read them back instead.
const CSS = `<style>
.canvas-root { --canvas-grid-color: color-mix(in oklab, var(--muted-foreground) 35%, transparent); touch-action: none; overscroll-behavior: contain; cursor: default;
  background-image: radial-gradient(circle, var(--canvas-grid-color, currentColor) 1px, transparent 1px); background-repeat: repeat; }
.canvas-root[data-grid='false'] { background-image: none; }
.canvas-viewport { transform-origin: 0 0; will-change: auto; }
</style>`;
const ROOT = 'canvas-root relative h-full w-full overflow-hidden bg-background select-none outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';
const CARD = 'height:100%;box-sizing:border-box;display:flex;align-items:center;justify-content:center;border:1px solid var(--border);border-radius:6px;background:var(--card);color:var(--card-foreground);font-size:12px';
const ITEMS = [
    { id: 'a', x: 0, y: 0, width: 120, height: 60 },
    { id: 'b', x: 160, y: 40, width: 120, height: 60 },
    { id: 'c', x: 40, y: 120, width: 120, height: 60 },
];
const ref = ({ x = 0, y = 0, zoom = 1, grid = true, items = [] } = {}) => {
    const spacing = 24 * zoom;
    const gridStyle = grid && spacing >= 4 ? `background-size:${spacing}px ${spacing}px;background-position:${x}px ${y}px` : 'background-image:none';
    const hosts = items
        .map((i) => `<div data-slot="canvas-item" style="position:absolute;left:0;top:0;transform:translate(${i.x}px, ${i.y}px);width:${i.width}px;height:${i.height}px"><div style="${CARD}">${i.id}</div></div>`)
        .join('');
    return `${CSS}<ui-infinite-canvas class="contents"><section class="${ROOT}" data-slot="infinite-canvas" data-panning="false" data-pan-ready="false" data-grid="${grid}" aria-label="Canvas" aria-roledescription="pannable and zoomable canvas" tabindex="0" style="${gridStyle}">
<canvas data-slot="canvas-edges" class="pointer-events-none absolute inset-0 block h-full w-full"></canvas>
<div class="canvas-viewport absolute left-0 top-0 h-0 w-0" data-slot="canvas-viewport" style="transform:translate3d(${x}px, ${y}px, 0) scale(${zoom})">${hosts}</div></section></ui-infinite-canvas>`;
};
const el = ({ x = 0, y = 0, zoom = 1, grid = true, items = [] } = {}) =>
    `<ge-infinite-canvas zoom="${zoom}" pan='${JSON.stringify({ x, y })}'${grid ? '' : ' show-grid="false"'}${items.length ? ` data-props='${JSON.stringify({ items })}' data-render="canvas"` : ''}></ge-infinite-canvas>`;
const W = 'width:344px;height:244px;';

export default {
    name: 'infinite-canvas',
    items: [
        { id: 'empty-grid', wrap: W, ref: ref(), el: el() },
        { id: 'no-grid', wrap: W, ref: ref({ grid: false }), el: el({ grid: false }) },
        { id: 'items', wrap: W, ref: ref({ items: ITEMS }), el: el({ items: ITEMS }) },
        { id: 'panned', wrap: W, ref: ref({ x: 37, y: 21, items: ITEMS }), el: el({ x: 37, y: 21, items: ITEMS }) },
        { id: 'zoomed', wrap: W, ref: ref({ x: 10, y: 10, zoom: 0.5, items: ITEMS }), el: el({ x: 10, y: 10, zoom: 0.5, items: ITEMS }) },
        { id: 'zoomed-in', wrap: W, ref: ref({ x: -20, y: -10, zoom: 2, items: ITEMS }), el: el({ x: -20, y: -10, zoom: 2, items: ITEMS }) },
        { id: 'grid-hidden-when-dense', wrap: W, ref: ref({ zoom: 0.1 }), el: el({ zoom: 0.1 }) },
        { id: 'focus', wrap: W, focus: { ref: '[data-slot=infinite-canvas]', el: '[data-slot=infinite-canvas]' }, ref: ref({ items: ITEMS }), el: el({ items: ITEMS }) },
    ],
};
