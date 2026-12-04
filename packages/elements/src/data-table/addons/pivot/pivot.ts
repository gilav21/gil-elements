/**
 * The pivot addon (Angular `uiDtPivot`): `table.addon<PivotApi>('pivot')?.getPivot(config)` pivots the table's raw `data` (filters ignored, as in
 * Angular) through its accessors, so `accessorFn` and dotted keys work (Angular promises the former but passes no column, so its `accessorFn` is
 * never called). No UI and no override of the table: bind the result to another table.
 */
import type { DataTableAddon } from '../../data-table-addon-kit.js';
import { computePivot, type PivotConfig, type PivotResult } from './pivot-utils.js';

export interface PivotApi<T = unknown> {
    /**
     * The pivot of the table's raw `data`, or of `rows` when given. In a tree table every node counts, children included: a parent that holds
     * its children's subtotal counts on top of them, so pass the leaves as `rows` for such a tree. Throws once the table is gone (the addon
     * torn down), rather than pivoting nothing or reading keys another way.
     */
    getPivot(config: PivotConfig, rows?: readonly T[]): PivotResult;
}

/** The pivot addon, id `pivot`. */
export const pivotAddon: DataTableAddon = {
    id: 'pivot',
    setup(host, setting) {
        if (setting === false) return;
        host.expose<PivotApi>({
            getPivot(config, rows) {
                const query = host.provider('query');
                // Without it the keys could not be read the table's way (accessors, dotted paths): use `computePivot` on plain rows instead.
                if (!query) throw new Error('[ge-data-table] pivot: the table has no query service (the addon was torn down); call computePivot directly.');
                // Every data column by key (hidden ones too), so a key that names a column reads through its `accessorFn`; any other key is a field or a dotted path.
                const columns = new Map(query.exportColumns({ onlyVisible: false }).map((column) => [String(column.accessorKey), column]));
                const tree = rows ? [] : query.flatTree({ unfiltered: true }); // a tree table: every node, children included
                const source = rows ?? (tree.length > 0 ? tree : query.rawRows());
                return computePivot(source, config, (row, key) => query.cellValue(row, key, columns.get(key)));
            },
        });
    },
};
