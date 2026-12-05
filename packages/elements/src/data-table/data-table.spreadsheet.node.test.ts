import { describe, expect, it } from 'vitest';
import { parseClipboardGrid } from './data-table-range.js';
import { cssString, guardSpreadsheetFormula, restoreSpreadsheetText, toClipboardText } from './data-table.spreadsheet.js';

describe('spreadsheet re-exports', () => {
    it('guard and restore are the shared ones', () => {
        expect(guardSpreadsheetFormula('=SUM(A1)')).toBe("'=SUM(A1)");
        expect(restoreSpreadsheetText("'=SUM(A1)")).toBe('=SUM(A1)');
    });
});

describe('toClipboardText', () => {
    it('writes TSV, guards formulas, keeps plain numbers numeric', () => {
        expect(toClipboardText([['=total', '-12'], ['a', '@user']])).toBe("'=total\t-12\na\t'@user");
    });
    it('quotes like Excel so the paste parser reads our own copy back into the same cells (Angular #271)', () => {
        const grid = [['ID', 'Name'], ['4', 'two\nlines\tand "quotes"'], ['5', 'Smith, John']];
        expect(parseClipboardGrid(toClipboardText(grid))).toEqual(grid);
    });
    it('quotes a comma in a one-column copy, so a CSV-looking paste keeps each cell whole (Angular #271)', () => {
        const column = [['Smith, John'], ['Doe, Jane']];
        expect(toClipboardText(column)).toBe('"Smith, John"\n"Doe, Jane"');
        expect(parseClipboardGrid(toClipboardText(column))).toEqual(column);
        expect(parseClipboardGrid(toClipboardText([['Name'], ['Smith, John'], ['Ada']]))).toEqual([['Name'], ['Smith, John'], ['Ada']]);
    });
    it('leaves a single copied cell unquoted: one line is never read as CSV, and a plain-text paste elsewhere shows no quotes', () => {
        expect(toClipboardText([['Smith, John']])).toBe('Smith, John');
        expect(parseClipboardGrid(toClipboardText([['Smith, John']]))).toEqual([['Smith, John']]);
    });
    it('is empty for an empty grid', () => {
        expect(toClipboardText([])).toBe('');
    });
    it('round-trips through the guard for the cases a copied range holds', () => {
        const cells = ['=total', '- item', '@user', '-12', "'plain apostrophe text", "'=x"];
        const copied = toClipboardText([cells]).split('\t');
        expect(copied.map(restoreSpreadsheetText)).toEqual(cells);
        expect(copied[5]).toBe("''=x");
    });
});

describe('cssString', () => {
    it('quotes and escapes quotes, backslashes and line breaks only', () => {
        expect(cssString('plain')).toBe('"plain"');
        expect(cssString('C:\\exports\\"Q1"')).toBe('"C:\\\\exports\\\\\\"Q1\\""');
        expect(cssString('a\nb')).toBe('"a\\a b"');
        expect(cssString('a\rb\fc')).toBe('"a\\d b\\c c"');
    });
});


describe('toClipboardText quoting', () => {
    it('quotes a cell with a tab, line break or quote, so a paste or Excel keeps it in one cell', () => {
        expect(toClipboardText([['a\nb', 'c'], ['x\ty', 'say "hi"']])).toBe('"a\nb"\tc\n"x\ty"\t"say ""hi"""');
    });
});
