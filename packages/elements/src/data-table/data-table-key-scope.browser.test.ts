/**
 * Angular #279 (W5-B1): grid keys act only on the grid, not on text controls inside it. The viewport also holds the
 * floating-filter row and the open cell editor, so its keydown chain sees keys typed into text controls: caret movement,
 * Enter, Ctrl+Z/C/V must reach the control. Every other control keeps the grid's behaviour. Ported case by case from
 * Angular's `data-table-key-scope.spec.ts`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GeDataTable } from './data-table.js';
import { cellAt, mountTable, q, settle, type SampleRow } from './data-table-fixtures.js';
import { startEditingAt, openEditor } from './data-table-edit-fixtures.js';
import { fakeClipboard, parkMouse } from './data-table-input-fixtures.js';
import type { ColumnDef } from './data-table.types.js';

type Table = GeDataTable<SampleRow>;

const COLUMNS: ColumnDef<SampleRow>[] = [
    { accessorKey: 'id', header: 'ID', width: '100px' },
    { accessorKey: 'name', header: 'Name', width: '200px', editable: true, enableFiltering: true, valueSetter: (row, value) => ({ ...row, name: String(value) }) },
];

const KEYS: { key: string; ctrlKey?: boolean }[] = [
    { key: 'ArrowLeft' }, { key: 'Home' }, { key: 'Enter' }, { key: 'F2' }, { key: 'Escape' },
    { key: 'z', ctrlKey: true }, { key: 'y', ctrlKey: true }, { key: 'c', ctrlKey: true }, { key: 'v', ctrlKey: true },
];

afterEach(async () => {
    vi.restoreAllMocks();
    await parkMouse();
});

async function mount({ focus = true } = {}): Promise<Table> {
    const table = (await mountTable<SampleRow>({
        columns: COLUMNS,
        data: [{ id: '1', name: 'Ann', age: 1 }, { id: '2', name: 'Bob', age: 2 }],
        enableFloatingFilters: true,
        enableEditHistory: true,
        enableRowSelection: true,
        enableCopy: true,
        enableClipboardPaste: true,
        showPagination: false,
    }, {}, { width: 600, height: 400 })) as Table;
    if (focus) table.focusCell(0, 'name');
    await settle(table);
    return table;
}

const press = (target: Element, init: KeyboardEventInit): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, composed: true, ...init });
    target.dispatchEvent(event);
    return event;
};
const prevented = (target: Element, keys = KEYS): string[] => keys.filter((init) => press(target, init).defaultPrevented).map((init) => init.key);
const viewport = (table: Table): HTMLElement => q(table, '[data-slot="data-table-viewport"]');
const cell = (table: Table, row: number, key: string): HTMLElement => cellAt(table, row, key)!;

describe('data-table keydown scope (Angular #279)', () => {
    it('keys typed into a floating-filter input or a select are left to the control', async () => {
        const table = await mount();
        const host = viewport(table).querySelector('[data-kind="filter"] ge-input');
        const filter = host?.querySelector('input') ?? host?.shadowRoot?.querySelector('input') ?? undefined;
        expect(filter).toBeDefined(); // inside the viewport, so its keys reach the grid's chain
        const range = document.createElement('input');
        range.type = 'range';
        const textbox = document.createElement('div');
        textbox.setAttribute('role', 'textbox');
        const editable = document.createElement('div');
        editable.contentEditable = 'true';
        const menuitem = document.createElement('div');
        menuitem.setAttribute('role', 'menuitem');
        const added = [document.createElement('select'), range, textbox, editable, menuitem];
        viewport(table).append(...added);
        for (const target of [filter!, ...added]) expect(prevented(target), target.outerHTML.slice(0, 40)).toEqual([]);
        expect(table.editingCell).toBeNull();
    });

    it('keys typed into the open cell editor are left to the editor', async () => {
        const table = await mount();
        expect(await startEditingAt(table, 0, 'name')).toBe(true);
        const editor = openEditor(table)!;
        expect(prevented(editor, KEYS.filter((init) => init.key !== 'Enter' && init.key !== 'Escape'))).toEqual([]);
    });

    it('a grid embedded in a textbox or contenteditable host of the page still handles its keys', async () => {
        const table = await mount();
        const textbox = document.createElement('div');
        textbox.setAttribute('role', 'textbox');
        const editable = document.createElement('div');
        editable.contentEditable = 'true';
        const frame = table.parentElement!;
        frame.before(textbox);
        textbox.append(editable);
        editable.append(frame);
        try {
            table.focusCell(0, 'id');
            await settle(table);
            press(cell(table, 0, 'id'), { key: 'ArrowDown' });
            await settle(table);
            expect(table.focusedCell).toEqual({ rowIndex: 1, columnKey: 'id' });
        } finally {
            textbox.remove();
        }
    });

    it('a key something below the grid already handled is not handled again', async () => {
        const table = await mount();
        table.focusCell(0, 'id');
        await settle(table);
        cell(table, 0, 'id').addEventListener('keydown', (event) => event.preventDefault());
        press(cell(table, 0, 'id'), { key: 'ArrowDown' });
        await settle(table);
        expect(table.focusedCell).toEqual({ rowIndex: 0, columnKey: 'id' });
    });

    // Angular also stops the propagation; the port claims a key with preventDefault only (an ancestor reads defaultPrevented), a documented difference.
    it('Enter on the focused cell opens the editor and claims the key', async () => {
        const table = await mount();
        const event = press(cell(table, 0, 'name'), { key: 'Enter' });
        await settle(table);
        expect(table.editingCell).toMatchObject({ rowIndex: 0, columnKey: 'name' });
        expect(event.defaultPrevented).toBe(true);
    });

    it('Enter on a cell that cannot be edited is left alone', async () => {
        const table = await mount();
        table.focusCell(0, 'id');
        await settle(table);
        let reachedAncestor = false;
        table.parentElement!.addEventListener('keydown', () => (reachedAncestor = true));
        const event = press(cell(table, 0, 'id'), { key: 'Enter' });
        await settle(table);
        expect(table.editingCell).toBeNull();
        expect(reachedAncestor).toBe(true);
        expect(event.defaultPrevented).toBe(false);
    });

    it('Enter and F2 from a header or cell button do not open the editor', async () => {
        const table = await mount();
        const headerButton = q(table, '[data-slot="table-head"][data-column-id="_selection"] ge-checkbox');
        const cellButton = document.createElement('button');
        cell(table, 0, 'name').append(cellButton);
        for (const target of [headerButton, cellButton]) {
            press(target, { key: 'Enter' });
            press(target, { key: 'F2' });
        }
        await settle(table);
        expect(table.editingCell).toBeNull();
    });

    it('a key from a control inside a cell does not open that cell\'s editor', async () => {
        const table = await mount();
        const button = document.createElement('button');
        cell(table, 1, 'name').append(button);
        table.focusCell(0, 'id');
        await settle(table);
        press(button, { key: 'Enter' });
        await settle(table);
        expect(table.editingCell).toBeNull();
    });

    it('a held Enter does not commit the editor the first Enter just opened', async () => {
        const table = await mount();
        expect(await startEditingAt(table, 0, 'name')).toBe(true);
        const editor = openEditor(table)!;
        press(editor, { key: 'Enter', repeat: true });
        await settle(table);
        expect(table.editingCell).not.toBeNull();
        press(editor, { key: 'Enter' });
        await settle(table);
        expect(table.editingCell).toBeNull();
    });

    it('keys typed into a control inside a shadow root are left to it', async () => {
        const table = await mount();
        const host = document.createElement('div');
        const input = document.createElement('input');
        host.attachShadow({ mode: 'open' }).append(input);
        viewport(table).append(host);
        expect(prevented(input)).toEqual([]);
        await settle(table);
        expect(table.editingCell).toBeNull();
    });

    it('a role inside a shadow root that owns its keys is left alone', async () => {
        const table = await mount();
        const host = document.createElement('div');
        const slider = document.createElement('div');
        slider.setAttribute('role', 'slider');
        const thumb = document.createElement('span');
        slider.append(thumb);
        host.attachShadow({ mode: 'open' }).append(slider);
        viewport(table).append(host);
        table.focusCell(0, 'id');
        await settle(table);
        const event = press(thumb, { key: 'ArrowDown' });
        await settle(table);
        expect(event.defaultPrevented).toBe(false);
        expect(table.focusedCell).toEqual({ rowIndex: 0, columnKey: 'id' });
    });

    it('Enter from a selection cell does not edit the focused cell elsewhere', async () => {
        const table = await mount();
        const selection = table.querySelector('[data-slot="table-cell"][data-row-index="0"][data-column="_selection"]')!;
        press(selection, { key: 'Enter' });
        await settle(table);
        expect(table.editingCell).toBeNull();
    });

    it('Enter and F2 do not start an edit from a repeating key', async () => {
        const table = await mount();
        press(cell(table, 0, 'name'), { key: 'Enter', repeat: true });
        press(cell(table, 0, 'name'), { key: 'F2', repeat: true });
        await settle(table);
        expect(table.editingCell).toBeNull();
        press(cell(table, 0, 'name'), { key: 'Enter' });
        await settle(table);
        expect(table.editingCell).toMatchObject({ rowIndex: 0, columnKey: 'name' });
    });

    it('the Enter that confirms an IME composition does not commit the editor', async () => {
        const table = await mount();
        expect(await startEditingAt(table, 0, 'name')).toBe(true);
        press(openEditor(table)!, { key: 'Enter', isComposing: true });
        await settle(table);
        expect(table.editingCell).not.toBeNull();
    });

    it('copying the selected rows works from the checkboxes and buttons a click leaves focus on', async () => {
        const table = await mount({ focus: false });
        const clipboard = fakeClipboard();
        try {
            table.rowSelection = { '2': true };
            await settle(table);
            const actionButton = document.createElement('button');
            cell(table, 0, 'name').append(actionButton);
            const holders = [
                q(table, '[data-slot="table-cell"][data-row-index="0"][data-column="_selection"] input, [data-slot="table-cell"][data-row-index="0"][data-column="_selection"] [role="checkbox"], [data-slot="table-cell"][data-row-index="0"][data-column="_selection"] ge-checkbox'),
                q(table, '[data-slot="table-header"] [data-column-id="_selection"] input, [data-slot="table-header"] [data-column-id="_selection"] [role="checkbox"], [data-slot="table-header"] [data-column-id="_selection"] ge-checkbox'),
                actionButton,
            ];
            for (const holder of holders) {
                clipboard.writes.length = 0;
                press(holder, { key: 'c', ctrlKey: true });
                await vi.waitFor(() => expect(clipboard.writes.join(''), holder.outerHTML.slice(0, 60)).toContain('Bob'));
            }
        } finally {
            clipboard.restore();
        }
    });

    const selectAllBox = (table: Table): HTMLElement => q(table, '[data-slot="table-head"][data-column-id="_selection"] ge-checkbox');

    it('Ctrl+C on the select-all checkbox copies the selected rows even while a data cell keeps the focused-cell mark', async () => {
        const table = await mount(); // row 0's Name cell (Ann) is the focused cell
        const clipboard = fakeClipboard();
        try {
            table.rowSelection = { '2': true };
            await settle(table);
            press(selectAllBox(table), { key: 'c', ctrlKey: true });
            await vi.waitFor(() => expect(clipboard.writes).toHaveLength(1));
            expect(clipboard.writes[0]).toContain('Bob');
            expect(clipboard.writes[0]).not.toContain('Ann');
            // nothing selected: the focused cell is copied, as from anywhere else
            table.rowSelection = {};
            await settle(table);
            press(selectAllBox(table), { key: 'c', ctrlKey: true });
            await vi.waitFor(() => expect(clipboard.writes).toHaveLength(2));
            expect(clipboard.writes[1]).toBe('Ann');
        } finally {
            clipboard.restore();
        }
    });

    it('without the Async Clipboard API, the browser copy on the select-all checkbox carries the selected rows', async () => {
        const table = await mount();
        const clipboard = fakeClipboard({ missing: true });
        try {
            table.rowSelection = { '2': true };
            await settle(table);
            const box = selectAllBox(table);
            box.focus();
            expect(box.matches(':focus-within') || document.activeElement === box).toBe(true);
            expect(press(box, { key: 'c', ctrlKey: true }).defaultPrevented).toBe(false); // no API: the key is left to the browser
            const data = new DataTransfer();
            const copy = new ClipboardEvent('copy', { bubbles: true, cancelable: true, composed: true, clipboardData: data });
            document.body.dispatchEvent(copy); // a copy from a control that is no text field, with nothing selected, targets the body
            expect(table.focusedCell).not.toBeNull(); // row 0's Name cell keeps the mark; the selected rows are copied all the same
            expect(copy.defaultPrevented).toBe(true);
            expect(data.getData('text/plain')).toContain('Bob');
            expect(data.getData('text/plain')).not.toContain('Ann');
        } finally {
            clipboard.restore();
        }
    });
});
