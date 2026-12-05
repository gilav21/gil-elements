# `ge-data-table` in Angular

What every framework shares is in the [overview](README.md). (Moving from shadcn-angular's `ui-data-table`? The inputs have the same names as properties, the outputs are the kebab-case events, and the addon directives are the `addons` attribute plus `addonOptions`; `docs/data-table-port.md` lists every difference.)

## Allow the tags

```ts
import { Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, input, viewChild } from '@angular/core';
import '@gilav21/elements/data-table/full';
import type { ColumnDef, ExportApi, GeDataTable, SortState } from '@gilav21/elements/data-table/full';

@Component({
  selector: 'app-people',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <button (click)="exportCsv()">Export CSV</button>
    <ge-data-table
      #table
      [data]="people()"
      [columns]="columns"
      [addonOptions]="addonOptions"
      [rowSelection]="selection"
      addons="context-menu export"
      page-size-options="20 50 100"
      enable-row-selection
      (sort-change)="onSort($event)"
      (row-selection-change)="selection = $any($event).detail"
    >
      <span slot="toolbar-end">People</span>
    </ge-data-table>
  `,
})
export class PeopleComponent {
  readonly people = input.required<Person[]>();
  readonly table = viewChild.required<ElementRef<GeDataTable<Person>>>('table');
  readonly columns: ColumnDef<Person>[] = [
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'age', header: 'Age' },
  ];
  readonly addonOptions = { 'context-menu': { rowActions: ({ row }: { row: Person }) => [{ label: 'Open', click: () => this.open(row) }] } };
  selection: Record<string, boolean> = {};

  onSort(event: Event): void {
    console.log((event as CustomEvent<SortState>).detail);
  }
  exportCsv(): void {
    void this.table().nativeElement.addon<ExportApi>('export')?.exportToCsv('people');
  }
}
```

- **Schema:** `CUSTOM_ELEMENTS_SCHEMA` on each standalone component (or NgModule) that uses a `ge-` tag.
- **Properties:** `[data]="..."` is a property binding, so objects and functions pass as values. `page-size-options="20 50 100"` sets an attribute (`[attr.page-size-options]` binds one). Use the camelCase property names in `[...]` (`[addonOptions]`, `[getRowId]`).
- **Events:** `(sort-change)`, `(row-selection-change)`, `(export-complete)`: Angular binds any DOM event name. `$event` is typed `Event`; cast it (`$any($event).detail`, or a handler taking `Event`).
- **Two-way state:** there is no `[(...)]` banana box on a custom element: bind the property and listen to its `*-change`.
- **Change detection:** the table's events run your handlers in the zone (or, zoneless, mark the view with a signal update as usual). Passing a new array to `[data]` is what changes the rows.
- **SSR (Angular Universal / `@angular/ssr`):** the define module imports safely on the server and the server output is the bare host; import it in `main.ts` (client bootstrap) or guard with `afterNextRender(() => import('@gilav21/elements/data-table/full'))`.

## An Angular component in a cell: Angular Elements

`@angular/elements` turns a component into a custom element whose `input()`s are properties and whose `output()`s are DOM `CustomEvent`s (the emitted value is `event.detail`):

```ts
import { createCustomElement } from '@angular/elements';
import { createApplication } from '@angular/platform-browser';

const app = await createApplication({ providers: [/* what the cell components inject */] });
customElements.define('app-status-badge', createCustomElement(StatusBadgeComponent, { injector: app.injector }));

// column: { accessorKey: 'status', component: 'app-status-badge', componentInputs: (row) => ({ status: row.status }), componentOutputs: (row) => ({ pick: () => this.pick(row) }) }
```

- **Injection:** the element resolves its dependencies from the injector given to `createCustomElement`, not from the component tree around the table. A service the cell needs must be provided there (in an app that already runs, pass the root `EnvironmentInjector` instead of creating an application).
- **Inputs:** Angular Elements maps each input to a property **and** a dash-case attribute; the table sets properties, which also keeps object inputs intact. A `required` input must be in `componentInputs` from the first render.
- **Outputs:** the output name is the event name (`pick`), and the events do not bubble; `componentOutputs` listens on the element itself, so that is enough.
- **Change detection:** each element runs its own change detection; with zoneless Angular, update signals in the component so it re-renders when an input property changes.
