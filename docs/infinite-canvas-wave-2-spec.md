# Infinite canvas, wave 2: the node editor's pure model

Wave 2 of `docs/infinite-canvas-port.md` (section 3): the node editor's model with no DOM and no element, the small read-signal
primitive the runtime and `NodeContext` need in place of Angular signals, `onDoubleTap` in `shared/touch.ts`, and the boundary
test that keeps add-ons away from the canvas and editor elements.

Angular reference: shadcn-angular `origin/master` `8363067e` (unchanged since wave 1), `packages/components/ui/infinite-canvas/addons/node-editor/`
and `packages/components/lib/touch.ts`, read through `git show` only.

## 1. What shipped

| Lit file (`packages/elements/src/`) | Angular file | Notes |
|---|---|---|
| `infinite-canvas/node-editor/node-editor.types.ts` | `node-editor.types.ts` | verbatim |
| `.../node-editor.layout.ts` | `node-editor.layout.ts` | `isTouchDevice` from `shared/touch.ts`; `noUncheckedIndexedAccess` |
| `.../node-editor.graph.ts` | `node-editor.graph.ts` | `toCanvasEdges` produces the Lit `CanvasEdge` (same shape) |
| `.../node-editor.validate.ts` | `node-editor.validate.ts` | the key separator written as `'\u001f'` instead of a raw control character |
| `.../node-editor.history.ts` | `node-editor.history.ts` | verbatim (`GraphHistory` stays a plain, non-reactive class) |
| `.../node-editor.materialize.ts` | `node-editor.materialize.ts` | `noUncheckedIndexedAccess` |
| `.../node-editor.serialize.ts` | `node-editor.serialize.ts` | three fixes (section 4); local `document` renamed `graph` (it shadowed the global) |
| `.../node-editor.runtime.types.ts` | `node-editor.runtime.types.ts` | `Signal` → `ReadSignal`; `view` is a `NodeView`; no `NODE_CONTEXT` token (section 2) |
| `.../node-editor/index.ts` | `index.ts` (model part) | entry `@gilav21/elements/infinite-canvas/node-editor` |
| `shared/read-signal.ts` | (Angular `signal` / `computed`) | section 2 |
| `shared/touch.ts` `onDoubleTap` | `lib/touch.ts` `onDoubleTap` | one fix (section 4) |
| `infinite-canvas/infinite-canvas-boundary.node.test.ts` | (none) | section 3 |

Doc comments that Angular attaches to the wrong member (the stacked docs above `withDerivedHeights`, `toCanvasEdges`,
`withMaterializedTypes` and `RunFinishedEvent`) are moved onto their members.

**Packaging.** New entry `./infinite-canvas/node-editor` (no `define`: there is no element yet). It is not re-exported from the
package root until the element lands (wave 4), so the root bundle does not grow. The element, the runtime and the locales join this
entry in waves 3-6.

## 2. Decisions

### 2.1 The read-signal primitive (`shared/read-signal.ts`)

Angular's runtime keeps a `WritableSignal` per node for status, outputs, inputs, state and error, a `computed` `ready` list over a
version signal, and hands views a `NodeContext` whose members are `Signal`s; the run-history store and the subgraph navigator use
`signal` / `computed` too. The package depends on `lit` only, so it ships its own primitive, sized to those uses:

- `signal(initial, equal?)`: `get()`, `set()`, `update()`, `subscribe(listener) → unsubscribe`, `asReadonly()`. A write equal to the
  current value (`Object.is` by default) changes nothing and notifies no one, as in Angular.
- `computed(derive, sources, equal?)`: the sources are **named**, not discovered by tracking reads, so there is no global "active
  consumer" (a nested runtime inside a subgraph's `compute` cannot leak into its parent's tracking). Lazy and memoised: a read
  recomputes only when a source's version moved; it subscribes to its sources only while it has listeners of its own, so an
  unwatched computed holds no subscription and is collected with its owner.
- Listeners run synchronously in subscription order after the change; a throwing listener does not stop the others, and the first
  error is rethrown to the writer.
- No effects and no automatic re-render: a Lit element subscribes in `connectedCallback`, calls `requestUpdate()`, and releases in
  `disconnectedCallback`. A reactive controller for that can come with the first element that needs it (wave 6).

