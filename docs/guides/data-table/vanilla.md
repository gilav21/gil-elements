# `ge-data-table` in plain HTML and JavaScript

What every framework shares is in the [overview](README.md).

```html
<link rel="stylesheet" href="/node_modules/@gilav21/elements-base/tokens.css" />
<script type="module">
  import '@gilav21/elements/data-table/full';
  import '@gilav21/elements/data-table/locales/he'; // only for another language

  const table = document.querySelector('#people');
  table.columns = [
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'age', header: 'Age' },
  ];
  table.data = await (await fetch('/api/people')).json();
  table.paginationState = { pageIndex: 0, pageSize: 20 };
  table.addonOptions = { 'context-menu': { rowActions: ({ row }) => [{ label: 'Open', click: () => location.assign(`/people/${row.id}`) }] } };

  table.addEventListener('sort-change', (event) => console.log(event.detail));
  document.querySelector('#csv').addEventListener('click', () => table.addon('export')?.exportToCsv('people'));
</script>

<button id="csv">Export CSV</button>
<ge-data-table id="people" page-size-options="20 50 100" enable-row-selection addons="context-menu export">
  <span slot="toolbar-end">People</span>
</ge-data-table>
<ge-data-table-range-chart for="people"></ge-data-table-range-chart>
```

- Set properties after the `define` import has run (a module script runs after the document is parsed, so the element is already upgraded there). A property set on an element that is not defined yet is kept by the element when it upgrades.
- Replace `data` (and every object option) with a new array or object to change it; mutating it in place is not seen.
- `table.rowSelection`, `table.sortState`, `table.columnVisibility` and the other two-way states are readable at any time and writable to restore a view; `table.getViewState()` / `applyViewState()` save and restore them as one token.

## A cell from your own element

```js
customElements.define('status-badge', class extends HTMLElement {
  set status(value) { this.textContent = value; }
});
table.columns = [...table.columns, { accessorKey: 'status', header: 'Status', component: 'status-badge', componentInputs: (row) => ({ status: row.status }) }];
```

For anything without an element of its own, `cellRenderer: ({ row }) => node` returns a DOM node or a lit template.

## Types (TypeScript)

```ts
import type { GeDataTable } from '@gilav21/elements/data-table';
const table = document.querySelector('#people') as GeDataTable<Person>;
```
