/**
 * The buttons addons contribute (wave 7): one per `CellActionSlot` in each enabled data row's `_actions` cell, one per
 * `HeaderActionSlot` in each data column's header. The core only draws them and calls the slot's `onClick`; what they open is the addon's.
 */
import { html, nothing } from 'lit';
import { type DataTableCoreHost, requireProvider } from './data-table-host.js';
import { chromeIcon } from './data-table-icons.js';
import { DATA_TABLE_LOCALES, interpolate } from './data-table.locales.js';
import { reportOncePer } from './data-table-warn.js';
import type { ColumnDef, FlattenedTreeRow, RowActionContext } from './data-table.types.js';
import { getCellValue, isSpecialColumnKey } from './data-table.utils.js';

export interface ActionsView<T> {
    /** The row's buttons; undefined while no addon registered one, so a consumer's own `_actions` column draws its content as before. `roving`: see `tabStop`; `node`: the tree node in tree mode. */
    cell(row: T, rowIndex: number, disabled: boolean, roving: boolean, node?: FlattenedTreeRow<T>): unknown;
    /** The consumer defined its own `_actions` column: its content is drawn, then the buttons. */
    readonly consumerColumn: boolean;
    /** The header's buttons; nothing for the table's own columns. */
    head(column: ColumnDef<T>): unknown;
}

/** A slot's `aria-expanded`: absent without `expanded`; a slot whose `expanded` throws is reported once (per slot) and drawn without it. */
function expandedOf(slot: { readonly id: string; readonly expanded?: unknown }, read: () => boolean | undefined): string | typeof nothing {
    if (!slot.expanded) return nothing;
    try {
        return String(read());
    } catch (error) {
        reportOncePer(slot, 'expanded', `[ge-data-table] the "expanded" of action "${slot.id}" threw; drawn without aria-expanded:`, error);
        return nothing;
    }
}

/** Runs a slot's `onClick`; one that throws is reported once (per slot) instead of escaping the click listener. */
function clickOf(slot: { readonly id: string }, run: () => void): void {
    try {
        run();
    } catch (error) {
        reportOncePer(slot, 'onClick', `[ge-data-table] the "onClick" of action "${slot.id}" threw:`, error);
    }
}

/**
 * The text that names a row on its action buttons: what the column shows as text (its `cell` formatter, or a plain string or number
 * value). A column drawn by a renderer or a component, or holding an object, a date or a boolean, names nothing (its raw value is not
 * what the user sees), and so does a formatter that throws (reported once per column).
 */
function rowNameOf<T>(column: ColumnDef<T>, row: T): string {
    if (column.component || column.cellRenderer) return '';
    try {
        if (column.cell) return column.cell(row).trim();
        const value = getCellValue(row, column.accessorKey, column);
        return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value)) ? String(value).trim() : '';
    } catch (error) {
        reportOncePer(column.cell ?? column, 'rowName', `[ge-data-table] the "cell" of column "${String(column.accessorKey)}" threw while naming a row's actions:`, error);
        return '';
    }
}

export function actionsView<T>(host: DataTableCoreHost<T>): ActionsView<T> {
    const addons = host.provider('addons');
    const cells = addons?.cellActions.slots ?? [];
    const heads = addons?.headerActions.slots ?? [];
    if (cells.length === 0 && heads.length === 0) return { cell: () => undefined, head: () => nothing, consumerColumn: false };
    const locale = host.resolvedLocale;
    // A row's buttons are told apart by the text of its first drawn data column (`rowActionsFor`); looked up once per render.
    const nameColumn = cells.length === 0 ? undefined : host.provider('columns')?.enhancedColumns().find((c) => !isSpecialColumnKey(c.accessorKey));
    // A dictionary from before wave 8 has its own `rowActions` but English filled in for `rowActionsFor`: keep its own words.
    const english = DATA_TABLE_LOCALES.en;
    const forTemplate = locale.rowActionsFor === english.rowActionsFor && locale.rowActions !== english.rowActions ? null : locale.rowActionsFor;
    return {
        consumerColumn: host.config.columns.some((c) => c.accessorKey === '_actions'),
        // Row buttons follow the rule of every in-cell control: out of the tab order while a roving cell exists (one tab stop per grid; the keyboard
        // reaches a row's actions through the context-menu key), in it otherwise.
        cell: (row, rowIndex, disabled, roving, node) => {
            if (cells.length === 0) return undefined;
            if (disabled) return nothing;
            // In tree mode the context carries the node, as Angular's `buildRowActionContext` does.
            const context = (): RowActionContext<T> => {
                const base = requireProvider(host, 'query').rowContext(row, rowIndex);
                return node ? { ...base, depth: node.depth, isLeaf: node.isLeaf, parentRow: node.parentRow, isExpanded: node.isExpanded } : base;
            };
            const name = nameColumn ? rowNameOf(nameColumn, row) : '';
            const fallback = name && forTemplate ? interpolate(forTemplate, { row: name }) : locale.rowActions;
            return cells.map(
                (slot) =>
                    html`<button type="button" data-slot="data-table-icon-button" data-size="lg" data-action-id=${slot.id} aria-label=${slot.ariaLabel === undefined ? fallback : interpolate(slot.ariaLabel, { row: name }).trim()} aria-haspopup=${slot.haspopup ?? nothing}
                        aria-expanded=${expandedOf(slot, () => slot.expanded?.(context()))} tabindex=${roving ? '-1' : nothing} @click=${(event: Event) => clickOf(slot, () => slot.onClick(event, context()))}>${slot.icon ?? chromeIcon('more-vertical')}</button>`,
            );
        },
        head: (drawn) => {
            if (isSpecialColumnKey(drawn.accessorKey)) return nothing;
            // The slot gets the consumer's own definition (first of its key, as drawn), not the enhanced copy the grid renders from.
            const column = host.config.columns.find((c) => String(c.accessorKey) === String(drawn.accessorKey)) ?? drawn;
            return heads.map(
                (slot) =>
                    html`<button type="button" data-slot="data-table-header-action" data-action-id=${slot.id} aria-label=${interpolate(slot.ariaLabel ?? locale.columnMenu, { column: column.header })} aria-haspopup=${slot.haspopup ?? nothing}
                        aria-expanded=${expandedOf(slot, () => slot.expanded?.(column))} @click=${(event: Event) => clickOf(slot, () => slot.onClick(event, column))}>${slot.icon ?? chromeIcon('more-vertical', 'xs')}</button>`,
            );
        },
    };
}
