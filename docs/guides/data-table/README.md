# Using `ge-data-table` from a framework

`ge-data-table` is a custom element, so every framework can render it; there is no wrapper package. This page is what holds for all of them; each framework's page shows its syntax and its own pitfalls:

[Vanilla JS](vanilla.md) · [React](react.md) · [Vue](vue.md) · [Angular](angular.md) · [Svelte](svelte.md) · [Solid](solid.md)

## Imports

| Import | What it does |
| --- | --- |
| `@gilav21/elements-base/tokens.css` | The CSS variables every element reads (load once per page). |
| `@gilav21/elements/data-table/define` | Defines `ge-data-table` (and its header and pager sub-elements). |
| `@gilav21/elements/data-table/addons/<id>/define` | Registers one add-on: `context-menu`, `export`, `pivot`. |
| `@gilav21/elements/data-table/range-chart/define` | Defines `ge-data-table-range-chart`, the dialog that charts a range selection. |
| `@gilav21/elements/data-table/full` | All of the above in one import, plus the re-exported API of each entry. |
| `@gilav21/elements/data-table/locales/<code>` | Registers a language (`he ar de fr es ja zh ru pt`) for the table, the export add-on and the range chart. |
| `@gilav21/elements/data-table` | Classes, types and functions only (`GeDataTable`, `columnHelper`, `registerDataTableLocale`, ...): registers no tag. |

Import a `define` module (or `full`) **before** the framework first renders the tag. React, Vue and Svelte decide per key whether to set a property or an attribute by looking at the element; an element that is not defined yet has no `data` property, so an array would be written as the attribute `data="[object Object]"`.

## Properties, attributes and events

- **Objects and functions are properties.** `data`, `columns`, `getRowId`, `isRowDisabled`, `aiProvider`, `addonOptions`, `renderDetail` and the other function or object options have no attribute. Every framework below has a way to set a property; use it for these.
- **Scalars are attributes too**, in kebab case: `page-size-options="20 50 100"`, `enable-row-selection`, `show-toolbar="false"` (default-on flags take `"false"`), `locale="he"`, `addons="context-menu export"`. The page size is state, not an attribute: set `paginationState = { pageIndex: 0, pageSize: 20 }` (and list 20 in `page-size-options`).
- **Events are kebab-case `CustomEvent`s that bubble and cross shadow roots:** `sort-change`, `page-change`, `filter-change`, `query` (one server request per change), `row-selection-change` and one `*-change` per two-way state, `cell-edit`, `row-reorder`, `range-chart-open`, `nl-filter`, and from the add-ons `row-menu-open`, `row-context-menu`, `export-complete`, `export-error`. The payload is `event.detail`; `DataTableEventMap` types it.
- **Two-way state.** A state the table changes (selection, sort, page, column widths, ...) is a property you can set and a `*-change` event you listen to; writing the property fires no event, so a framework's "controlled" pattern does not loop.

## Add-ons

```js
import '@gilav21/elements/data-table/full'; // or the single define modules
table.addons = 'context-menu export pivot';  // or the attribute
table.addonOptions = { 'context-menu': { rowActions: ({ row }) => [{ label: 'Open', click: () => open(row) }], columnMenu: true } };
await table.addon('export')?.exportToCsv('people');
```

Registering an add-on does not switch it on: the table lists what it uses. `table.addon(id)` returns the API an add-on exposes (`ExportApi`, `PivotApi`) while it runs; fetch it again after the table moves in the DOM (the add-ons restart). The range chart is its own element: `<ge-data-table-range-chart for="table-id">` opens itself when the table's range readout asks for a chart.

## Languages

```js
import '@gilav21/elements/data-table/locales/he';
```

then `locale="he"` on the table (or `lang="he"` on the page). The module registers the table's, the export add-on's and the range chart's strings; `he` and `ar` are right to left. Import it before the first render: the table redraws when a language is registered later, the range chart and the export add-on take it at their next render or export. Your own language: `registerDataTableLocale(code, dictionary)` and `registerAddonLocale(EXPORT_LOCALES, code, dictionary)` (and `RANGE_CHART_LOCALES`), from `@gilav21/elements/data-table` and the add-on entries.

## Light DOM

The table renders its grid **inside itself** (no shadow root), so one ARIA tree holds the rows and your cell content, and page styles reach the cells. Two consequences:

- **Do not render children into the element** from a framework template, except elements with `slot="toolbar-start" | "toolbar-end" | "empty" | "loading" | "footer"`. The table moves those into place once and keeps them as the same nodes; keep them unconditional (toggle their content, not their presence), or the framework and the table will both own the node.
- The table adopts its stylesheet once per document; it works inside a shadow root too (it adopts it there).

## Framework components in cells

A cell, a header, a filter panel or an editor shows a component from your framework by exposing it **as a custom element** and passing its tag:

```js
columns = [{ accessorKey: 'status', header: 'Status', component: 'app-status-badge', componentInputs: (row) => ({ status: row.status }), componentOutputs: (row) => ({ 'status-click': () => select(row) }) }];
```

The element is created per cell and reused while the tag stays the same. `componentInputs(row)` is assigned as **properties** (never attributes), on every render; `componentOutputs(row)` are added as event listeners. `cellRenderer` (a lit template or a DOM node) and `cell` (text) are the other two ways, without any framework.

The pitfalls, the same everywhere:

1. **Inputs are properties.** The custom element must accept them as properties: the framework's custom-element wrapper does this, but some map only attributes (check which; the pages say).
2. **Outputs are DOM events.** Dispatch `CustomEvent`s on the element itself (`bubbles: true, composed: true` if a listener higher up should hear them). A framework "output"/"emit" that is not a DOM event is not seen.
3. **Context is captured when the element is defined,** not where the cell is: a component cannot inject a provider, a store or a router from the component tree around the table. Pass what it needs as an input, or give the custom-element definition access to an app-wide instance.
4. **No server rendering inside cells.** On the server the table renders its host element only; the grid, and the custom elements in its cells, are drawn in the browser.
5. **Rows are recycled** in virtual scroll (`virtual-recycle-components`): the same element gets another row's inputs. Derive everything from the inputs, keep no per-row state inside.

## Server rendering

The `define` modules can be imported on the server (no DOM is touched at import), and a server render outputs the bare `<ge-data-table>` host; the grid is drawn when the element upgrades in the browser. In an SSR framework, import the define modules on the client only (each page shows how).

## Types

`GeDataTable<T>` is the element's class; `ColumnDef<T>`, `DataTableEventMap<T>`, `ExportApi`, `PivotApi`, `ContextMenuOptions` and the rest come from the entries' `index` modules (or `data-table/full`). The packages do not augment `HTMLElementTagNameMap` or a framework's JSX namespace; each page shows the two-line declaration that does.
