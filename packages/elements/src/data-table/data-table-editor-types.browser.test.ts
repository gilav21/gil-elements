/**
 * Angular #281 (W5-B4) and #287: what the inline number and select editors hand to the validator, the setter and `cell-edit` (the
 * value's own type, never its string form), and real keystrokes on the number editor (half-typed numbers, a render that lags a
 * key). Ported case by case from Angular's `data-table-editor-types.spec.ts` and `data-table-editor-types.browser.spec.ts`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { mountTable, settle } from './data-table-fixtures.js';
import { editError, openEditor, pointerPick, record } from './data-table-edit-fixtures.js';
import { mouseDblClick, parkMouse } from './data-table-input-fixtures.js';
import type { GeDataTable } from './data-table.js';
import type { CellEditErrorEvent, CellEditEvent, ColumnDef } from './data-table.types.js';

afterEach(parkMouse);

interface Row {
    id: string;
    name: string;
    qty: number | null;
    level: unknown;
    flag: unknown;
    plan: unknown;
    tier: number;
    tags: string[];
    team?: unknown;
    code?: unknown;
}
type Table = GeDataTable<Row>;

const set = (key: keyof Row) => (row: Row, value: unknown): Row => ({ ...row, [key]: value });

function columns(validator: (value: unknown) => boolean | string = () => true): ColumnDef<Row>[] {
    return [
        { accessorKey: 'name', header: 'Name', editable: true, valueSetter: set('name') },
        { accessorKey: 'qty', header: 'Qty', editable: true, editType: 'number', editValidator: validator, valueSetter: set('qty') },
        { accessorKey: 'level', header: 'Level', editable: true, editType: 'select', editOptions: [{ label: 'Low', value: 1 }, { label: 'High', value: 2 }], valueSetter: set('level') },
        { accessorKey: 'flag', header: 'Flag', editable: true, editType: 'select', editOptions: [{ label: 'Yes', value: true }, { label: 'No', value: false }], valueSetter: set('flag') },
        { accessorKey: 'plan', header: 'Plan', editable: true, editType: 'select', editOptions: [{ label: 'Free', value: 'free' }, { label: 'Pro', value: 'pro' }, { label: 'None', value: null }], valueSetter: set('plan') },
        { accessorKey: 'code', header: 'Code', editable: true, editType: 'select', editOptions: [{ label: 'Number', value: 1 }, { label: 'Text', value: '1' }], valueSetter: set('code') },
        { accessorKey: 'team', header: 'Team', editable: true, editType: 'select', editOptions: [{ label: 'Red', value: { id: 1 } }, { label: 'Blue', value: { id: 2 } }], valueSetter: set('team') },
        {
            accessorKey: 'tier', header: 'Tier', editable: true, editType: 'select', editOptions: [{ label: 'Basic', value: 1 }, { label: 'Premium', value: 2 }],
            editValidator: (value) => value !== 2 || 'Premium is full', valueSetter: set('tier'),
        },
        { accessorKey: 'tags', header: 'Tags', editable: true, editType: 'text', valueSetter: (row, value) => ({ ...row, tags: String(value).split(',') }) },
    ];
}

interface Opened {
    table: Table;
    edits: unknown[];
    errors: string[];
    setter: ReturnType<typeof vi.fn>;
    validator: ReturnType<typeof vi.fn>;
    input: HTMLInputElement;
    select: HTMLSelectElement;
}

async function edit(columnKey: keyof Row, cell: Partial<Row> = {}, validator: (value: unknown) => boolean | string = () => true): Promise<Opened> {
    const v = vi.fn(validator);
    const setter = vi.fn();
    const cols = columns(v).map((c) => (c.valueSetter ? { ...c, valueSetter: (row: Row, value: unknown) => (setter(value, c.accessorKey), c.valueSetter!(row, value)) } : c));
    const data: Row[] = [{ id: '1', name: 'Ann', qty: 5, level: 1, flag: true, plan: 'free', tier: 1, tags: ['a', 'b'], ...cell }];
    const table = (await mountTable<Row>({ columns: cols, data, enableEditHistory: true, showPagination: false }, {}, { width: 1400, height: 300 })) as Table;
    const edits = record<CellEditEvent<Row>>(table, 'cell-edit');
    const errors = record<CellEditErrorEvent<Row>>(table, 'edit-error');
    table.focusCell(0, String(columnKey));
    expect(table.startEditing(table.data[0]!, String(columnKey))).toBe(true);
    await settle(table);
    const control = openEditor(table)!;
    return {
        table,
        get edits() {
            return edits.map((e) => e.detail.newValue);
        },
        get errors() {
            return errors.map((e) => e.detail.message);
        },
        setter,
        validator: v,
        input: control as HTMLInputElement,
        select: control as HTMLSelectElement,
    };
}

const message = (table: Table): string | null => editError(table)?.textContent?.trim() ?? null;
const typeKeys = async (table: Table, keys: string): Promise<void> => {
    for (const key of keys) {
        await userEvent.keyboard(key);
        await settle(table);
    }
};
const clearField = async (table: Table, input: HTMLInputElement): Promise<void> => {
    await userEvent.clear(input);
    await settle(table);
};

describe('editor value types (Angular #281, W5-B4)', () => {
    it('a number editor reports a number to the validator, the setter and cell-edit, and null when cleared', async () => {
        const a = await edit('qty');
        await clearField(a.table, a.input);
        await typeKeys(a.table, '12');
        a.table.commitEdit();
        await settle(a.table);
        expect(a.validator).toHaveBeenLastCalledWith(12, expect.anything());
        expect(a.setter).toHaveBeenCalledWith(12, 'qty');
        expect(a.edits).toEqual([12]);

        const b = await edit('qty');
        await clearField(b.table, b.input);
        b.table.commitEdit();
        await settle(b.table);
        expect(b.edits).toEqual([null]);
    });

    it('committing a number editor with the digits it opened with is not a change', async () => {
        const a = await edit('qty');
        await clearField(a.table, a.input);
        await typeKeys(a.table, '5');
        a.table.commitEdit();
        await settle(a.table);
        expect(a.edits).toEqual([]);
        expect(a.setter).not.toHaveBeenCalled();
    });

    it('a select reports the option value with its own type: number, boolean and string', async () => {
        for (const [key, label, expected] of [['level', 'High', 2], ['flag', 'No', false], ['plan', 'Pro', 'pro']] as const) {
            const a = await edit(key);
            await pointerPick(a.select, label);
            await settle(a.table);
            expect(a.edits, key).toEqual([expected]);
            expect(a.setter, key).toHaveBeenCalledWith(expected, key);
        }
    });

    it('a select shows a null option as the current one', async () => {
        const a = await edit('plan', { plan: null });
        expect(a.select.selectedOptions[0]?.textContent?.trim()).toBe('None');
    });

    it('a negative decimal being typed keeps its text and commits as a number', async () => {
        const a = await edit('qty');
        await clearField(a.table, a.input);
        await typeKeys(a.table, '-0');
        expect(a.input.value).toBe('-0'); // writing the parsed -0 back would turn "-0" into "0"
        await typeKeys(a.table, '.5');
        expect(a.input.value).toBe('-0.5');
        a.table.commitEdit();
        await settle(a.table);
        expect(a.edits).toEqual([-0.5]);
    });

    it('a select whose cell matches no option shows blank, and every option stays choosable', async () => {
        const a = await edit('level', { level: 99 });
        expect(a.select.selectedOptions[0]?.textContent?.trim()).toBe('');
        await pointerPick(a.select, 'Low');
        await settle(a.table);
        expect(a.edits).toEqual([1]);
    });

    it('a select matches an option whose value is the string form of the cell value', async () => {
        const a = await edit('level', { level: '2' });
        expect(a.select.selectedOptions[0]?.textContent?.trim()).toBe('High');
    });

    it('object options are matched by identity, not by the same "[object Object]" string', async () => {
        const a = await edit('team', { team: { id: 3 } });
        expect(a.select.selectedOptions[0]?.textContent?.trim()).toBe('');
    });

    it('an exact option wins over one that only has the same string form', async () => {
        for (const [cell, label] of [[1, 'Number'], ['1', 'Text']] as const) {
            const a = await edit('code', { code: cell });
            expect(a.select.selectedOptions[0]?.textContent?.trim(), typeof cell).toBe(label);
        }
    });
});

describe('number editor, driven by real keystrokes (Angular #281, #287)', () => {
    const halfTyped: [string, (o: Opened) => Promise<void>][] = [
        ['after clearing the field', async (o) => (await clearField(o.table, o.input), await typeKeys(o.table, '-'))],
        ['after selecting the digits', async (o) => (o.input.select(), await typeKeys(o.table, '-'))],
        ['after a valid number was typed first', async (o) => (await clearField(o.table, o.input), await typeKeys(o.table, '12e'))],
    ];
    it.each(halfTyped)('a field that holds a half-typed number refuses to commit on blur: %s', async (_, type) => {
        const o = await edit('qty');
        o.input.focus();
        await type(o);
        expect(o.input.validity.badInput).toBe(true);
        o.input.blur();
        await settle(o.table);
        expect(o.edits).toEqual([]);
        expect(o.table.data[0]!.qty).toBe(5);
        expect(message(o.table)).not.toBeNull();
        expect(o.table.editingCell).not.toBeNull();
    });

    it('commits the corrected number after a refused half-typed one', async () => {
        const o = await edit('qty');
        o.input.focus();
        await clearField(o.table, o.input);
        await typeKeys(o.table, '12');
        await userEvent.keyboard('e{Enter}');
        await settle(o.table);
        expect(message(o.table)).not.toBeNull();
        await userEvent.keyboard('{Backspace}{Enter}');
        await settle(o.table);
        expect(o.edits).toEqual([12]);
        expect(o.table.data[0]!.qty).toBe(12);
        expect(message(o.table)).toBeNull();
    });

    it.each([
        ['a half-typed number', '-', null],
        ['a value the validator rejects', '0', 'Zero is not allowed'],
    ])('Tab does not move on from %s: the editor, its text and its message stay', async (_, typed, expected) => {
        const o = await edit('qty', {}, (value) => value !== 0 || 'Zero is not allowed');
        o.input.focus();
        await clearField(o.table, o.input);
        await typeKeys(o.table, typed);
        await userEvent.keyboard('{Tab}');
        await settle(o.table);
        expect(o.edits).toEqual([]);
        expect(o.table.editingCell?.columnKey).toBe('qty');
        if (expected) expect(message(o.table)).toBe(expected);
        else expect(message(o.table)).not.toBeNull();
        expect(openEditor(o.table)).toBe(o.input);
    });

    it.each([['-5', -5], ['-0.5', -0.5], ['1.25', 1.25]])('commits %s typed key by key through its half-typed states, on Enter', async (typed, expected) => {
        const o = await edit('qty');
        o.input.focus();
        await clearField(o.table, o.input);
        await userEvent.keyboard(`${typed}{Enter}`);
        await settle(o.table);
        expect(o.edits).toEqual([expected]);
        expect(o.table.data[0]!.qty).toBe(expected);
    });

    it.each([['a typed number', '15'], ['a half-typed number', '-']])('shows the cell value again when startEditing re-opens the cell being edited, holding %s', async (_, typed) => {
        const o = await edit('qty');
        o.input.focus();
        await clearField(o.table, o.input);
        await typeKeys(o.table, typed);
        o.table.startEditing(o.table.data[0]!, 'qty');
        await settle(o.table);
        const input = openEditor(o.table) as HTMLInputElement;
        expect(input.value).toBe('5');
        expect(input.validity.badInput).toBe(false);
    });

    it('shows the cell value again when startEditing re-opens a text editor', async () => {
        const o = await edit('name');
        o.input.focus();
        await clearField(o.table, o.input);
        await typeKeys(o.table, 'no');
        o.table.startEditing(o.table.data[0]!, 'name');
        await settle(o.table);
        expect((openEditor(o.table) as HTMLInputElement).value).toBe('Ann');
    });

    it('shows the cell value when an edit is cancelled and the cell re-opened before the next render', async () => {
        const o = await edit('qty');
        o.input.focus();
        await clearField(o.table, o.input);
        await typeKeys(o.table, '15');
        o.table.cancelEdit();
        o.table.startEditing(o.table.data[0]!, 'qty');
        await settle(o.table);
        expect((openEditor(o.table) as HTMLInputElement).value).toBe('5');
    });

    it('leaves the typed text alone when the field is double-clicked to select a word', async () => {
        const o = await edit('qty');
        o.input.focus();
        await clearField(o.table, o.input);
        await typeKeys(o.table, '15');
        await mouseDblClick(o.input);
        await settle(o.table);
        await userEvent.keyboard('{Enter}');
        await settle(o.table);
        expect(o.edits).toEqual([15]);
        expect(o.table.data[0]!.qty).toBe(15);
    });

    it('keeps the editor open on a rejected select option, shows the reason and the option that was picked', async () => {
        const o = await edit('tier');
        await pointerPick(o.select, 'Premium');
        await settle(o.table);
        expect(message(o.table)).toBe('Premium is full');
        expect(o.select.selectedOptions[0]?.textContent?.trim()).toBe('Premium');
        expect(o.select.getAttribute('aria-invalid')).toBe('true');
        expect(o.table.data[0]!.tier).toBe(1);
        expect(o.errors).toEqual(['Premium is full']);
    });

    it('keeps what is typed when the render of a key lands one key late, after the decimal point', async () => {
        const o = await edit('qty');
        o.input.focus();
        await clearField(o.table, o.input);
        // Lit renders from the draft the input event already wrote, so a render cannot lag a key; one forced after "1." must not rewrite the field.
        await userEvent.keyboard('1.');
        o.table.requestRender();
        await settle(o.table);
        await userEvent.keyboard('25{Enter}');
        await settle(o.table);
        expect(o.edits).toEqual([1.25]);
        expect(o.table.data[0]!.qty).toBe(1.25);
    });

    it('drops the validation message once the text is no longer the value it described', async () => {
        const o = await edit('qty', {}, (value) => value !== 0 || 'Zero is not allowed');
        o.input.focus();
        await clearField(o.table, o.input);
        await typeKeys(o.table, '0');
        await userEvent.keyboard('{Enter}');
        await settle(o.table);
        expect(o.errors).toEqual(['Zero is not allowed']);
        expect(message(o.table)).toBe('Zero is not allowed');
        await userEvent.keyboard('-');
        expect(o.input.validity.badInput).toBe(true);
        await settle(o.table);
        expect(message(o.table)).toBeNull();
    });

    it('undoes a committed number back to the number it was', async () => {
        const o = await edit('qty');
        o.input.focus();
        await clearField(o.table, o.input);
        await typeKeys(o.table, '12');
        await userEvent.keyboard('{Enter}');
        await settle(o.table);
        expect(o.table.data[0]!.qty).toBe(12);
        o.table.undoEdit();
        await settle(o.table);
        expect(o.table.data[0]!.qty).toBe(5);
    });
});
