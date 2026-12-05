# Porting shadcn-angular `ui-infinite-canvas` to gil-elements (`ge-infinite-canvas`)

The port plan for the infinite canvas and the node editor built on it, with the wave plan. Wave 1 (the core canvas) shipped
with this document (PR #84); wave 2 (the node editor's pure model) is `docs/infinite-canvas-wave-2-spec.md`. Every later wave gets its own spec (`docs/infinite-canvas-wave-N-spec.md`) and its own PR.

Angular reference: `packages/components/ui/infinite-canvas/` on shadcn-angular `origin/master` `8363067e` (2026-12-04),
read through `git show` only ("AC/" below). About 1.3 MB with specs: the core canvas (~3.4k source lines, ~3.9k spec
lines), the node editor (~7.5k / ~8.4k) and ten node-editor addons (~5.9k / ~4.9k). The node-editor and addon inventory
is Appendix A.

---

## 1. The Angular core canvas

### 1.1 Files

| File | Lines | What it is | Spec (lines / `it`) |
|---|---|---|---|
| `infinite-canvas.component.ts` + `.html` (66) + `.css` (52) | 764 | `ui-infinite-canvas`: inputs, the rAF paint loop, pointer/wheel/key entry, the imperative API | `component.spec` 413 / 31, `integration.spec` 320 / 22, `a11y.spec` 115 / 3, `underlay.spec` 96 / 3, `perf.spec` 324 / 5 |
| `infinite-canvas-item.directive.ts` | 59 | `[uiInfiniteCanvasItem]` marks the item `TemplateRef`; `ofType` only narrows the template's type | (none) |
| `infinite-canvas.transform.ts` | 208 | pure viewport maths: `clampZoom`, `worldToScreen`, `screenToWorld`, `zoomAbout`, `zoomToLevel`, `panBy`, `panTo`, `visibleWorldRect`, `inflateRect`, `rectsIntersect`, `rectContains`, `boundsOf`, `fitView`, `transformCss`; `DEFAULT_MIN_ZOOM` 0.05, `DEFAULT_MAX_ZOOM` 8, `DEFAULT_FIT_PADDING` 48 | `transform.spec` 275 / 36 |
| `infinite-canvas.pointer.ts` | 339 | `CanvasPointerMachine`: DOM-free state machine (`idle` / `panning` / `pinching`), every pointer tracked, wheel conventions (ctrl/cmd zoom about the cursor with a clamped exponential step, shift pans sideways), pinch = zoom about the midpoint plus the midpoint's pan | `pointer.spec` 402 / 40 |
| `infinite-canvas.spatial-hash.ts` | 243 | `SpatialHash`: uniform grid, O(1) insert/move/remove, query falls back to a linear scan when the rect spans more cells than items, non-finite boxes get no cells | `spatial-hash.spec` 218 / 23 |
| `infinite-canvas.item-layer.ts` | 537 | `CanvasItemLayer`: culling with overscan hysteresis (`safeRect`), the drag fast path (`setItems` with same-order identity diff, `moveItems`), the 600-item mount cap with a density-sized region and a heap of the nearest items, `hitTest` (latest index wins), `cellSizeFor` (2x median span) | `item-layer.spec` 889 / 43 |
| `infinite-canvas.item-pool.ts` | 193 | `CanvasItemViewPool`: recycles `EmbeddedViewRef`s in `data-slot="canvas-item"` hosts, detached from change detection while pooled, cap 600 | (in `item-layer.spec`) |
| `infinite-canvas.edge-renderer.ts` | 703 | `CanvasEdgeRenderer`: one `<canvas>`, DPR-sized; world-space `Path2D` per edge built lazily and cached by endpoint identity then geometry; one stroke per `{color,width,dash}` batch; sampled above 4,000 visible edges; built-path trim; `isPointInStroke` hit test (6 screen px) on drawn edges only; anchors and bezier curves | `edge-renderer.spec` 837 / 45 |
| `infinite-canvas.types.ts` | 108 | `CanvasPoint`, `CanvasRect`, `CanvasSize`, `CanvasViewport`, `CanvasZoomLimits`, `CanvasItem`, `CanvasEdge` (+ `CanvasEdgeCurve`), `CanvasHit`, `CanvasSnapshot` | |
| `infinite-canvas.locales.ts` | 26 | `InfiniteCanvasLocale`: `canvas`, `roleDescription`, 10 languages | |
| `infinite-canvas.stories.ts` | 206 | Storybook (Default, ItemsOnly, NoGrid, ZoomedOut, ClampedZoom, 10k) | not ported (the demo page replaces it) |

### 1.2 Public API (`InfiniteCanvasComponent`, selector `ui-infinite-canvas`, exportAs `uiInfiniteCanvas`)

- Inputs: `items` (`readonly T[]`), `overscan` (240), `edges`, `class`, `minZoom` (0.05), `maxZoom` (8), `zoom` (1),
  `pan` (`{0,0}`), `showGrid` (true), `gridSize` (24), `ariaLabel`, `locale`, `fitPadding` (48).
- Output: `viewportChange` (`CanvasViewport`), emitted 120 ms after the last input, never per frame.
- Public: `viewport` (live, mutated in place), `mode`, `interacting` and `spacePressed` signals, `screenToWorld`,
  `worldToScreen` (client pixels), `zoomTo`, `zoomBy(factor, anchor?)`, `panTo(world)`, `fitView`, `resetView`,
  `visibleWorldRect`, `moveItems(moved)`, `hitTest(screen)` (items over edges), `toJSON` / `fromJSON` (viewport only),
  `focus`.
- Template: `<section data-slot="infinite-canvas" tabindex=0 aria-label aria-roledescription>` with the edge `<canvas
  data-slot="canvas-edges">`, the zero-sized `div data-slot="canvas-viewport"` holding `<ng-content
  select="[uiCanvasUnderlay]">` then the item anchor, then the default `<ng-content>` (overlays).

### 1.3 Behaviours that define it

- **Hot path off the framework.** Pan and zoom mutate one viewport object and write `style.transform` on the wrapper,
  the grid's `background-size/position` on the root, redraw the edge canvas and cull, all from one rAF. Nothing
  re-renders per frame.
- **Grid** is a radial-gradient background on the root, hidden below 4 screen px spacing or with `showGrid=false`.
- **Pointer.** Pan on a primary press on empty space (not inside `[data-slot=canvas-item]`), on any middle press or any
  press while Space is held; a second pointer pinches whatever the first rests on; lifting one finger of a pinch keeps
  panning. Releases are also caught on the window; blur cancels everything (also item presses tracked as idle).
  `setPointerCapture` failures are swallowed. `will-change: transform` only while interacting.
- **Wheel**: plain pans, Shift pans sideways, Ctrl/Cmd (and trackpad pinch) zooms about the cursor.
- **Keys** on the focused region: arrows pan 64 px (Shift x4), `+`/`=` and `-`/`_` zoom x1.25, `0` resets, Space arms pan.
- **Virtualisation**: only items in the viewport plus overscan are mounted, at most 600 (nearest the centre), in pooled hosts.
- **Edges** are canvas: cached world paths, batched strokes, culled by AABB, sampled when huge, hit-tested exactly.
- **a11y**: a named `<section>` is a region landmark with a role description; the edge canvas has no role and no
  `aria-hidden` (a bare canvas adds nothing to the tree).

---

## 2. The Lit design (wave 1, shipped)

### 2.1 Elements, parts and how items are provided

One element, `ge-infinite-canvas` (`packages/elements/src/infinite-canvas/`). There is no `ge-infinite-canvas-item`:
Angular's item directive only marks a template, and a template cannot be virtualised as static children (you cannot
project 10,000 elements and cull them). As in the data table (renderer functions, port doc section 7.4), items are
**data plus a renderer**:

```ts
canvas.items = nodes;                        // CanvasItem[]: { id, x, y, width, height, ...yours }
canvas.edges = links;                        // CanvasEdge[]
canvas.renderItem = (item, index) => html`<my-card .node=${item}></my-card>`; // TemplateResult | Node | string
```

- The renderer is called when a pooled host is (re)used for an item; Lit's `render()` into the same host reuses its DOM
  for the same template, which is what Angular's `detectChanges()` on a recycled view buys. A released host's Lit part is
  disconnected (`setConnected(false)`), the counterpart of a view detached from change detection; async directives see it.
- **Shadow DOM for the frame, light DOM for the items.** The region, the edge canvas and the transform wrapper are in the
  shadow root (parts `canvas`, `edges`, `viewport`). The item hosts (`div[data-slot="canvas-item"]`) live in a light-DOM
  container (`div[data-slot="canvas-items"][slot="items"]`, `display: contents`) that the element appends to itself on
  connect and that is slotted into the wrapper. Page CSS therefore reaches item content, as it does in Angular, while the
  hosts still hang from the one transformed wrapper.
