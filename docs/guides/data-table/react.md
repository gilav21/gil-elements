# `ge-data-table` in React

What every framework shares is in the [overview](README.md). This page assumes **React 19**, which sets custom-element properties and listens to custom events; React 18 and older do neither (see the end).

```tsx
import '@gilav21/elements-base/tokens.css';
import '@gilav21/elements/data-table/full'; // before the first render: React looks at the element to choose property or attribute
import { useRef } from 'react';
import type { ColumnDef, ExportApi, GeDataTable, SortState } from '@gilav21/elements/data-table/full';

const columns: ColumnDef<Person>[] = [
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'age', header: 'Age' },
];
const addonOptions = { 'context-menu': { rowActions: ({ row }: { row: Person }) => [{ label: 'Open', click: () => open(row) }] } };

export function People({ people }: { people: Person[] }) {
  const table = useRef<GeDataTable<Person>>(null);
  return (
    <>
      <button onClick={() => table.current?.addon<ExportApi>('export')?.exportToCsv('people')}>Export CSV</button>
      <ge-data-table
        ref={table}
        data={people}
        columns={columns}
        addonOptions={addonOptions}
        addons="context-menu export"
        page-size-options="20 50 100"
        enable-row-selection=""
        onsort-change={(event: CustomEvent<SortState>) => console.log(event.detail)}
      />
    </>
  );
}
```

- **Properties:** React 19 assigns a prop as a property when the element has a property of that name, so `data`, `columns`, `addonOptions` and function options are passed as values. Use the camelCase property name (`addonOptions`, `getRowId`), not the attribute name. This only works if the element is defined when React sets the prop: import the `define` (or `full`) module at the top of the entry file, not lazily inside a component.
- **Stable references:** a new `columns` array or `addonOptions` object on every render makes the table recompute its columns or restart its add-ons. Define them outside the component or with `useMemo`.
- **Events:** `on` + the exact event name, dashes and case kept: `onsort-change`, `onrow-selection-change`, `onexport-complete`. `onSortChange` does not work.
- **Boolean attributes:** `enable-row-selection=""` (or `enableRowSelection={true}` as a property); a default-on flag is turned off with `show-toolbar="false"` or `showToolbar={false}`.
- **Children:** only the slotted ones (`<span slot="toolbar-end">…</span>`), rendered unconditionally: the table moves them into place and React must not remove or reorder them later. Never render rows or cells as children.
- **Server rendering (Next.js, Remix):** the element renders client-side. Put the component in a `'use client'` module and import the define module there, or load it with `useEffect(() => { import('@gilav21/elements/data-table/full'); }, [])` and render the table only after it resolved (otherwise the first render sets `data` as an attribute).

## A React component in a cell

React has no custom-element output of its own; wrap the component in a small element that owns a React root:

```tsx
import { createRoot, type Root } from 'react-dom/client';

class StatusBadgeElement extends HTMLElement {
  #root: Root | null = null;
  #status = '';
  set status(value: string) { this.#status = value; this.#render(); }
  connectedCallback() { this.#root ??= createRoot(this); this.#render(); }
  disconnectedCallback() { queueMicrotask(() => { if (!this.isConnected) { this.#root?.unmount(); this.#root = null; } }); }
  #render() {
    this.#root?.render(<StatusBadge status={this.#status} onPick={() => this.dispatchEvent(new CustomEvent('status-pick', { bubbles: true, composed: true }))} />);
  }
}
customElements.define('app-status-badge', StatusBadgeElement);

// column: { accessorKey: 'status', component: 'app-status-badge', componentInputs: (row) => ({ status: row.status }), componentOutputs: (row) => ({ 'status-pick': () => pick(row) }) }
```

- Inputs arrive as property sets, one per render of the table; render again from them.
- The wrapper's React root is a separate tree: React context (a theme, a store, a router) from the app does not reach it. Pass what it needs as an input, or render a provider around the component inside `#render`.
- The microtask in `disconnectedCallback` lets the table move an element without destroying its root.

## TypeScript

React 19 checks custom-element props against `JSX.IntrinsicElements`; declare the tag once:

```ts
import type { GeDataTable } from '@gilav21/elements/data-table';
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'ge-data-table': React.DetailedHTMLProps<React.HTMLAttributes<GeDataTable>, GeDataTable> & Partial<Pick<GeDataTable, 'data' | 'columns' | 'addonOptions' | 'getRowId'>> & Record<`on${string}`, unknown> & Record<string, unknown>;
    }
  }
}
```

## React 18 and older

Neither properties nor custom events are supported by the renderer: set the properties and add the listeners in an effect through a ref.

```tsx
useEffect(() => {
  const el = table.current!;
  el.data = people;
  el.columns = columns;
  const onSort = (event: Event) => console.log((event as CustomEvent).detail);
  el.addEventListener('sort-change', onSort);
  return () => el.removeEventListener('sort-change', onSort);
}, [people]);
```