Angular's `signal()` read call (`sig()`) becomes `sig.get()`. Re-exported from the node-editor entry with its types.

### 2.2 Views and `NODE_CONTEXT`

Angular renders a type's `view` (a component `Type`) through `NgComponentOutlet` with an injector carrying `NODE_CONTEXT`. Lit has
neither, so `NodeTypeDefinition.view` is a `NodeView`: a custom-element **tag name** (the editor creates it and sets its
`nodeContext` property) or a **render function** `(context) => renderable`, like the canvas's `renderItem`. The token is gone; the
`NodeContext` interface stays, with `ReadSignal` members. Wave 6 implements the mounting.

### 2.3 Plan corrections

None needed against Angular: the plan's inventory (port doc A.1.1) matches the sources read. The plan's section 3 counts "1.0k / 1.7k"
lines; the model and the signal primitive came to ~2.1k source lines with Angular's long comments kept, and the tests to ~2.1k.

## 3. The boundary test

`infinite-canvas-boundary.node.test.ts` enforces port doc section 2.7:

- an addon (`infinite-canvas/addons/<id>/`) imports neither element (canvas class, `define`, `index`; editor element, `index`,
  `define`, `sub/`), no other addon, and the canvas and editor for real only through DOM-free modules: the model files
  (`node-editor/node-editor.<part>.js`) and the canvas's `transform`, `spatial-hash`, `types`; anything else only `import type`;
  outside the folder only `shared/*`, another element's `define` or class file, `lit` and the base package;
- each model file is plain TypeScript (no DOM access outside comments and strings, no value import of a package) and imports only
  other model files, the DOM-free canvas modules and `shared/*`, so "a pure module" cannot become a path to an element;
- the canvas imports nothing of the node editor or an addon; the node editor nothing of an addon.

No addon exists yet; the rules are tested on synthetic sources, and every addon that lands is checked by name.

The file name is the contract: `node-editor/node-editor.<part>.ts` is a model file and must stay DOM-free, so the element's own
files (wave 4 on) are named otherwise: `node-editor.ts`, `node-editor-<part>.ts`, or under `sub/`.

## 4. Deviations from Angular (each with a test that fails on the Angular code)

1. **`deserializeGraph` leaves a typed node's missing title unset** (Angular: `title ?? String(id)`), so materialisation still gives
   it the type's label; an untyped node still falls back to its id. Port doc A.5 bug 1. Carried to wave 4: a typed node whose type
   is not registered now reaches the editor without a title (Angular showed the id), so the card, its accessible name and the
   runtime's `unknown-type` problem must show `title ?? String(id)`.
2. **`deserializeGraph`'s default width is `NODE_DEFAULT_WIDTH` (180)**, the width `addNode` uses (Angular: 190). Bug 2.
3. **`findUnserializableState` reports only real cycles**: `seen` is the path from the root, so a value shared in two places (which
   JSON writes twice) is not "circular". Bug 3.
4. **`onDoubleTap` ignores a multi-touch gesture as a whole.** Angular checks the finger count only on the lift, so the last finger of
   a still two-finger tap counted as a tap and a single tap right after it (within 300 ms and 40 px) fired the callback. Here a
   second finger spoils the gesture until the next one-finger `touchstart`. New candidate bug 24 (port doc A.5).
5. **`onDoubleTap` listens for `touchcancel`**: a gesture the browser or system takes over clears the pending first tap. Angular
   does not listen, so a tap before a cancelled gesture paired with the tap after it. Candidate bug 28.
6. **`deserializeGraph` reads `"type": null` as untyped** (`type` becomes `undefined`, the title falls back to the id). Angular
   keeps the `null`; with deviation 1 such a node would otherwise lose its id title.