- `slot="underlay"` (Angular `[uiCanvasUnderlay]`) sits in the wrapper before the items slot, so it pans with the plane and
  paints under items. The default slot is screen-space overlay content after the wrapper (Angular's bare `<ng-content>`).

### 2.2 Public API

Attributes: `min-zoom`, `max-zoom`, `zoom`, `pan` (JSON `{"x":..,"y":..}`), `overscan`, `show-grid` (default true,
`="false"` turns it off), `grid-size`, `fit-padding`, `aria-label`, `locale`. Properties also: `items`, `edges`,
`renderItem`. Event: `viewport-change` (`detail` = `{x, y, zoom}`, bubbles, composed). Methods and getters: exactly the
Angular list in 1.2. Exports: the element, every pure module (`transform`, `CanvasPointerMachine`, `SpatialHash`,
`CanvasItemLayer`, `CanvasItemViewPool`, `CanvasEdgeRenderer`), the types, `INFINITE_CANVAS_LOCALES` and
`resolveInfiniteCanvasLocale`. CSS: `--canvas-grid-color`; parts `canvas`, `edges`, `viewport`.

### 2.3 The engine modules

`transform`, `pointer`, `spatial-hash`, `edge-renderer` and `item-layer` are Angular's files with only the changes
`noUncheckedIndexedAccess` needs (non-null assertions on indexed reads, a `swap` helper in the heap) and the item
context renamed from `$implicit` to `item`. `item-pool` is rewritten for Lit (section 2.1). Their Angular specs are ported
case for case: pure ones as node tests, the canvas and DOM ones as browser tests.

### 2.4 Edge rendering, spatial hash, pointer and zoom

Unchanged from Angular (sections 1.1 and 1.3): one DPR-scaled `<canvas>` under the wrapper, `currentColor` strokes by
default, the same caps (4,000 built paths, 600 mounted items) and hysteresis. The pointer machine is fed from one set
of listeners on the shadow region; the window `pointerup`/`pointercancel` safety net is added in `connectedCallback` and
removed in `disconnectedCallback`. Empty space is decided on `composedPath()` (section 4, deviation 2).

### 2.5 Keyboard, a11y, RTL

- Same keys as Angular on the focused region; keys typed into a control inside an item or overlay are the control's
  (deviation 1). `focus()` focuses the region.
- Region name: `aria-label` if set, else the locale's `canvas`; role description from the locale. No hard-coded English:
  both default strings come from the dictionary (the rule PR #82 adds).
- axe clean in light, dark and RTL (browser test), focus ring as Angular's (`ring-2 ring-offset-2`, see bug 4).
- RTL: the plane is physical, as in Angular. World x grows to the right in every direction, arrows pan physically, and
  nothing flips; overlay content positions itself with logical properties if it wants to. The node editor keeps
  Angular's `dir="ltr"` port buttons so dots match world anchors.

### 2.6 SSR, locale, motion

- **SSR**: `render()` touches no DOM. The item container, listeners, `ResizeObserver`, edge context and frames start in
  `connectedCallback` / `firstUpdated` (guarded by `isServer`). The server output is the labelled region with its slots
  (`ssr.node.test.ts`).
- **Locale**: `locale` takes an id or a dictionary object (partial ones are filled from English); unset, the page `lang`
  (this library's stand-in for `UI_LOCALE_ID`), then English (`pickLocale`, `shared/locale-lookup.ts`). The two keys are
  checked by `shared/component-locales.node.test.ts` (ten ids, same keys, he/ar RTL).
- **Motion**: the core animates nothing (Angular neither): pan and zoom follow input directly, and the 120 ms settle delay
  is a debounce, not an animation, so `--motion` does not scale it. The reduced-motion rule is kept. Later waves that
  animate (the node editor's recently-ran highlight, animated `focusNode`) use `motionTime()` in CSS and `motionScale()` in
  script (`shared/motion.ts`), and stop at `--motion: 0`.

### 2.7 Packaging

- `@gilav21/elements/infinite-canvas` (class, engine, types, locales) and `/infinite-canvas/define`.
- The node editor is `@gilav21/elements/infinite-canvas/node-editor` (+ `/define` once the element lands); it imports the canvas,
  because it is built on it. Since wave 2 the entry holds the pure model; the package root re-exports it only with the element.
- Each addon is its own entry, `@gilav21/elements/infinite-canvas/addons/<name>` (+ `/define` where it has an element). An
  addon never imports the canvas element or the node-editor element: it imports node-editor *types* and pure modules only,
  and talks to the editor through properties, events and the public API, as the data-table addons do. A boundary node test
  (`infinite-canvas-boundary.node.test.ts`, wave 2) enforces it, like `data-table-core-boundary.node.test.ts`. The one
  Angular addon that reaches into the canvas (groups, for `SpatialHash`) imports the DOM-free `infinite-canvas.spatial-hash.js`
  module, not the element entry.
- Locale: the canvas's two keys stay inline. The node editor's 35-key dictionary in ten languages is ~8 kB of text: it
  ships English inline and the other nine as opt-in `node-editor/locales/<id>` modules (the data-table rule, port doc 6.1),
  unless PR #82's rule by then requires all ten inline, in which case the size budget takes them.

### 2.8 Sizes

| Entry | Measured (gzip) | Budget |
|---|---|---|
| `infinite-canvas/define.js` | 11,781 B | 12,380 B |
| `infinite-canvas/index.js` | 12,015 B | 12,620 B |
| `infinite-canvas/node-editor/index.js` (wave 2, model only) | 7,346 B | 7,720 B |

Estimates for later waves (gzip, define bundles including the canvas): node editor ~30 kB (canvas 12 + model 5 + runtime 8
+ element 6), each addon 2-8 kB, stdlib ~4 kB, each node-editor locale module < 2 kB.

---

## 3. Wave plan

Each wave is one PR with its own spec, the common gate (`pnpm run check`, `node parity/run.mjs`), axe light/dark, SSR and
size budgets. Line counts are Lit source / tests.

| Wave | Scope | Est. | Depends |
|---|---|---|---|
| **1** Core canvas (PR #84) | `ge-infinite-canvas`, engine modules, locales, every Angular core spec, parity, demo | 2.3k / 2.9k | - |
| **2** Node-editor pure model (`docs/infinite-canvas-wave-2-spec.md`) | types, layout metrics, graph (`toCanvasEdges`), validate, history, materialize, serialize, runtime types; a small read-signal primitive (the runtime and `NodeContext` are Angular signals); `onDoubleTap` in `shared/touch.ts`; the boundary test | 1.0k / 1.7k | 1 |
| **3** Runtime | `NodeGraphRuntime` on the wave 2 primitive: dirtiness, incremental topological order, cycles, staleness, async and streams, remote batches, slicing, events, problems | 1.2k / 2.0k | 2 |
| **4** Structural editor | `ge-node-editor` on `ge-infinite-canvas`: node card and ports, selection, drag via `moveItems`, connect/detach, delete, undo/redo, readonly/locked, events (`nodes-change`, `connections-change`, `selection-change`, `connection-rejected`, `viewport-change`), public API; underlay re-slotted | 1.3k / 1.5k | 2 |
| **5** Editor keyboard and a11y | roving focus, port Tab/Enter connect, nudge, the typing guard, live announcements, the a11y outline, rejection bubble, body measurement, multitouch abandon, double-click / double-tap requests | 0.7k / 1.5k | 4 |
| **6** Running editor | `definitions`, materialised nodes, per-type views (a tag or a render function given a `nodeContext`), live / `run` / `step` / `cancel`, remote execution, run events, replay, recently-ran highlight with `--motion` | 0.6k / 1.6k | 3, 5 |
| **7** Pure addons | `stdlib` (39 types), `layout` (layered auto-layout), `text-output` | 0.95k / 0.9k | 6 |
| **8** Panels | `problems`, `minimap`, `history` (store, panel, utils) | 1.1k / 1.4k | 6 |
| **9** Interaction addons | `groups` (underlay frames and comments, membership), `context-menu` (as `ge-tree-context-menu`: `for` names a `ge-context-menu`) | 0.8k / 1.0k | 5 |
| **10** Palette and subgraph | `palette` on `ge-command-dialog`, `subgraph` (nested runtime, boundary types, navigator, breadcrumb) | 0.7k / 1.3k | 6, 9 |

Waves 7, 8 and 9 are independent once their dependencies land and can run as parallel branches.

---

## 4. Deviations from Angular in wave 1

1. **Keys typed into a control are the control's.** Angular handles every keydown that bubbles to the region, so Space, `0`,
   `+`, `-` and the arrows typed into an input or pressed on a button inside an item or overlay pan, zoom or reset the
   canvas and are `preventDefault`ed (Space cannot be typed or activate a button). The Lit region ignores a key already
   handled and a key whose origin (`composedPath()[0]`, so a `ge-input`'s inner `<input>` counts) is a native control or an
   ARIA widget.
2. **Overlay content is not the plane.** Angular counts anything outside `[data-slot=canvas-item]` as empty space, so a press
   on a projected toolbar button starts a pan, cancels its default and captures the pointer on the region. In Lit a press
   on default-slot content is the content's; the underlay still counts as the plane (as in Angular).
3. **Items:** `renderItem(item, index)` instead of an `ng-template`; the context fields are `item` and `index`.
4. **Host:** `display: block; height: 100%` instead of `display: contents` plus a `class` input forwarded to the region; size
   the element itself. `--canvas-grid-color` can be set on the host (in Angular it is declared on the region, so only a
   class on the region overrides it).
5. **`viewport-change`** is a DOM `CustomEvent`.
6. **No 2D context** (very old or headless browsers): the canvas works without edges; Angular throws in `ngAfterViewInit`.
7. **Reconnecting:** moving the element tears the engine down and starts it again; an Angular component is destroyed.
8. **Locale fallback** is the page `lang`, not `UI_LOCALE_ID`.

Kept on purpose although questionable (see section 5): setting `zoom` or `pan` replaces the viewport with `{pan, zoom}`;
`hitTest` follows array order, not paint order; `fromJSON` ignores `version`; the dark-theme focus ring has a white gap.

---

## 5. Candidate Angular bugs (not filed)

Core canvas (found while porting wave 1):

1. `infinite-canvas.component.ts` `onKeyDown`: no check of the key's origin; keys typed into fields or pressed on buttons
   inside items or overlays drive the canvas and are prevented (deviation 1).
2. `isEmptySpace`: default `<ng-content>` overlay content counts as empty space (deviation 2).
3. `zoom` input doc says "Later changes are applied as a zoom about the viewport centre", but the pan/zoom effect sets the
   viewport to `{pan(), zoom()}`: changing `zoom` also snaps the pan back to the `pan` input (and vice versa).
4. The focus ring is `ring-offset-2` with no offset colour: Tailwind's default white gap shows in the dark theme
   (`ring-offset-background` is the usual fix).
5. `CanvasItemLayer.hitTest` says "later items win, as in paint order", but the pool appends recycled hosts at the end of the
   wrapper, so DOM paint order is mount order: two overlapping items can show one and hit-test the other.
6. `fromJSON` ignores `snapshot.version`, which `CanvasSnapshot` says "guards future format changes".
7. `CanvasEdge.color` doc says it defaults to a `--border`-derived stroke; the renderer's default is `currentColor`.
8. `moveItems` does not invalidate the cull window: an unmounted item moved into view through `moveItems` is not mounted
   until the viewport leaves the hysteresis window or `items` is replaced (less certain: the editor only moves mounted cards).
9. `.canvas-root` declares `--canvas-grid-color` on the region itself, so it cannot be themed from an ancestor.
10. `new CanvasEdgeRenderer` throws without a 2D context, inside `ngAfterViewInit`, taking the whole component down.
11. Doc slips: the `hitTest` doc comment sits above `moveItems`; `CanvasPointerOptions.zoomSensitivity`'s doc has a broken
    sentence ("The default A 100px notch...").

Node editor and addons: Appendix A, section A.5 (15 likely and 8 less certain from planning; 24-33 found while porting wave 2).

---

## 6. Wave 1 test map

| Angular spec | Lit test | Notes |
|---|---|---|
| `transform.spec` (36) | `infinite-canvas.transform.node.test.ts` | verbatim |
| `pointer.spec` (40) | `infinite-canvas.pointer.node.test.ts` | verbatim |
| `spatial-hash.spec` (23) | `infinite-canvas.spatial-hash.node.test.ts` | verbatim |
| `edge-renderer.spec` (45) | `infinite-canvas.edge-renderer.browser.test.ts` | verbatim (real canvas, pixel read-backs) |
| `item-layer.spec` (43) | `infinite-canvas.item-layer.browser.test.ts` | TestBed host replaced by a mount element and a Lit renderer; "detached from change detection" asserted through an async directive's connection state; +1 for `clear()` |
| `component.spec` (31), `a11y.spec` (3), `underlay.spec` (3) | `infinite-canvas.browser.test.ts` | plus axe in dark, locale, renderer, overlay, keyboard-guard, reconnect and `moveItems` cases (60 in all) |
| `integration.spec` (22) | `infinite-canvas.integration.browser.test.ts` | same cases |
| `perf.spec` (5) | `infinite-canvas.perf.browser.test.ts` | same budgets (8 ms frames, 400 elements, 500 ms first paint); the item template is the Angular one as inline styles |
| (none) | `ssr.node.test.ts`, `shared/component-locales.node.test.ts`, `parity/cases/infinite-canvas.mjs` | parity: empty grid, no grid, items, panned, zoomed out and in, dense-grid hiding, focus ring; edges are script-drawn pixels and are covered by the read-backs instead |

---

# Appendix A. Node editor and addons inventory

Collected from `origin/master` while planning; section numbers below are A.1-A.6. Section A.6's wave split is folded into section 3 above (waves 2-10).


Source: `shadcn-angular` `origin/master`, `packages/components/ui/infinite-canvas/addons/`.
Read only through `git show` (exported to a scratch copy for grepping). Paths below are relative to
`addons/`. "code lines" = lines that are not blank and not comments (the Angular files carry a lot of comments).
Spec counts are `grep -cE '^\s*it\('`; `it.each` blocks are listed separately.

Size overview (all lines / code lines, source excluding specs and stories):

| folder | source files | src lines (all) | spec lines | `it(` cases |
|---|---|---|---|---|
| node-editor (core) | 20 | 7,452 | 8,370 | 401 (+6 `it.each`) |
| node-editor-context-menu | 4 | 380 | 451 | 19 |
| node-editor-groups | 7 | 973 | 717 | 58 |
| node-editor-history | 7 | 1,006 | 838 | 69 |
| node-editor-layout | 2 | 475 | 291 | 22 |
| node-editor-minimap | 5 | 593 | 498 | 41 |
| node-editor-palette | 5 | 408 | 343 | 27 |
| node-editor-problems | 4 | 263 | 163 | 12 |
| node-editor-stdlib | 8 | 956 | 472 | 53 (+1) |
| node-editor-subgraph | 8 | 598 | 978 | 56 (+1) |
| node-editor-text-output | 4 | 254 | 192 | 16 (+2) |

Locales: every localized folder ships the same 10 languages: `en he ar de fr es ja zh ru pt` (`he`/`ar` have `rtl: true`).

---

### A.1. Per folder

#### A.1.1 `node-editor/` (core)

**Files (bytes):**
`index.ts` 808 · `node-editor.component.ts` 97,517 · `node-editor.component.html` 4,720 · `node-editor.component.css` 2,206 ·
`node-editor-node.directive.ts` 2,520 · `node-editor.runtime.ts` 89,518 · `node-editor.runtime.types.ts` 11,889 ·
`node-editor.types.ts` 5,404 · `node-editor.graph.ts` 8,932 · `node-editor.history.ts` 10,227 · `node-editor.layout.ts` 8,708 ·
`node-editor.materialize.ts` 5,524 · `node-editor.serialize.ts` 8,209 · `node-editor.validate.ts` 8,124 ·
`node-editor.locales.ts` 22,855 · `sub/node-editor-node.component.ts` 12,641 · `sub/node-editor-node.component.html` 6,731 ·
`sub/node-editor-port.component.ts` 7,320 · `sub/node-editor-port.component.html` 2,002 · `node-editor.stories.ts` 16,879.
Code lines: component.ts 1,285; runtime.ts 1,187; locales 422; graph 165; history 167; serialize 167; validate 139;
runtime.types 129; node card ts+html 278; port ts+html 118; layout 101; materialize 68; types 56.

**What it does.** `ui-node-editor` wraps `ui-infinite-canvas` and turns its items/edges into a node graph: nodes with named
in/out ports, port-anchored bezier edges, drag-to-connect (and grab-an-input-to-detach), node drag (rAF-coalesced, moved
through `canvas.moveItems` and written to the `nodes` model once on release), selection (shift-additive, Ctrl+A), delete,
undo/redo through a command funnel (`GraphHistory`), keyboard model (roving focus between nodes with arrows,
Shift+arrow nudge, Tab through ports, Enter to start/finish a keyboard connection, Esc), an always-complete
screen-reader outline of the graph (virtualisation hides off-screen cards), and live announcements. With `definitions`
it becomes a *running* graph: typed nodes are materialised from `NodeTypeDefinition`s (ports/title/accent), render a
per-type `view` component, and are evaluated by a per-instance `NodeGraphRuntime` (live or on `run()`/`step()`),
with replay of a recorded frame. Pure helpers (layout, validate, graph, history, serialize, materialize) have no Angular.

**Public API — `NodeEditorComponent`** (`node-editor.component.ts:276-305`, selector `ui-node-editor`, exportAs
`uiNodeEditor`, host `class: contents`, host listeners pointerdown/move/up/cancel, focusin, dblclick,
`[attr.data-still-highlight]`; keydown is a **capture-phase** listener added in the constructor, `:529-531`).

- models: `nodes: readonly EditorNode[]` (:308), `connections: readonly NodeConnection[]` (:310), `selection: EditorSelection` (:312).
- inputs: `allowCycles=true` (:315), `gridSnap=0` (:317), `readonlyGraph=false` (:319), `a11yTreeLimit=500` (:325),
  `class=''` (:327), `ariaLabel?: string` (:329), `showGrid=true` (:348), `definitions: NodeTypeDefinition[]` (:357),
  `executeRemote: RemoteExecutor|null` (:365), `live=true` (:375), `replay: ReplayFrame|null` (:390).
- outputs: `connectionRejected: ConnectionRejectedEvent` (:393), `nodeExecute: RemoteRequest[]` (:401),
  `addNodeRequested: CanvasPoint` (world point, dblclick/double-tap on empty plane, :410), `viewportChange: CanvasViewport`
  (settle-only, re-emitted from canvas, :420), `nodeOpened: NodeId` (dblclick on an `openable` type, :436),
  `runStarted`, `nodeSettled`, `runFinished` (:439-443).
- content child: `@ContentChild(NodeEditorNodeDirective, {read: TemplateRef}) nodeTemplateRef` (:445) — the projected node body.
- content projection: `<ng-content select="[uiNodeEditorUnderlay]">` forwarded into the canvas `uiCanvasUnderlay` slot (html:29-31).
- public fields: `runtime: NodeGraphRuntime` (:481), `history: GraphHistory` (:502), `problems: Signal<GraphProblem[]>` (:505),
  `renderedNodes: Signal<EditorNode[]>` (materialised + derived heights, :790), `readyNodes: Signal<NodeId[]>` (:1349),
  `canUndo()/canRedo()` (plain arrow fns, :996-997).
- public methods: `addNode(typeId, at, id?) → NodeId|null` (:928), `moveNodes(deltas)` (:963), `placeNodes(positions)` (:975),
  `undo()` / `redo()` (:985/:991), `pushEdit(run, reverse)` (addon edits on the base undo stack, :1013),
  `visibleRect()` (:1045), `panTo(world)` (:1050), `toWorld(client)` (:1055), `run()` (announces start/finish, :1321),
  `cancel()` (:1340), `step()` (:1344), `hitTest(screen) → {kind:'node'|'connection', id}|null` (:1637),
  `renameNode(id, title)` (undoable custom command, :1650), `viewCentre()` (:1677), `cancelGesture()` (:1705),
  `deleteSelection()` (:2272), `focusNode(id)` (pans if off-screen, :2366).
- exported type: `ConnectionRejectedEvent` (:88).

**`NodeEditorNodeDirective`** (`node-editor-node.directive.ts:46-66`): selector `[uiNodeEditorNode]`, input `ofType`
(type-narrowing only), `ngTemplateContextGuard`; exported `NodeEditorNodeContext<T> { $implicit: T }`.

**Sub-components** (internal but exported from index):
- `ui-node-editor-node` (`sub/node-editor-node.component.ts`): inputs `node`, `metrics`, `selected`, `focused`,
  `connectedPorts`, `dropPort`, `dropValid`, `activePort`, `bodyTemplate: TemplateRef|null`, `view: Type|null`,
  `viewInjector: Injector|null`, `status`, `connectable`, `class`, `recentlyRan`, `openable`; output `bodyMeasured
  {node, height}`. Renders header (accent, title, openable glyph, status label), port band, and either the projected
  template (`NgTemplateOutlet`) or the type view (`NgComponentOutlet` + injector). A `ResizeObserver` on the body
  (`afterRenderEffect`) reports measured height, which feeds `sizedNodes` (declared `bodyHeight` is a floor).
  Two card variants in the html (button-like default card vs projected/view card, html:97 / :156).
- `ui-node-editor-port` (`sub/node-editor-port.component.ts`): inputs `port`, `node`, `metrics`, `connected`, `dropState`,
  `active`, `connectable`, `class`. A `<button tabindex=-1 dir=ltr>` with `data-node/data-port/data-direction/
  data-connected/data-drop/data-connectable`, physical left/right insets so the dot matches the world anchor in RTL.
  Injects `UI_LOCALE_ID` for its aria label / title hint.

**Exported pure functions / types / tokens (index.ts re-exports every core file):**
- `node-editor.types.ts`: `NodeId`, `PortDirection`, `NodePort`, `EditorNode extends CanvasItem` (title, subtitle,
  type, ports, bodyHeight, accent, locked), `NodeConnection`, `PortRef`, `ConnectRejection` (9 reasons),
  `ConnectResult`, `PendingConnection`, `EditorSelection`. Also re-exports `CanvasPoint/CanvasRect/CanvasViewport` (index.ts:6).
- `node-editor.layout.ts`: constants `NODE_HEADER_HEIGHT=40`, `NODE_SUBTITLE_HEIGHT=16`, `PORT_LIST_PADDING=8`,
  `NODE_MIN_HEIGHT=56`, `NODE_DEFAULT_WIDTH=180`, `POINTER_METRICS {rowHeight:24}`, `TOUCH_METRICS {44}`;
  `defaultMetrics()`, `portsOf`, `portsOnSide`, `portListTop`, `portRowsHeight`, `nodeHeight`, `portOffsetTop`,
  `portAnchor` (in = x 0, out = x width), `withDerivedHeights` (WeakMap-cached).
- `node-editor.graph.ts`: `EDGE_WIDTH`, `EDGE_SELECTED_WIDTH`, `PENDING_DASH`, `indexNodes`, `adjacency`, `touchedBy`,
  `EdgeStyle`, `toCanvasEdges` (→ `CanvasEdge` with `sourceAnchor/targetAnchor/curve:'bezier'/color/width`, cached per
  connection object), `samePort`, `connectionInto`, `connectionId` (`a:p->b:q`), `addConnection`, `removeConnections`,
  `removeNodes` (skips locked).
- `node-editor.validate.ts`: `GraphIndex`, `indexGraph`, `GraphView`, `canConnect(view, a, b)` — rules in order:
  unknown node/port, same node, same direction, disabled, type mismatch (strict equality, untyped matches all),
  duplicate, occupied (unless `multiple`), cycle (only when `allowCycles === false`). Normalises to out→in.
- `node-editor.history.ts`: `GraphSnapshot`, `GraphCommand` (`add-nodes` w/ connections+states, `remove-nodes`,
  `move-nodes`, `rewire`, `custom {run, reverse}`, `set-state {before, after, at}`), `COALESCE_MS=400`,
  `DEFAULT_HISTORY_LIMIT=100`, `invert`, `apply`, `class GraphHistory` (`canUndo`, `canRedo`, `entries`, `push`
  (coalesces same-node set-state within 400 ms), `undo`, `redo`, `clear`). Plain class, not reactive.
- `node-editor.materialize.ts`: `withMaterializedTypes(nodes, defIndex, stateOf?)` (fills ports/title/accent from the
  definition, `portsFor(state)` for state-dependent ports, WeakMap cache per definition index), `indexDefinitions`.
- `node-editor.serialize.ts`: `GRAPH_FORMAT_VERSION=1`, `SerializedNode/Connection/Graph`, `DeserializedGraph`,
  `serializeGraph(nodes, connections, states?)`, `GraphFormatError`, `deserializeGraph(unknown)` (validates shape,
  version, dangling connections), `findUnserializableState(states)`.
- `node-editor.runtime.types.ts`: `PortValues`, `PortMulti` (`single|collect|latest`), `PortMode` (`value|stream`),
  `NodePortDefinition` (mode, multi, required, default), `StalenessPolicy` (`cancel|drop|apply`), `ComputeContext`
  (state, signal, setState, emit), `ComputeResult` (value | Promise | AsyncIterable), `NodeTypeDefinition` (id, label,
  category, ports, portsFor, initialState, view: `Type<unknown>`, bodyHeight, reactive, remote, staleness, compute,
  accent, openable), `NodeStatus` (`idle|stale|ready|running|done|error|cycle`), `NodeSettledEvent`, `RunStartedEvent`,
  `RunStatus`, `RunFinishedEvent`, `ReplayNodeValues`, `ReplayFrame`, `GraphProblemKind`, `GraphProblem`,
  `RemoteRequest`, `RemoteResult`, `RemoteExecutor`, `NodeContext` (Signals: state, input(port), output(port), status,
  error; setState), **`NODE_CONTEXT: InjectionToken<NodeContext>`** (:327).
- `node-editor.runtime.ts`: `RuntimeMetrics`, `RuntimeMessages`, `class NodeGraphRuntime` (section 4).
- `node-editor.locales.ts`: `NodeEditorLocale`, `NODE_EDITOR_LOCALES`.

**Attachment.** It is the host. Addons reach it by (a) DI of `NodeEditorComponent` (context-menu directive on the same
element), (b) the consumer wiring addon inputs/outputs to the editor's public API (most addons), (c) `NODE_CONTEXT` for
node views (text-output), (d) `[uiNodeEditorUnderlay]` content projection (groups).

**Canvas API the core depends on** (all via `viewChild.required(InfiniteCanvasComponent)`, `:455`):
`moveItems` (3 uses: live drag `:1986`, abandon restore `:1745`, `afterRenderEffect` keep-under-pointer `:1911-1923`),
`screenToWorld` (5), `worldToScreen` (3, pending wire + rejection bubble), `visibleWorldRect` (2), `panTo` (2),
`hitTest` (1, mapped `edge`→`connection`), `viewport.zoom` (drag threshold, `:2402`). Inputs bound: `items`
(sizedNodes), `edges` (canvasEdges), `showGrid`, `ariaLabel`; output `viewportChange`; `uiInfiniteCanvasItem
[ofType]` item template; `uiCanvasUnderlay` slot. Types: `CanvasItem`, `CanvasEdge` (sourceAnchor/targetAnchor,
`curve:'bezier'`, color, width), `CanvasPoint/Rect/Viewport`. CSS reaches into the canvas item wrapper:
`[data-slot='canvas-item'] { overflow: visible }` (component.css). The Lit canvas
(`gil-elements/packages/elements/src/infinite-canvas/infinite-canvas.ts`) already has `moveItems` (:312), `hitTest`
(:323), `screenToWorld/worldToScreen/panTo/visibleWorldRect`, `viewport` getter (:247), `renderItem` property and
`slot name="underlay"` (:234).

**Locale:** `NodeEditorLocale` 35 keys (direction/state words, aria and hint templates, 11 announcements, 9 `reject*`
sentences, `typeMismatchDetail`, `problemCycle`, `problemRequiredInput`, `editorLabel`, `treeHeading`, `connectedTo`),
10 languages. The runtime gets its two problem sentences through `runtime.messages`, assigned by an effect (:493-499).

**Specs (`it(` count):** a11y 26 · api 23 · body 12 · component 54 · direction 2 · disposal 14 · graph 29 · history 21 ·
integration 17 (+1 `it.each`) · layout 24 · legibility 13 · locales 2 (+4 `it.each`) · materialize 16 · multitouch 6 ·
perf 6 · replay 7 · runtime.events 17 · runtime 47 · serialize 17 · slicing 11 · swap 0 (+1 `it.each`) · typing 7 ·
underlay 1 · validate 27 · workload 2. Total 401. `api`, `body`, `workload` specs import canvas internals
(`infinite-canvas.edge-renderer/item-layer/spatial-hash`); `workload.spec` imports `membership` from the groups addon.

**Angular-only constructs → Lit mapping needed:**
- `model()` ×3 → properties + `nodes-change` / `connections-change` / `selection-change` events (repo convention).
- `@ContentChild(... read: TemplateRef)` + `*uiNodeEditorNode` + `NgTemplateOutlet` → a `renderNodeBody: (node) =>
  TemplateResult` property (the directive and its `ngTemplateContextGuard` disappear).
- `definition.view: Type<unknown>` + `NgComponentOutlet` + per-node `Injector.create` with `NODE_CONTEXT` (:1182-1225)
  → `view` as a custom-element tag (or render fn) given a `.nodeContext` property; repo has no `@lit/context`.
- `ng-content select="[uiNodeEditorUnderlay]"` → editor `<slot name="underlay" slot="underlay">` re-slotted into the canvas.
- Angular `signal/computed/effect` everywhere, including **inside the runtime** (`runtime.ts:14`, per-node
  `WritableSignal`s for status/outputs/inputs/state/error, `ready` computed) and `NodeContext` (all members are
  `Signal`s). Lit has no signals and the package depends only on `lit`: needs a tiny observable/`ReadSignal` primitive
  or callback+version scheme, decided in wave 1.
- `afterRenderEffect` (keep dragged cards under pointer; body ResizeObserver) → `updated()`.
- `inject(DOCUMENT).elementFromPoint` (`:2470-2473`) — in shadow DOM this retargets to the host; must use the
  editor's `shadowRoot.elementFromPoint` (and the canvas's, if cards live deeper).
- `:host ::ng-deep [data-slot=...]` styles (data-ran animation, touch-action, still-highlight) → styles must reach the
  light-DOM cards in the canvas `items` slot (cards are rendered by the editor, so they live in the editor's shadow root).
- `DestroyRef.onDestroy` → `disconnectedCallback` (runtime.dispose, live-region release, timers, listeners).
- `UI_LOCALE_ID` + `resolveLocale` → `shared/locale-id` + `shared/addon-locale`; `interpolate` → `shared/interpolate`.
- `onDoubleTap` from `lib/touch` — **missing** in Lit `shared/touch.ts` (has `onLongPress`, `isSecondaryTouch`,
  `isTouchDevice`, `onPointerDrag`).
- `createResizeObserver` from `lib/observers` — no Lit shared equivalent (use `ResizeObserver` directly).

#### A.1.2 `node-editor-context-menu/`

**Files:** `index.ts` 156 · `.directive.ts` 7,934 · `.resolve.ts` 4,056 · `.types.ts` 1,768 · specs `resolve.spec` 7,350, `touch.spec` 9,678.

**Does:** turns right-click / long-press on the editor into a typed target and opens an existing `ui-context-menu` at
the pointer, passing the target as the menu's data. `resolveTarget` classifies the press as port (with its
connections) > node card > connection (via `editor.hitTest`) > canvas. Before opening it calls
`editor.cancelGesture()` so a long-press doesn't leave a node dragging. Touch hygiene: suppresses the synthetic
`contextmenu` that follows a long-press (700 ms), and one that follows a touch that travelled > 10 px or used two fingers.

**API:** directive selector `ui-node-editor[uiNodeEditorContextMenu]` (`directive.ts:63-66`); input
`uiNodeEditorContextMenu: ContextMenuComponent` (required, :69), `contextMenuDisabled=false` (:71); output
`contextTarget: NodeEditorContextTarget` (:74). Exports `resolveTarget(pointer, editor)`, `ContextPointer`,
`ContextMenuEditor` (structural subset: `toWorld`, `hitTest`, `renderedNodes`, `connections`, `resolve.ts:25-30`), and
the target union `CanvasContextTarget | NodeContextTarget | PortContextTarget | ConnectionContextTarget` (each carries
world `at` and `screen`).

**Attaches:** directive on the editor element, `inject(NodeEditorComponent)` (:76); calls
`ContextMenuComponent.show(x, y, target)` (:206). No locale. **Specs:** resolve 11, touch 8.

**Angular-only:** attribute directive on another component + DI of the host component; `input.required` of a component
instance. Lit: follow `ge-tree-context-menu` (wrapper element with `for` attr naming a `ge-context-menu`), which already
exists in gil-elements; Lit `ge-context-menu.show(x, y, data)` exists (`context-menu.ts:100`).

#### A.1.3 `node-editor-groups/`

**Files:** `index.ts` 182 · `.component.ts` 12,746 · `.component.html` 3,493 · `.component.css` 2,809 · `.locales.ts` 1,500 ·
`.types.ts` 1,536 · `.utils.ts` 12,035 · specs `component.spec` 15,957, `utils.spec` 12,820.

**Does:** draws group frames (titled, coloured, dashed rectangles) and free-text comments in world space behind the
nodes, meant to be projected into the editor's underlay. Frames are dragged by the title bar (moves) or a corner handle
(resizes). Membership (which nodes lie fully inside which group) is computed with a `SpatialHash` and cached per
`(groups, nodes)` array identity. Frames are culled to the viewport plus half a viewport margin. A moved group emits
`groupMoved` with the member deltas so the consumer can move the nodes and push one undo entry (`editor.pushEdit`).
A second finger abandons the drag and restores the frame.

**API:** `ui-node-editor-groups`, exportAs `uiNodeEditorGroups` (`component.ts:83-90`); models `groups: NodeGroup[]`,
`comments: NodeComment[]` (:93-95); inputs `nodes: EditorNode[]`, `readonlyGroups=false`, `viewport: CanvasRect|null`,
`class` (:97-111); outputs `groupMoved: GroupMoveEvent {group, delta, members}`, `groupActivated: NodeGroup` (click
without move) (:120-122); public `restoreGroup(group)` (for undo, :330). Utils: `GROUP_PADDING=28`, `GROUP_HEADER=32`,
`GROUP_HEADER_TOUCH=44`, `groupHeader()`, `MIN_GROUP_SIZE=80`, `contains`, `membership`, `fitAround(nodes)`,
`movedMembers`, `movedGroup`, `resizedGroup`, `byPaintOrder`, `titleBarOf`. Types `NodeGroup` (CanvasRect + id, title,
colour, pinned), `NodeComment`, `GroupMembership`.

**Attaches:** content projection only (`<ui-node-editor-groups uiNodeEditorUnderlay ...>`); no DI. The consumer feeds
`nodes` (should be `editor.renderedNodes()`), `viewport` (`editor.visibleRect()` on `viewportChange`). Zoom is derived
from the rendered frame width (`zoomFrom`, :356-360). **Locale:** 2 keys (`groupLabel`, `comment`), 10 languages.
**Specs:** component 27, utils 31 (axe in component spec).

**Angular-only:** `model()` ×2; global capture `pointerdown` listener on `globalThis` (:143) → connected/disconnected
callbacks. Imports the canvas core directly: `SpatialHash` from `'../..'` (`utils.ts:9`).

#### A.1.4 `node-editor-history/`

**Files:** `index.ts` 231 · `.component.ts` 6,130 · `.component.html` 8,591 · `.locales.ts` 8,229 · `.store.ts` 6,266 ·
`.types.ts` 2,623 · `.utils.ts` 4,583 · specs `component.spec` 11,364, `store.spec` 9,893, `utils.spec` 8,334.

**Does:** run history. `RunHistoryStore` (plain class with Angular signals) turns `runStarted` (+ a serialized graph
snapshot) and `runFinished` into `RunRecord`s (newest first, capped, optional `RunSink.append` for persistence). The
`ui-node-editor-history` panel lists runs, shows the selected run's per-node table (status, inputs, outputs, duration,
share of total, slowest), toggles replay (emits a `RunRecord` to turn into a `ReplayFrame` via `replayFrame()` and bind
to the editor's `replay`), exports JSON, and asks to clear.

**API:** component `ui-node-editor-history`, exportAs `uiNodeEditorHistory` (`component.ts:47-78`): inputs `runs`,
`class`, `heading=true`; models `selectedRun: number|null`, `replaying: boolean`; outputs `replayChange:
RunRecord|null`, `nodeSelected: NodeId`, `runExported: {run, json}`, `clearRequested`. Store
`new RunHistoryStore({limit=50, sink})` → `runs`/`latest` signals, `openCount`, `begin(started, graph)`,
`finish(finished) → RunRecord`, `clear()` (`store.ts:28-107`). Utils `replayFrame`, `formatDuration`,
`formatStartedAt(ms, localeId)`, `slowestNode`, `shareOfRun`, `exportRun`, `describeValue`. Types `RunNodeRecord`,
`RunRecord`, `RunSink`.

**Attaches:** none; consumer wires editor outputs → store and store/panel → editor `replay`. Imports only core types.
**Locale:** 19 keys, 10 languages (largest addon dictionary). **Specs:** component 25, store 19, utils 25.
**Angular-only:** `model()` ×2; store uses `signal/computed` (`store.ts:18`).

#### A.1.5 `node-editor-layout/`

**Files:** `index.ts` 38 · `node-editor-layout.ts` 17,391 · spec 12,199.
**Does:** deterministic layered (Sugiyama-style) auto-layout, pure function: break back edges, assign layers, median
ordering sweeps, place in `LR` or `TB`; optional clustering (`clusterOf`) lays clusters out as blocks with padding.
**API:** `layoutGraph(nodes, connections, options) → Map<NodeId, CanvasPoint>` (:248); `LayoutDirection`,
`LayoutOptions {direction, layerGap=80, nodeGap=32, origin, sweeps=4, clusterPadding=40, clusterOf}`.
**Attaches:** consumer calls `editor.placeNodes(layoutGraph(editor.renderedNodes(), editor.connections()))`.
No locale, no Angular. **Specs:** 22.

#### A.1.6 `node-editor-minimap/`

**Files:** `index.ts` 141 · `.component.ts` 12,039 · `.component.html` 2,369 · `.locales.ts` 2,782 · `.utils.ts` 4,519 ·
specs `component.spec` 13,157, `utils.spec` 5,949.
**Does:** `<canvas>` overview of node boxes (accent colour) and straight-line edges with the viewport rectangle;
click/drag to navigate, arrow keys pan by 25% (Shift: 100%); draws at most 2,000 nodes/edges by striding; DPR-aware;
collapsible to a toggle button. Paints in `afterRenderEffect`.
**API:** `ui-node-editor-minimap`, exportAs `uiNodeEditorMinimap` (`component.ts:55-91`): inputs `nodes`, `connections`,
`viewport: CanvasRect|null`, `width=200`, `height=140`, `class`, `ariaLabel`, `collapsible=true`; model `collapsed`;
output `navigate: CanvasPoint` (world). Utils `MinimapTransform`, `contentBounds`, `coverage`, `fitTransform`,
`toMinimap`, `toWorld`, `rectToMinimap`, `MIN_VIEWPORT_SIZE=12`, `grabbableRect`.
**Attaches:** consumer: `nodes=editor.renderedNodes()`, `viewport=editor.visibleRect()` on `viewportChange`,
`(navigate)=editor.panTo($event)`. **Locale:** 4 keys (`expand`, `collapse`, `overview`, `summary(nodes, connections)`
— a function), 10 languages. **Specs:** component 23, utils 18.
**Angular-only:** `model`, `viewChild`, `afterRenderEffect`, static WeakMap node index.

#### A.1.7 `node-editor-palette/`

**Files:** `index.ts` 141 · `.component.ts` 4,816 · `.component.html` 1,986 · `.locales.ts` 2,628 · `.utils.ts` 3,937 ·
specs `component.spec` 6,935, `utils.spec` 5,058.
**Does:** a command-dialog picker of node types, grouped by `category`, optionally filtered to types that accept /
produce a port type (for "drop a wire into empty space"), with a port signature line (`a, b → out`). Registers a
`Mod+K` shortcut through `ui-command-dialog`'s shortcut registry. Emits the pick with the world point it was opened at.
**API:** `ui-node-editor-palette`, exportAs `uiNodeEditorPalette` (`component.ts:57-98`): inputs `class`, `definitions`,
`acceptsType?`, `producesType?`, `shortcut='Mod+K'`; model `open`; output `picked: NodeTypePicked {typeId, at}`;
methods `openAt(world)` (:127), `openAnywhere()` (:133). Utils `PaletteQuery`, `PaletteGroup`, `filterTypes`,
`groupByCategory`, `describePorts`.
**Attaches:** consumer: `(addNodeRequested)=palette.openAt($event)`, `(picked)=editor.addNode(typeId, at ??
editor.viewCentre())`. **Locale:** 5 keys, 10 languages. **Specs:** component 10, utils 17.
**Angular-only:** imports `ui/command` components (`CommandDialogComponent`, `Command*`); `shortcutActionId`/
`shortcutCategory` attributes on the dialog. Lit `command/sub/command-dialog.ts` exists.

#### A.1.8 `node-editor-problems/`

**Files:** `index.ts` 98 · `.component.ts` 3,552 · `.component.html` 2,163 · `.locales.ts` 2,996 · spec 6,256.
**Does:** list of `GraphProblem`s (errors first), each a button that emits the problem so the consumer can
`editor.focusNode(problem.nodeId)`; count summary; empty state.
**API:** `ui-node-editor-problems`, exportAs `uiNodeEditorProblems` (`component.ts:26-42`): inputs `problems`, `class`,
`heading=true`; output `problemSelected: GraphProblem`.
**Attaches:** consumer binds `editor.problems()`. **Locale:** 6 keys, 10 languages. **Specs:** 12 (axe).
**Angular-only:** none beyond inputs/outputs/computed.

#### A.1.9 `node-editor-stdlib/`

**Files:** `index.ts` 2,347 · `coerce.ts` 3,854 · `convert.ts` 4,096 · `list.ts` 4,234 · `logic.ts` 4,451 ·
`number.ts` 3,462 · `object.ts` 3,992 · `text.ts` 6,145 · spec 17,169.
**Does:** 39 ready-made `NodeTypeDefinition`s (pure compute, typed ports `text|number|boolean|list|object`, `multi:
'collect'` + `multiple: true` on variadic inputs) and lenient coercers. English labels/categories (not localised).
**API:** `STDLIB_NODE_TYPES` (all), per-file arrays `STD_TEXT_NODES` (9), `STD_NUMBER_NODES` (6), `STD_LOGIC_NODES`
(7), `STD_OBJECT_NODES` (5), `STD_LIST_NODES` (6), `STD_CONVERT_NODES` (6); each `STD_*` constant; coercers `asText`,
`asNumber`, `asBoolean`, `asList`, `asRecord`, type `Recordish`. Type ids: text — upper, lower, trim, text-length, join,
replace, split, slice, template; number — add, subtract, multiply, divide (÷0 → 0), round, clamp; logic — equals,
greater, less, not, all, any, select; object — empty-object, set-field, get-field, merge, keys; list — list,
list-length, list-join, list-item, pluck, sort; convert — to-text, to-number, to-boolean, parse-json, now, format-time
(all prefixed `std-`).
**Attaches:** consumer passes into `definitions`. Type-only import of core. No locale. **Specs:** 53 (+1 `it.each`).
**Angular-only:** none — copy almost verbatim.

#### A.1.10 `node-editor-subgraph/`

**Files:** `index.ts` 245 · `node-editor-subgraph.ts` 11,298 · `.types.ts` 1,837 · `.navigator.ts` 2,884 ·
`-breadcrumb.component.ts` 2,201 · `-breadcrumb.component.html` 1,452 · `.locales.ts` 2,132 · specs `subgraph.spec`
19,080, `dynamic-ports.spec` 7,031, `navigator.spec` 5,728, `breadcrumb.component.spec` 4,112.
**Does:** nested graphs. `subgraphNodeType(options)` builds a node type whose state is an inner graph; its ports come
from the inner `subgraph-input`/`subgraph-output` boundary nodes (`portsFor`), it is `openable`, and its `compute`
spins up a **fresh `NodeGraphRuntime`** per evaluation, seeds inner states + boundary inputs, `await runtime.run()`,
reads the output boundaries' inputs, disposes. `SubgraphNavigator` is a breadcrumb stack (enter/leave/leaveTo/update)
for "descend into a node" UIs; `ui-node-editor-subgraph-breadcrumb` renders it.
**API:** `SUBGRAPH_INPUT_TYPE`, `SUBGRAPH_OUTPUT_TYPE`, `SUBGRAPH_INPUT`, `SUBGRAPH_OUTPUT`, `SUBGRAPH_BOUNDARY_TYPES`,
`boundaryPorts(graph)`, `EMPTY_SUBGRAPH_GRAPH`, `asSubgraphGraph(state)`, `subgraphNodeType(options)` (:158),
`emptySubgraphNodeType(options)` (:258), `captureStates(runtime, graph)` (:270); types `SubgraphGraph`,
`SubgraphTypeOptions`, `SubgraphFrame`; `class SubgraphNavigator(root, rootLabel='Main')` with `path`, `current`,
`depth`, `canLeave` signals (`navigator.ts:18-76`); breadcrumb `ui-node-editor-subgraph-breadcrumb`, exportAs
`uiNodeEditorSubgraphBreadcrumb`: input `path: SubgraphFrame[]`, `class`; output `navigate: number`.
**Attaches:** definitions + `(nodeOpened)` + editor `runtime.state(id)`/`setState`. Imports the core runtime class
(value import). **Locale:** 4 keys (`breadcrumbLabel`, `goTo`, `open`, `back`), 10 languages. **Specs:** subgraph 26
(+1), dynamic-ports 4, navigator 15, breadcrumb 11.
**Angular-only:** navigator uses `signal/computed`.

#### A.1.11 `node-editor-text-output/`

**Files:** `index.ts` 721 · `.component.ts` 5,799 · `.component.html` 595 · `.types.ts` 2,729 · spec 8,047.
**Does:** a typed node (`TEXT_OUTPUT_NODE`, id `text-output`, `bodyHeight: 56`) whose view shows its `text` input with
optional `color` and `style` (`TextOutputStyle`: color, background, size 8-48, weight, align, italic, underline, mono);
colours pass `safeColor` (regex allow-list), text is interpolated never HTML.
**API:** component `ui-node-editor-text-output` (no exportAs; input `class`), `TEXT_OUTPUT_NODE`; types
`TextOutputAlign`, `TextOutputWeight`, `TextOutputStyle`, `TEXT_OUTPUT_ALIGNS`, `TEXT_OUTPUT_WEIGHTS`,
`TEXT_OUTPUT_MIN_SIZE`, `TEXT_OUTPUT_MAX_SIZE`, `safeColor`.
**Attaches:** `inject(NODE_CONTEXT)` (`component.ts:65`), rendered by the editor through `NgComponentOutlet`.
No locale (shows `—` when empty). **Specs:** 16 (+2).
**Angular-only:** `NODE_CONTEXT` DI and `[style.x]` bindings (Angular sanitisation is part of the safety story; in Lit use
`styleMap` with the same `safeColor` gate).

---

### A.2. Dependencies between addons

- **No addon imports another addon** in source. Only a test crosses: `node-editor/node-editor.workload.spec.ts:33-34`
  imports `membership` / `NodeGroup` from `../node-editor-groups`.
- Every addon imports through the core barrel `../node-editor` (44 import sites); the context-menu spec also imports
  `../node-editor/node-editor.types`.
- Value imports of the core (not just types):
  - context-menu → `NodeEditorComponent` (DI target, `directive.ts:4,76`);
  - subgraph → `NodeGraphRuntime` (`node-editor-subgraph.ts:33-38`);
  - text-output → `NODE_CONTEXT` token (`component.ts:26`).
- Type-only core imports: layout, stdlib, problems, minimap, palette, history, groups (plus core value-free types),
  context-menu `.resolve.ts`/`.types.ts`.
- **Canvas core imported directly by an addon:** only `node-editor-groups/node-editor-groups.utils.ts:9`
  (`import { SpatialHash } from '../..'`). The core node-editor imports the canvas through `'../..'`
  (component, graph, history, layout, types); specs import `infinite-canvas.edge-renderer/item-layer/spatial-hash`.
- Implicit (consumer-wired) dependencies on core members: groups → `renderedNodes`, `visibleRect`, `pushEdit`,
  `moveNodes`; minimap → `renderedNodes`, `connections`, `visibleRect`, `panTo`, `viewportChange`; palette →
  `addNodeRequested`, `addNode`, `viewCentre`; problems → `problems`, `focusNode`; history → `runStarted/runFinished`,
  `replay`, `serializeGraph`; subgraph → `nodeOpened`, `runtime.state/setState`; layout → `placeNodes`, `renderedNodes`.

### A.3. Dependencies outside `infinite-canvas` (Angular path → Lit counterpart in gil-elements)

| Angular import | used by | Lit counterpart |
|---|---|---|
| `lib/i18n` (`UI_LOCALE_ID`, `resolveLocale`, `interpolate`, `LocaleMeta`) | core, port, groups, history, minimap, palette, problems, subgraph | `shared/locale-id.ts`, `shared/addon-locale.ts`, `shared/locale-lookup.ts`, `shared/interpolate.ts` |
| `lib/utils` (`cn`) | core, node card, port, groups, history, minimap, problems, subgraph, text-output | repo's class helper / plain class lists |
| `lib/touch` (`isSecondaryTouch`, `onDoubleTap`, `onLongPress`, `isTouchDevice`) | core, layout (metrics), groups, minimap, context-menu | `shared/touch.ts` has all except **`onDoubleTap`** (Angular `lib/touch.ts:236`) |
| `lib/media` (`motionScale`) | core | `shared/motion.ts:13` |
| `lib/sortable-aria-live` (`acquireAriaLive`) | core | `shared/sortable-aria-live.ts:65` |
| `lib/observers` (`createResizeObserver`) | node card | none; use `ResizeObserver` |
| `ui/context-menu` (`ContextMenuComponent.show`) | context-menu | `context-menu/context-menu.ts:100` |
| `ui/command` (`CommandDialogComponent`, `Command*`) | palette | `command/` + `command/sub/command-dialog.ts` |
| `@angular/common` (`NgComponentOutlet`, `NgTemplateOutlet`, `DOCUMENT`) | core, node card | render fns / tag names |
| `@angular/core` signals | core, runtime, history store, subgraph navigator | none in the package (deps: `lit` only) |

### A.4. Runtime (`node-editor.runtime.ts`, 2,287 lines, 1,187 code)

**Design** (header `:1-13`): plain class, no DI, **no global/singleton state** so a subgraph's `compute` can own a
nested instance. Only Angular dependency is `signal/computed` for read-out (`:14`).

**Evaluation model.**
- Graph mirror: `setGraph(nodes, connections)` diffs (`sameShape` short-circuits when the connection array is the same
  object and every node is the same object or same type/title/ports, `:577-638`); adds/removes/retypes nodes and keeps
  adjacency + a by-target connection index. `setDefinitions` marks everything dirty (`:541-547`).
- Topological order is maintained incrementally (Pearce–Kelly style `repairOrder` with bounded forward/backward
  searches, `:915-977`); a forward search that reaches the source detects a cycle; cycle members get status `cycle`
  and a problem (`excludeCycles`, `markCycle`).
- Dirtiness: `markDirty` walks downstream; each node has a dirty version (`versionOf`); `readySet` = dirty nodes whose
  upstream is clean. `ready` is a computed over a version signal (`:534-537`).
- Inputs: `resolveInputs` (`:1243-1268`) — unconnected → `port.default`; `multi:'collect'` → array in connection
  order; `multi:'latest'` → newest emission by a global sequence; else first connection. Memo: a node whose resolved
  inputs and state are unchanged settles `done` without computing (`:1631-1637`).
- Execution: `run({automatic?})` loops `drainOnce` until nothing is runnable or cancelled (`:1362-1400`);
  `automatic` (the editor's live re-runs) skips `reactive:false` types (`runnableNow`, `:1515-1519`). `step()` runs
  the single ready node earliest in topological order (`:1316-1343`). Concurrent drains join the one in flight
  (`draining`, `:1409-1435`). `MAX_DRAIN_ITERATIONS=100_000` guard throws.
- Per batch: local nodes start in order, remote ones go in **one** `executeRemote(batch, signal)` call per tick
  (`execute`, `:1521-1557`; `remoteCalls` metric).
- Async: `compute` may return a value, a Promise (raced against the run's AbortSignal via `raceAbort`, which
  *resolves* `ABANDONED` instead of rejecting, `:196-215`, `:1689-1690`) or an AsyncIterable (stream: the node settles
  immediately, each later emission `applyOutputs` + `propagateFrom` + `void this.run()`, `:1659-1671`, `:1769-1794`).
  `ctx.emit(port, value)` writes partial outputs mid-run; `ctx.setState` re-dirties.
- Staleness (`beginRun`/`applyOutputs`, `:1700-1766`): a newer run of the same node aborts the previous one (`cancel`,
  default), or the old result is dropped (`drop`) or still applied (`apply`). `settle` with a version that no longer
  matches marks `stale` and reconsiders instead of `done` (`:1917-1937`).
- Remote: `RemoteExecutor` returns `Promise<RemoteResult[]>` or `AsyncIterable<RemoteResult>`; `{done:false}` keeps a
  node running for more partial results (`:1888-1915`). No executor → nodes error + `remote-without-executor` problem.
- Scheduling/slicing: `yieldTo` (set by the editor to rAF raced with a 16 ms timeout, `component.ts:555`,
  `:1929-1939`) is awaited whenever `sliceMs` (8 ms) has elapsed inside `startLocal` (`:1586-1590`); a throwing
  `yieldTo` is disabled; disposal aborts a pending yield.
- Cancellation: `cancel()` aborts active local runs and remote batches, marks them `stale`, ends the session with
  `status: 'cancelled'` (`:2173-2201`). `dispose()` aborts everything, tears down iterators, clears all maps and
  callbacks (`:2203-2270`).
- Events (callbacks, not signals): `onRunStarted` (session open, with the ready set), `onNodeSettled` (per settle,
  with inputs/outputs copies and duration), `onRunFinished` (session close, first 5,000 events kept +
  `settledCount`/`durationTotalMs`/`slowest`, status `done|error|cancelled`) (`:413-415`, `:1444-1483`, `:1940-1972`).
  Sessions nest via `runDepth`, so a stream emission or a live edit during a run joins the open session.
- Problems: recomputed lazily (`invalidateProblems`) into `problems` signal: `unknown-type`, `remote-without-executor`,
  `cycle`, `required-input-unconnected` (`:1973-2030`).

**Public API:** fields `executeRemote`, `yieldTo`, `sliceMs`, `messages: RuntimeMessages`, `onRunStarted`,
`onNodeSettled`, `onRunFinished`; getters `metrics: RuntimeMetrics` (computed list capped at 5,000, computedTotal,
remoteCalls, reorders, openIterators, retained, readyScans, dirtyScans); `resetMetrics()`; signals `problems`,
`ready`; methods `setDefinitions`, `definition(nodeId)`, `setGraph`, `setState`, `step`, `run`, `cancel`, `dispose`,
`status(id)`, `outputs(id)`, `inputs(id)`, `state(id, type?)` (seeds `initialState()`), `peekState(id)`, `error(id)`
— the last six return per-node `Signal`s (`:2032-2104`).

**Tests:** runtime 47, runtime.events 17, disposal 14, slicing 11, perf 6 (counts-based, not wall clock), replay 7,
workload 2 — ~2,300 spec lines.

**stdlib:** 39 types — text 9, number 6, logic 7, object 5, list 6, convert 6 (see 1.9). All synchronous pure
`compute`; `std-now` has no inputs (memoised after its first run); `std-parse-json` swallows parse errors and outputs `undefined` (`convert.ts:67-73`).

---

### A.5. Candidate Angular bugs / doc-behaviour mismatches (not filed)

Reasonably confident:
1. `node-editor.serialize.ts:133` — `deserializeGraph` sets `title: node.title ?? String(node.id)`. Typed nodes created by
   `addNode` have no authored title (`component.ts:933-940`), `serializeGraph` omits it, so after a round trip
   `withMaterializedTypes` keeps the id as the title (`materialize.ts:128` only replaces `undefined`/`''`): an "Add" node
   comes back titled `std-add-1`.
2. `node-editor.serialize.ts:53` — `DEFAULT_WIDTH = 190` while `layout.ts:28` `NODE_DEFAULT_WIDTH = 180` (used by `addNode`):
   a node loaded without width is 10 px wider than one inserted.
3. `node-editor.serialize.ts:217-218` — `findUnserializableState` never removes from `seen`, so a state that shares one
   object in two places (a DAG, which JSON writes fine) is reported "circular".
4. `node-editor.component.ts:963-972` — `moveNodes` (and `placeNodes`, `:975`, used by auto-layout) moves `locked` nodes;
   `types.ts:88` says locked = "neither movable nor deletable" and the drag/nudge paths honour it (`:1868`, `:2172`).
5. `node-editor.component.ts:2235-2240` — `connectionMade` announces port **ids** (`result.source.port`), and the a11y
   outline's link text uses `connection.targetPort` / `sourcePort` ids (`:878`, `:883`); `types.ts:25` says the label is
   "used verbatim in every announcement".
6. `node-editor.component.ts:899-903` — `a11ySummary` is hard-coded English; `sub/node-editor-node.component.ts:185-186`
   hard-codes `'contains a graph, opens on double-click'` and `'locked'` in the card's aria-label; the card status
   label shows the raw `NodeStatus` string (`:133-136`, html:67-71). All other strings go through locales.
7. `node-editor.runtime.ts:1987`, `:1997` — `unknown-type` and `remote-without-executor` problem messages are English
   literals, not routed through `RuntimeMessages` like `cycle`/`requiredInput`. `:1987` also interpolates
   `node.title`, which is `undefined` for an unregistered typed node with no authored title → `“undefined” has type …`.
8. `node-editor.runtime.types.ts:252` — `GraphProblemKind` includes `'compute-error'` but the runtime never produces it
   (only `unknown-type`, `remote-without-executor`, `cycle`, `required-input-unconnected`).
9. `node-editor.runtime.types.ts:26,30` — `PortMode` (`'value' | 'stream'`, documented "stream ports see every emission")
   is declared on `NodePortDefinition` but never read anywhere in the runtime.
10. `node-editor.runtime.ts:2175` + `:1569` — `cancel()` sets `cancelled = true` and only `run()` resets it (`:1379`), so a
    `step()` after `cancel()` enters a session, emits `runStarted`/`runFinished`, and executes nothing local (the loop
    breaks immediately); a remote node would be sent and its result discarded (`:1855`, `:1862`), leaving it `running`.
11. `node-editor.runtime.ts:1786` — each stream emission calls `void this.run()` (non-automatic), so downstream
    `reactive:false` nodes run, and it runs while the editor has `live=false` or a `replay` frame bound, contrary to the
    `live` / `replay` docs (`component.ts:367-390`).
12. `node-editor-groups.component.html:44,65` — `(pointercancel)` is bound to `onPointerUp`, so a cancelled press emits
    `groupActivated` (if unmoved) or commits a `groupMoved`, instead of restoring like `abandonDrag()` (`component.ts:156-162`).
13. `node-editor-subgraph.ts:207`, `:225`, `:233` — inner states and boundary inputs are keyed by `String(node.id)`
    (`Object.entries` keys / `boundaryPorts` ids), but the runtime's maps are keyed by the raw `NodeId`; with numeric
    node ids in an inner graph `setState('1')` misses node `1` (`runtime.ts:901`), so seeded states/inputs are dropped.
14. `node-editor.stories.ts:378` — the "collect" story port has `multi: 'collect'` without `multiple: true`, so the editor
    refuses a second connection (`validate.ts:152` only reads `multiple`) and the story cannot demonstrate collecting;
    with nothing connected, `inputs['items']` is `undefined` and `.reduce` throws. The `multi`/`multiple` split is an API
    footgun (stdlib always sets both).
15. Doc comments attached to the wrong member: `component.ts:1311-1312` (orphan "Evaluate the whole graph."),
    `:1332` ("Evaluate exactly one ready node" sits on `cancel()`, `step()` at `:1344` has none), `:422-428` (run
    lifecycle doc above `nodeOpened`), `:94-101` (two stacked docs on `RejectionKey`), `:1692-1697` (abandon doc above
    `cancelGesture`).

Less certain (verify before acting):
16. `component.ts:1682-1690` — `onPointerCancel` drops a moved drag without putting the cards back (contrast
    `abandonGesture`, `:1709-1746`); the engine may keep showing nodes at the dragged position until the next `items` change.
17. `component.ts:1322-1329` — `run()` announces "Evaluation finished, {count} nodes" with the *initial ready frontier*
    size, not the number of nodes evaluated.
18. `component.ts:996-997` — `canUndo`/`canRedo` read a non-reactive `GraphHistory`; an OnPush toolbar bound to them will
    not refresh on its own.
19. `component.ts:2046` — Ctrl+A matches `event.key === 'a'` only (Caps Lock / Shift give `'A'`), while undo/redo use
    `toLowerCase()` (`:2058`, `:2065`).
20. `sub/node-editor-port.component.ts:78` and `component.ts:1115` — connectable keys use `${node.id}:${port.id}`, the
    ambiguity `portKey` (`:123-134`) deliberately avoids with a unit separator (node `a:b` port `c` vs node `a` port `b:c`).
21. `node-editor-history.component.html:124` — `track trackNode(node)` keys run rows by node id; a node that settles
    twice in one session (stream emissions/live edits join the open session) yields duplicate track keys.
22. `node-editor-palette.locales.ts:13` — `accepts` key is never used; `node-editor-subgraph.locales.ts` keys `open`,
    `back` are not used by the library (maybe for consumers); `palette.component.html:9` `shortcutCategory="Node editor"`
    and `navigator.ts:21` `rootLabel = 'Main'` are English literals; `history.utils.ts:37-44` duration units are English.
23. `node-editor-subgraph.ts:182-240` — the outer `ctx.signal` is only checked after `await runtime.run()`; an abort does
    not cancel the inner runtime, so a superseded subgraph evaluation runs to completion.

Found while porting wave 2 (bugs 1-3 above are fixed in the Lit model, `docs/infinite-canvas-wave-2-spec.md` section 4):
24. `lib/touch.ts:182-189`, `:246-252` — `onDoubleTap` checks the finger count only when a finger lifts. The last finger of a
    still two-finger tap leaves with `touches.length === 0` and no travel, so it is recorded as a tap, and a single tap within
    300 ms and 40 px of it fires the callback (on the node editor's empty plane, a double tap asks for the palette). The file
    header's own rule says a second finger spoils the gesture. Fixed in Lit (wave 2 deviation 4).
25. `node-editor.serialize.ts:101-155` — `deserializeGraph` "validates rather than trusting", but only the envelope: a node
    that is not an object, or a connection without `from`/`to` arrays, throws a `TypeError` ("cannot read properties of
    undefined") instead of a `GraphFormatError` naming the part, and non-numeric `x`/`y` and duplicate node ids pass
    through to the editor. Fixed in Lit (wave 2 deviation 8).
26. Doc comments stacked above the wrong member, like 15: `layout.ts:162` (above the `DerivedHeight` doc, not
    `withDerivedHeights`), `graph.ts:77-83` (above `CachedCanvasEdge`, not `toCanvasEdges`), `materialize.ts:17-25`
    (above `MATERIALISED`, not `withMaterializedTypes`), `runtime.types.ts:195` (above `RunStatus`, not
    `RunFinishedEvent`). Moved onto their members in Lit.
27. `node-editor.validate.ts:65-75` — `indexGraph` keys `occupied` and `pairs` with template strings, so node ids `1` and `'1'`
    (both valid `NodeId`s) share a key, while the index-free scan compares with `===`. With an index `canConnect` can answer
    `occupied` / `duplicate` where the scan answers `ok`: the very drift between call paths the module exists to prevent.
    Fixed in Lit (wave 2 deviation 9).
28. `lib/touch.ts:274-276` — `onDoubleTap` does not listen for `touchcancel`, so a tap before a cancelled gesture (scroll or
    edge-swipe takeover) pairs with the tap after it. Fixed in Lit (wave 2 deviation 5).
29. `node-editor.serialize.ts:61-90` — `serializeGraph` never writes `ports` (its doc says "not written when the node has a
    `type`"), nor `subtitle`, `accent`, `bodyHeight`, `locked`: a structural graph comes back with no ports, so `portAnchor`
    finds none and every wire disappears, and `canConnect` answers `unknown-port`. Fixed in Lit (wave 2 deviation 7).
30. `node-editor.materialize.ts:83`, `:132` — a node whose type has `portsFor` is never cached and, from the authored list (no
    `ports`), is rebuilt on every call, so the "must return the same array for the same state" rule does not stop the churn: the
    rendered list is a new array on every pass while one subgraph node exists. Fixed in Lit (wave 2 deviation 10).
31. `node-editor.history.ts:183-191` — `apply('rewire')` skips an `added` connection whose id already exists, but `invert` still
    lists it under `removed`, so undoing such a rewire deletes a connection the rewire never added. Kept as Angular (the editor
    derives connection ids from endpoints, so it needs a custom-id graph to happen).
32. `node-editor.graph.ts:205-207` — `connectionId` is `${node}:${port}->${node}:${port}` with no kind or escaping: node `1` and
    node `'1'`, or ids containing `:` / `->` (node `a:b` port `c` vs node `a` port `b:c`), give two connections one id, and
    `removeConnections` (by id) then removes both. Kept as Angular in wave 2 (changing it changes saved ids).
33. `node-editor.materialize.ts:126-127` — `portsFor(stateOf?.(...))` is called with `undefined` for a node whose state is not
    set yet, though `NodeTypeDefinition.portsFor` says "`ports` stays the fallback, used for a node whose state is not set yet";
    a `portsFor` that reads into its state throws on the render path. Fixed in Lit (wave 2 deviation 11).

---

### A.6. Suggested Lit waves (dependency order, one PR each)

Estimates are Lit lines (source / tests). Lit sources come out smaller than Angular (no separate template files, fewer
comments); tests are ported 1:1 in intent, node-env where pure, browser-env where DOM.

**Wave 0 — decision note (no PR or part of wave 1):** reactive primitive for runtime read-out and `NodeContext`
(`ReadSignal<T> { get(); subscribe(fn) }` + `version` counter, ~80 lines), view contract (`definition.view` = tag name
or `(ctx) => TemplateResult`), body template contract (`renderNodeBody`), underlay re-slotting, `onDoubleTap` port to
`shared/touch.ts`.

**Wave 1 — pure model** (~1,000 / ~1,700). `types`, `layout` (metrics), `graph` (`toCanvasEdges` against the Lit
`CanvasEdge`), `validate`, `history`, `materialize`, `serialize`, `runtime.types` (minus `InjectionToken`), tiny signal
primitive, `onDoubleTap`. Ports graph/validate/history/layout/materialize/serialize specs (~150 cases). Fix bugs 1-3 here
or record them as parity notes.

**Wave 2 — runtime** (~1,200 / ~2,000). `NodeGraphRuntime` on the wave-1 primitive; runtime, runtime.events, disposal,
slicing, perf specs (~95 cases). Decide on bugs 7-11 (stream run vs `live`, step-after-cancel).

**Wave 3a — `ge-node-editor` structural editor** (~1,300 / ~1,500). Element on `ge-infinite-canvas` (`renderItem`,
`edges`, underlay slot), node card + port rendering, locales (35 keys × 10), selection, drag (rAF, `moveItems`, single
`move-nodes` on release), connect/detach/pending wire, delete, undo/redo, readonly/locked, `connection-rejected`,
`viewport-change`, public API (`addNode` … `hitTest`, `pushEdit`, `cancelGesture`, `focusNode`). Specs: component
(54), underlay, direction, swap subset.

**Wave 3b — keyboard, a11y and legibility** (~700 / ~1,500). Capture-phase keys, roving focus, port Tab/Enter
connect, nudge, typing-target guard, live announcements, a11y outline + summary, rejection bubble + connectable
dimming, body measurement (ResizeObserver floor), multitouch abandon, double-click/double-tap → `add-node-requested`/
`node-opened`. Specs: a11y 26, legibility 13, body 12, typing 7, multitouch 6, locales.

**Wave 4 — running editor** (~600 / ~1,600). `definitions` → materialised nodes and per-type views with
`nodeContext`, live vs `run()/step()/cancel()`, `execute-remote` + `node-execute`, run events, recently-ran
highlight + `--motion`, replay frames, problems getter. Specs: integration 17, api 23, replay 7, workload 2, remaining swap.

**Wave 5 — pure addons** (~950 / ~900). `stdlib` (39 types + coercers, 53 cases), `layout` (Sugiyama, 22 cases),
`text-output` (view element using `nodeContext`, `safeColor`, 16 cases).

**Wave 6 — panels** (~1,100 / ~1,400). `problems` (12), `minimap` (canvas painter, utils, 41), `history` (store on the
wave-1 primitive, panel, utils, 19-key locale, 69). All consumer-wired, no host injection.

**Wave 7a — interaction addons** (~800 / ~1,000). `groups` (underlay frames/comments, SpatialHash from the Lit canvas,
membership, `group-moved` + `pushEdit` recipe, 58 cases) and `context-menu` as `ge-node-editor-context-menu` following
`ge-tree-context-menu` (`for` attr → `ge-context-menu.show(x, y, target)`, long-press/touch-travel hygiene, 19 cases).

**Wave 7b — palette and subgraph** (~700 / ~1,300). `palette` on `ge-command-dialog` (grouping, accepts/produces
filters, `Mod+K`, `open-at`, 27 cases) and `subgraph` (`subgraphNodeType` with a nested runtime, boundary types,
navigator, breadcrumb element, 56 cases). Last because it exercises the runtime, `node-opened`, and dynamic ports
(`portsFor`) end to end.

Rough totals: ~8,350 Lit source + ~12,900 test lines over 9 PRs. Wave 2 and wave 4 are the riskiest (async scheduling,
the signal replacement, view mounting under the canvas's recycling pool).
