# Data table, wave 8: locales, the full bundle, framework guides

What wave 7 and earlier waves left to "wave 8", and exactly what this wave does about each. Sources: `docs/data-table-wave-7-spec.md` (B.2 locale, F packaging, step 0 follow-ups), `docs/data-table-wave-3-spec.md` (6, locale keys), `docs/data-table-port.md` (8.5, framework components), and Angular's `packages/components/ui/data-table/` on `origin/master` (`data-table.locales.ts`, `addons/export/export.locales.ts`).

## 0. The deferrals, as written

| Where | What it defers | This wave |
|---|---|---|
| wave 3 spec 6 | "other languages follow in wave 8" (the core dictionary is `en` only) | in scope (1) |
| wave 7 B.2 | export locale: `EXPORT_LOCALES = { en }`, other languages added by `registerAddonLocale(EXPORT_LOCALES, 'he', {...})` from the wave 8 locale modules; Angular's `he` string moves there | in scope (1) |
| wave 7 F | locale modules `data-table/locales/<code>`, `sideEffects`-listed; a node test comparing each language's addon keys with `en` | in scope (1) |
| wave 7 F | `data-table/full` imports the four `define.js` files | in scope (2) |
| wave 7 step 0 follow-ups | "Every row action button of a slot has the same accessible name; a `{row}`-aware locale key is wave 8" | in scope (1) |
| port doc 8.5 | one guide per big framework (Angular Elements, Vue `defineCustomElement`, React, Svelte, Solid) with each one's pitfalls | in scope (3) |

Nothing else in the specs names wave 8. The other wave 7 follow-ups stay follow-ups.

## 1. Locale modules

**What Angular ships.** The core dictionary in ten languages: `en he ar de fr es ja zh ru pt` (`data-table.locales.ts`). The export addon: `en` and `he`, one key (`exporting`). The context-menu addon: hard-coded English (`'Row actions'`, `'Column menu'`, wave 7 J.B3). Pivot: no strings. The range chart: English only (raw `bar|pie|stacked`, title `Chart`). So "every language Angular ships translations for" is the nine non-English core languages.

**What has strings here.** The core dictionary (`DataTableLocale`, about 110 keys including the nested `advancedFilter`; it holds the context-menu labels, the kebab labels and the AI / natural-language keys, decision 7.3 of wave 7), the export addon (`ExportLocale`, 4 keys) and the range chart (`RangeChartLocale`, 18 keys). Pivot has no UI and no strings. The context-menu addon has no dictionary of its own: it reads the table's.

**Modules.** `src/data-table/locales/<code>.ts` for `he ar de fr es ja zh ru pt`, published as `@gilav21/elements/data-table/locales/<code>`. Each imports nothing but the three tables and two register functions, and as a side effect:

- `registerDataTableLocale(code, core)`: a whole dictionary, every key `en` has (the required and the optional ones, `advancedFilter` with all its labels). `rtl: true` for `he` and `ar`.
- `registerAddonLocale(EXPORT_LOCALES, code, exportStrings)` and `registerAddonLocale(RANGE_CHART_LOCALES, code, rangeChartStrings)`.

The dictionaries are also exported by name (`dataTableHe`, `exportHe`, `rangeChartHe`, ...) so a consumer can extend one. Strings come from Angular where Angular has the key (the key names differ in places: `selectRowAriaLabel` is `selectRow`, `actionsColumn` is `actions`, `filterColumnAriaLabel` is `filterColumn`, `columnMenuAriaLabel` is `columnMenu`, `resizeColumnAriaLabel` is split into `resizeColumn` and `resizeColumnDescription`); the keys Angular does not have (the live-region messages of waves 4 to 6, the AI keys, the export and range-chart strings) are translated in this wave.

**`registerAddonLocale(table, code, dictionary)`** in `shared/addon-locale-register.ts` (its own module: `shared/addon-locale.ts` is imported by every addon of the table and of the rich text editor, which must not pay for the fill code), exported from `data-table`: stores the dictionary under the normalised id (lowercase, `_` as `-`, as `registerDataTableLocale`), fills what it leaves out from the table's `en`, refuses `__proto__` with a warning. It does not notify: the export addon resolves its locale per export, and the range chart per render, so a module imported after the first paint shows at the next one. Documented.

**`package.json`.** Nine export pairs `./data-table/locales/<code>`, `sideEffects` gains `**/data-table/locales/*` (`.js` and `.ts`: a source build must not drop a bare import), nine `vite.config.ts` entries, nine size budget lines (measured + 5%).

**Tests (node).** `data-table/locales/locales.node.test.ts`: importing every module registers the language in the three tables; for each language and each table the key set (deep, for `advancedFilter`) equals `en`'s; no value is empty; every `{placeholder}` of an `en` string is in the translation and the translation has no other; `rtl` for `he` and `ar` only; resolving `he` through `resolveDataTableLocale` and `resolveAddonLocale` gives the Hebrew strings; Angular's own strings are kept (spot checks per language, e.g. `he.exporting === 'מייצא…'`). The package test checks that every `data-table/locales/*` vite entry is matched by `sideEffects`, in `dist` and in `src`.

**`{row}` in the row action name.** New core key `rowActionsFor: 'Row actions for {row}'`. A row action button without its own `ariaLabel` is named `rowActionsFor` with `{row}` = what the row's first drawn data column shows as text: its `cell` formatter, else a string or finite number value (trimmed). A column drawn by a renderer or a component, a value that is an object, a date or a boolean, an empty text or a throwing formatter (reported once) give `rowActions` instead. A dictionary from before wave 8 (its own `rowActions`, English filled in for `rowActionsFor`) keeps its own `rowActions`. A slot's own `ariaLabel` is interpolated with `{row}` too (trimmed), as a header slot's is with `{column}`; the context-menu addon's `locale` option takes `rowActionsFor`. Browser test: two rows' buttons have different accessible names; the fallback; a slot label with `{row}`.

## 2. `data-table/full`

`src/data-table/full.ts`, published as `@gilav21/elements/data-table/full`: imports `./define.js`, `./addons/context-menu/define.js`, `./addons/export/define.js`, `./addons/pivot/define.js` and `./range-chart/define.js`, and re-exports the public API of those entries (`GeDataTable`, `contextMenuAddon`, `exportAddon`, `pivotAddon`, `GeDataTableRangeChart`, their types). The addons are registered, not enabled: a table still lists them (`addons="context-menu export pivot"`), as with single imports. `sideEffects` gains `**/data-table/full.js` and `.ts`. Size budget: measured + 5%. A browser test: one import gives the four tags and a table with all three addons running (the export API reachable, the ⋮ buttons drawn).

## 3. Framework guides

`docs/guides/data-table/` with `README.md` (what is common: tags, properties versus attributes, events, slots, light DOM, server rendering, cells from framework components) and one page each for vanilla JS, React, Vue, Angular, Svelte and Solid: install and import, passing `data` / `columns` / function options as properties, listening to the kebab-case events, enabling add-ons and reaching an add-on API (`table.addon('export')`), locales, a framework component as a cell through `component` (the port doc 8.5 pitfalls: property inputs, bubbling composed events, context captured at definition time, no server rendering inside cells), and typing. The README links the guides from a short "Data table" section, like the rich text editor's.

## 4. Out of scope

Every other wave 7 follow-up (they stay listed there); new languages beyond Angular's; translations of other elements; the RTE-style `addons="full"` id (the table's add-ons are three ids and a separate element, so `full` only imports).
