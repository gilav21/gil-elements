# `ge-data-table` in Svelte

What every framework shares is in the [overview](README.md). This page is for Svelte 5.

```svelte
<script lang="ts">
  import '@gilav21/elements-base/tokens.css';
  import '@gilav21/elements/data-table/full';
  import type { ColumnDef, ExportApi, GeDataTable, SortState } from '@gilav21/elements/data-table/full';

  let { people }: { people: Person[] } = $props();
  let table: GeDataTable<Person>;
  let selection = $state<Record<string, boolean>>({});
  const columns: ColumnDef<Person>[] = [
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'age', header: 'Age' },
  ];
  const addonOptions = { 'context-menu': { rowActions: ({ row }: { row: Person }) => [{ label: 'Open', click: () => open(row) }] } };
</script>

<button onclick={() => table.addon<ExportApi>('export')?.exportToCsv('people')}>Export CSV</button>
<ge-data-table
  bind:this={table}
  data={people}
  {columns}
  {addonOptions}
  rowSelection={selection}
  addons="context-menu export"
  page-size-options="20 50 100"
  enable-row-selection
  onsort-change={(e: CustomEvent<SortState>) => console.log(e.detail)}
  onrow-selection-change={(e: CustomEvent<Record<string, boolean>>) => (selection = e.detail)}
>
  <span slot="toolbar-end">People</span>
</ge-data-table>
```

- **Properties:** Svelte sets an attribute as a property when the element has that property, else as an attribute. The element must be defined first, so import the define module in the component's `<script>` (or the app entry), not lazily.
- **Events:** `on` + the exact event name: `onsort-change`, `onrow-selection-change`, `onexport-complete` (Svelte 4: `on:sort-change`).
- **State:** `$state` objects are proxies; the table keeps what you give it and compares by identity, so assign a new object or array to change it (`people = [...people, row]`), and give back what the event carries (`selection = e.detail`) rather than mutating.
- **Slots:** the native `slot` attribute on a plain element, unconditional (put `{#if}` inside it).
- **SvelteKit:** render the table in the browser only: `import { browser } from '$app/environment'` and `{#if browser}`, with the define module imported in `onMount` (`onMount(() => import('@gilav21/elements/data-table/full'))`) or in a `+layout.ts` with `ssr = false` for that route.

## A Svelte component in a cell

Compile the component as a custom element (`<svelte:options customElement="app-status-badge" />` and `customElement: true` in the compiler options for that file) and pass its tag:

```svelte
<!-- StatusBadge.svelte -->
<svelte:options customElement="app-status-badge" />
<script lang="ts">
  let { status }: { status: string } = $props();
</script>
<button onclick={() => $host().dispatchEvent(new CustomEvent('pick', { bubbles: true, composed: true }))}>{status}</button>

<!-- column: { accessorKey: 'status', component: 'app-status-badge', componentInputs: (row) => ({ status: row.status }), componentOutputs: (row) => ({ pick: () => pick(row) }) } -->
```

- Props are properties, so `componentInputs` reach them. Do not name a prop `on…`: Svelte treats it as an event listener.
- `getContext` does not cross custom elements: context from around the table is not there. Pass it as a prop or import a store module.
- The element mounts its component on connect and destroys it shortly after disconnect, so a cell the table recycles keeps working; keep no per-row state in it.
