# `ge-data-table` in Vue

What every framework shares is in the [overview](README.md). This page is for Vue 3.

## Tell the compiler the tags are custom elements

```js
// vite.config.js
import vue from '@vitejs/plugin-vue';
export default {
  plugins: [vue({ template: { compilerOptions: { isCustomElement: (tag) => tag.startsWith('ge-') } } })],
};
```

Without it Vue warns that `ge-data-table` failed to resolve as a component.

## Use it

```vue
<script setup lang="ts">
import '@gilav21/elements-base/tokens.css';
import '@gilav21/elements/data-table/full';
import { ref } from 'vue';
import type { ColumnDef, ExportApi, GeDataTable, SortState } from '@gilav21/elements/data-table/full';

const props = defineProps<{ people: Person[] }>();
const table = ref<GeDataTable<Person> | null>(null);
const columns: ColumnDef<Person>[] = [
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'age', header: 'Age' },
];
const addonOptions = { 'context-menu': { rowActions: ({ row }: { row: Person }) => [{ label: 'Open', click: () => open(row) }] } };
const selection = ref<Record<string, boolean>>({});
</script>

<template>
  <button @click="table?.addon<ExportApi>('export')?.exportToCsv('people')">Export CSV</button>
  <ge-data-table
    ref="table"
    :data.prop="props.people"
    :columns.prop="columns"
    :addonOptions.prop="addonOptions"
    :rowSelection.prop="selection"
    addons="context-menu export"
    page-size-options="20 50 100"
    enable-row-selection
    @sort-change="(e: CustomEvent<SortState>) => console.log(e.detail)"
    @row-selection-change="(e: CustomEvent<Record<string, boolean>>) => (selection = e.detail)"
  >
    <span slot="toolbar-end">People</span>
  </ge-data-table>
</template>
```

- **Properties:** Vue sets a binding as a property when the element has that property (`key in el`), else as an attribute. The `.prop` modifier makes it a property always, which also covers an element that is not upgraded yet; use it for every object and function option. Write the camelCase property name (`addonOptions.prop`, `rowSelection.prop`).
- **Two-way state:** there is no `v-model` on a custom element. Bind the property and listen to its `*-change` event, as above; writing the property fires no event, so this does not loop.
- **Events:** `@sort-change`, `@row-selection-change`, `@export-complete`: the kebab-case name as is. The payload is `$event.detail`.
- **Reactivity:** pass a new array to change `data` (`people.value = [...people.value, row]`): the table does not watch inside arrays. A `reactive()` array is fine as long as it is replaced, not mutated.
- **Slots:** a native `slot="toolbar-end"` attribute on a plain element, not `<template #toolbar-end>` (that is a Vue component slot). Keep the slotted element unconditional; put `v-if` inside it.
- **Nuxt:** import the define modules in a client plugin (`plugins/elements.client.ts`) and wrap the table in `<ClientOnly>`.

## A Vue component in a cell

`defineCustomElement` turns a component into a custom element whose props are properties and whose `emit`s are DOM `CustomEvent`s (the emitted arguments are in `event.detail`, an array):

```ts
import { defineCustomElement } from 'vue';
import StatusBadge from './StatusBadge.ce.vue';
customElements.define('app-status-badge', defineCustomElement(StatusBadge));

// column: { accessorKey: 'status', component: 'app-status-badge', componentInputs: (row) => ({ status: row.status }), componentOutputs: (row) => ({ pick: () => pick(row) }) }
```

- Its styles go in its shadow root: name the file `*.ce.vue` so the `<style>` is inlined there.
- `provide`/`inject`, Pinia's active store and the router of the app are not reachable from it (it is a separate app instance). Pass data as props, or use a store module imported directly.
- Emitted events do not bubble out of the element; `componentOutputs` listens on the element itself, so that is enough.

## TypeScript

```ts
// env.d.ts
import type { DefineComponent } from 'vue';
import type { GeDataTable } from '@gilav21/elements/data-table';
declare module 'vue' {
  interface GlobalComponents {
    'ge-data-table': DefineComponent<Partial<Pick<GeDataTable, 'data' | 'columns' | 'addonOptions'>> & Record<string, unknown>>;
  }
}
```
