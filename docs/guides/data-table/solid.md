# `ge-data-table` in Solid

What every framework shares is in the [overview](README.md).

```tsx
import '@gilav21/elements-base/tokens.css';
import '@gilav21/elements/data-table/full';
import { createSignal } from 'solid-js';
import type { ColumnDef, ExportApi, GeDataTable, SortState } from '@gilav21/elements/data-table/full';

const columns: ColumnDef<Person>[] = [
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'age', header: 'Age' },
];

export function People(props: { people: Person[] }) {
  let table!: GeDataTable<Person>;
  const [selection, setSelection] = createSignal<Record<string, boolean>>({});
  return (
    <>
      <button onClick={() => table.addon<ExportApi>('export')?.exportToCsv('people')}>Export CSV</button>
      <ge-data-table
        ref={table}
        prop:data={props.people}
        prop:columns={columns}
        prop:addonOptions={{ 'context-menu': { rowActions: ({ row }: { row: Person }) => [{ label: 'Open', click: () => open(row) }] } }}
        prop:rowSelection={selection()}
        attr:addons="context-menu export"
        attr:page-size-options="20 50 100"
        attr:enable-row-selection=""
        on:sort-change={(e: CustomEvent<SortState>) => console.log(e.detail)}
        on:row-selection-change={(e: CustomEvent<Record<string, boolean>>) => setSelection(e.detail)}
      >
        <span slot="toolbar-end">People</span>
      </ge-data-table>
    </>
  );
}
```

- **Properties and attributes:** `prop:` sets a property, `attr:` an attribute; say which for every binding on the table (Solid's default for an unprefixed name on a custom element depends on the version). Objects and functions are always `prop:`.
- **Events:** `on:sort-change` adds a native listener with the exact name; `onSortChange` does not work.
- **Inline objects:** the `prop:addonOptions` object above is created once (a Solid component runs once); inside a reactive expression it would be recreated on every change and restart the add-ons, so hoist it there.
- **SolidStart:** render it on the client: wrap it in `clientOnly(() => import('./People'))`.

## A Solid component in a cell

`solid-element` turns a component into a custom element whose props are properties:

```tsx
import { customElement } from 'solid-element';

customElement('app-status-badge', { status: '' }, (props, { element }) => (
  <button onClick={() => element.dispatchEvent(new CustomEvent('pick', { bubbles: true, composed: true }))}>{props.status}</button>
));

// column: { accessorKey: 'status', component: 'app-status-badge', componentInputs: (row) => ({ status: row.status }), componentOutputs: (row) => ({ pick: () => pick(row) }) }
```

- Each element is its own root: context providers (`useContext`) from around the table do not reach it. Pass values as props, or read a store module.

## TypeScript

```ts
import type { GeDataTable } from '@gilav21/elements/data-table';
declare module 'solid-js' {
  namespace JSX {
    interface IntrinsicElements {
      'ge-data-table': JSX.HTMLAttributes<GeDataTable> & Record<`${'prop' | 'attr' | 'on'}:${string}`, unknown>;
    }
  }
}
```