7. **`serializeGraph` keeps a structural graph whole**: an untyped node's `ports` and `accent` are written and read back, and
   `subtitle`, `bodyHeight` and `locked` for every node. Angular writes none of them, so a structural graph came back with no
   ports and every wire dropped (`portAnchor` finds no port). Candidate bug 29. Callers serialise the authored nodes (the
   editor's `nodes`), not the materialised ones, or a typed node's label is saved as an authored title.
8. **`deserializeGraph` checks every entry**: each node is an object with a string or finite numeric `id` (unique), finite `x` and
   `y`, and correctly typed optional fields and ports; each connection has a string `id` and `[node, port]` ends. Any
   failure is a `GraphFormatError` naming the entry. Angular checked only the envelope (bug 25).
9. **`indexGraph` keys ids with their kind**, so node `1` and node `'1'` do not share an `occupied` / `pairs` entry and the indexed
   `canConnect` answers as the scan does. Bug 27.
10. **`withMaterializedTypes` remembers a state-dependent node per (node, ports array)**: with the authored list, an unchanged state
    gives back the same node and the same array. Angular rebuilt it every pass, so one `portsFor` type made the rendered list new
    on every change and the canvas re-mounted it. Candidate bug 30.
11. **A `portsFor` type's node with no state yet takes the type's `ports`**, as `NodeTypeDefinition.portsFor` documents. Angular
    calls `portsFor(undefined)`, which throws on the render path for a `portsFor` that reads into its state. Candidate bug 33.

Duplicate connection ids are accepted on load on purpose: `connectionId` can give two connections one id (bug 32), and a graph
the editor saved must always reopen.

## 5. Test map

| Angular spec (`it` count) | Lit test | Notes |
|---|---|---|
| `graph.spec` (29) | `node-editor/node-editor.graph.node.test.ts` | verbatim |
| `validate.spec` (27) | `node-editor/node-editor.validate.node.test.ts` | verbatim, + 1 (deviation 9) |
| `history.spec` (21) | `node-editor/node-editor.history.node.test.ts` | verbatim |
| `layout.spec` (24) | `node-editor/node-editor.layout.node.test.ts` | verbatim |
| `materialize.spec` (16) | `node-editor/node-editor.materialize.node.test.ts` | verbatim, + 2 (deviations 10 and 11) |
| `serialize.spec` (17) | `node-editor/node-editor.serialize.node.test.ts` | verbatim, + 18 for deviations 1-3 and 6-8 |
| `lib/touch.spec` `onDoubleTap` (9) | `shared/touch.browser.test.ts` | same cases, + 3 (deviations 4 and 5, a drag that returns) |
| (none) | `shared/read-signal.node.test.ts` | 22 cases (diamonds, release and re-entrant writes during a notification) |
| (none) | `infinite-canvas/infinite-canvas-boundary.node.test.ts` | rules on synthetic sources, each model file, canvas and editor sources |

## 6. Size

| Entry | Measured (gzip) | Budget |
|---|---|---|
| `infinite-canvas/node-editor/index.js` | 7,346 B | 7,720 B |

The entry is the model (5.7 kB, of which ~0.8 kB is the per-entry validation of deviation 8) plus the shared `touch` chunk (1.6 kB) that `defaultMetrics()` pulls in through `isTouchDevice`.
No other entry changed size.

## 7. Known follow-ups (review capped after three rounds)

Left after the third `code-review high` round; none is a crash, data loss or accessibility break in normal use.

- `connectionId` joins endpoints without a kind or an escape: node `1` / `'1'`, or ids containing `:` / `->`, can give two
  connections one id, and `removeConnections` then removes both (port doc A.5 bug 32). Changing the id format changes saved ids, so
  it is a decision for the element wave.
- `withDerivedHeights` builds a new node per call for a node whose stored height is stale (every node fresh from
  `deserializeGraph`), so the identity caches downstream miss until the editor writes heights back (performance; wave 4 owns it).
- Typed nodes' own `accent` is not serialised (ports and accent are written only for untyped nodes).
- `deserializeGraph` accepts a non-integer, negative or `NaN` `version` as v1, and checks a port's `id` / `direction` / `label`
  but not `type` / `multiple` / `disabled`; it hands back the document's own `ports` arrays rather than copies.
- `findUnserializableState` flags an object property explicitly set to `undefined` (JSON drops it, a read still gives `undefined`).
- The boundary test's comment and string stripping is regex-based: a string holding `/*` or `//` can hide code from the DOM check.
- `onDoubleTap` uses `lastTap = 0` as "none pending", so with a clock at the epoch (fake timers) a first tap near (0, 0) fires.
- `apply('rewire')` / `invert` can undo a connection the rewire never added (port doc A.5 bug 31, kept as Angular).
