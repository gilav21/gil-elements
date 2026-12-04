/** The export addon against a fake host (no DOM): the Angular export spec's cases plus the wave 7 additions (spec B.4). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readZip } from '../../../file-viewer/parsers/zip-reader.js';
import { stubDownload, type DownloadStub } from '../../data-table-addon-fixtures.js';
import type { DataTableAddonHost } from '../../data-table-addon-kit.js';
import type { QueryService, SelectionService } from '../../data-table-providers.js';
import type { ColumnDef, DataTableExportOptions, DataTableExportQuery } from '../../data-table.types.js';
import { XLSX_MAX_ROWS } from '../../../shared/xlsx.js';
import { EXPORT_CHUNK_ROWS, exportAddon, exportFilename, REVOKE_DELAY_MS, typedCell, type ExportApi, type ExportOptions } from './export.js';
import type { ExportLocale } from './export-locale.js';

interface Row {
    id: string;
    name: string;
    score: number | string;
    when?: unknown;
}

const COLUMNS: ColumnDef<Row>[] = [
    { accessorKey: 'id', header: 'ID' },
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'score', header: 'Score' },
];
const HIDDEN: ColumnDef<Row> = { accessorKey: 'when', header: 'When' };
const QUERY: DataTableExportQuery = { globalFilter: 'Alice', columnFilters: { name: 'Bob' }, sort: { column: 'score', direction: 'desc' }, sortStates: [] };

/** What the fake query serves: `tree` is `flatTree()` (empty outside tree mode). */
interface State {
    sorted: Row[];
    raw: Row[];
    page: Row[];
    columns: ColumnDef<Row>[];
    tree: Row[];
    /** `flatTree({ unfiltered: true })`. */
    rawTree: Row[];
}

/** A query service that draws `COLUMNS` (plus the hidden column with `onlyVisible: false`) the way the core does: `cell()` or the stringified value. */
function fakeQuery(state: State) {
    const calls: { options: DataTableExportOptions; rows: number }[] = [];
    const exportColumns = (options: DataTableExportOptions = {}) => (options.onlyVisible === false ? [...state.columns, HIDDEN] : state.columns);
    const value = (row: Row, key: string | keyof Row): unknown => (row as unknown as Record<string, unknown>)[String(key)];
    const query = {
        sortedData: () => state.sorted,
        flatTree: (options?: { unfiltered?: boolean }) => (options?.unfiltered ? state.rawTree : state.tree),
        rawRows: () => state.raw,
        renderedRows: () => state.page,
        rowId: (row: Row) => row.id,
        exportQuery: () => QUERY,
        cellValue: value,
        exportColumns,
        exportData: (options: DataTableExportOptions = {}, rows?: readonly Row[], given?: readonly ColumnDef<Row>[]) => {
            const columns = given ?? exportColumns(options);
            calls.push({ options, rows: rows?.length ?? -1 });
            const body = (rows ?? state.sorted).map((row) => columns.map((c) => (c.cell ? c.cell(row) : String(value(row, c.accessorKey) ?? ''))));
            return options.includeHeaders === false ? body : [columns.map((c) => c.header), ...body];
        },
    };
    return { query: query as unknown as QueryService<Row>, calls };
}

interface Setup {
    api: ExportApi<Row>;
    busy: (string | null)[];
    announced: string[];
    events: [string, unknown][];
    calls: { options: DataTableExportOptions; rows: number }[];
    state: State;
    selected: Set<string>;
    teardown: () => void;
}

function setup(options?: ExportOptions<Row> | false, localeCode = 'en', root: object = {}): Setup {
    const rows: Row[] = [{ id: '1', name: 'Alice', score: 30 }];
    const state: State = { sorted: rows, raw: rows, page: rows, columns: COLUMNS, tree: [], rawTree: [] };
    const { query, calls } = fakeQuery(state);
    const selected = new Set<string>();
    const selection = { isSelected: (id: string) => selected.has(id) } as unknown as SelectionService<Row>;
    const busy: (string | null)[] = [];
    const announced: string[] = [];
    const events: [string, unknown][] = [];
    let api: ExportApi<Row> | undefined;
    let live = true; // as the addon kit's host: after the teardown it provides no service
    const host = {
        root: root as HTMLElement,
        resolvedLocale: { code: localeCode },
        emit: (name: string, detail: unknown) => events.push([name, detail]),
        announce: (message: string) => announced.push(message),
        setBusy: (label: string | null) => busy.push(label),
        expose: (a: object) => (api = a as ExportApi<Row>),
        provider: (key: string) => (!live ? undefined : key === 'query' ? query : key === 'selection' ? selection : undefined),
    } as unknown as DataTableAddonHost<Row>;
    const stop = (exportAddon.setup(host as DataTableAddonHost, options) ?? (() => undefined)) as () => void;
    const teardown = (): void => {
        stop();
        live = false;
    };
    return { api: api as ExportApi<Row>, busy, announced, events, calls, state, selected, teardown };
}

/** A minimal `document` whose anchors record their click into the download stub's list (the stub patches `HTMLAnchorElement` only where it exists). */
function fakeDocument(stub: DownloadStub) {
    const body: { removed: boolean }[] = [];
    const doc = {
        body: { append: (a: { removed: boolean }) => body.push(a) },
        createElement: () => {
            const a = {
                href: '',
                download: '',
                style: {} as Record<string, string>,
                removed: false,
                click() {
                    stub.downloads.push({ name: a.download, href: a.href, blob: undefined });
                },
                remove() {
                    a.removed = true;
                },
            };
            return a;
        },
    };
    return { doc, body };
}

let stub: DownloadStub;
let blobs: Blob[];
let anchors: { removed: boolean }[];

beforeEach(() => {
    stub = stubDownload();
    blobs = [];
    const create = URL.createObjectURL;
    URL.createObjectURL = (object: Blob | MediaSource) => (blobs.push(object as Blob), create(object));
    const { doc, body } = fakeDocument(stub);
    anchors = body;
    vi.stubGlobal('document', doc);
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    stub.restore();
});

const text = async (blob: Blob | undefined): Promise<string> => new TextDecoder('utf-8', { ignoreBOM: true }).decode(await (blob as Blob).arrayBuffer());
const sheetXml = (bytes: Uint8Array): string => new TextDecoder().decode(readZip(bytes).get('xl/worksheets/sheet1.xml'));

describe('export addon: Angular parity', () => {
    it('exportToCsv downloads a BOM-prefixed CSV that quotes commas, quotes and newlines (Angular spec 208)', async () => {
        const t = setup();
        t.state.sorted = [
            { id: '1', name: 'Smith, John', score: 1 },
            { id: '2', name: 'She said "hi"', score: 2 },
            { id: '3', name: '12 Main St\nSpringfield', score: 3 },
            { id: '4', name: 'Plain', score: 4 },
        ];
        await t.api.exportToCsv('myfile');
        expect(stub.downloads.map((d) => d.name)).toEqual(['myfile.csv']);
        expect(blobs[0]?.type).toBe('text/csv;charset=utf-8;');
        expect(await text(blobs[0])).toBe('﻿ID,Name,Score\r\n1,"Smith, John",1\r\n2,"She said ""hi""",2\r\n3,"12 Main St\nSpringfield",3\r\n4,Plain,4');
        expect(t.busy.at(-1)).toBeNull();
    });

    it('quotes cells a spreadsheet would run as formulas, but keeps plain numbers numeric (Angular spec 229)', async () => {
        const t = setup();
        t.state.sorted = [
            { id: '1', name: '=HYPERLINK("http://evil.example","click")', score: -12 },
            { id: '2', name: '@SUM(A1:A2)', score: 3 },
            { id: '3', name: '+cmd', score: 4 },
            { id: '4', name: '\tindented', score: 5 },
            { id: '-5', name: "'=already quoted", score: 6 },
        ];
        await t.api.exportToCsv();
        expect(await text(blobs[0])).toBe(
            '﻿ID,Name,Score\r\n' +
                '1,"\'=HYPERLINK(""http://evil.example"",""click"")",-12\r\n' +
                "2,'@SUM(A1:A2),3\r\n" +
                "3,'+cmd,4\r\n" +
                "4,'\tindented,5\r\n" +
                "-5,''=already quoted,6",
        );
        expect(stub.downloads[0]?.name).toBe('export.csv');
    });

    it('shows the localised busy label during export, then clears it (Angular spec 252)', async () => {
        const t = setup();
        await t.api.exportToCsv();
        expect(t.busy).toEqual(['Exporting…', null]);
    });

    it('exports the provider rows instead of the table rows, handing it the query (Angular spec 260)', async () => {
        const provider = vi.fn(async (_query: DataTableExportQuery) => [{ id: '99', name: 'Provided', score: 0 }]);
        const t = setup({ provider });
        await t.api.exportToCsv();
        expect(provider.mock.calls[0]?.[0]).toEqual(QUERY);
        const csv = await text(blobs[0]);
        expect(csv).toBe('﻿ID,Name,Score\r\n99,Provided,0');
        expect(csv).not.toContain('Alice');
    });

    it('forwards the query to a server-side provider on Excel export (Angular spec 279), and a per-call provider wins', async () => {
        const fromOptions = vi.fn(async () => []);
        const perCall = vi.fn(async () => []);
        const t = setup({ provider: fromOptions });
        await t.api.exportToExcel('server-all', { provider: perCall });
        expect(perCall).toHaveBeenCalledTimes(1);
        expect((perCall.mock.calls[0] as unknown[])[0]).toEqual(QUERY);
        expect(fromOptions).not.toHaveBeenCalled();
    });

    it('exportToExcel downloads an .xlsx zip and clears busy (Angular spec 305)', async () => {
        const t = setup();
        await t.api.exportToExcel('sheet');
        expect(stub.downloads.map((d) => d.name)).toEqual(['sheet.xlsx']);
        expect(blobs[0]?.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        const bytes = new Uint8Array(await (blobs[0] as Blob).arrayBuffer());
        expect(String.fromCodePoint(bytes[0] as number, bytes[1] as number)).toBe('PK');
        expect(sheetXml(bytes)).toContain('<c r="A1" t="s" s="1">');
        expect(t.busy).toEqual(['Exporting…', null]);
    });

    it('takes the rows as the second argument, as Angular customData', async () => {
        const t = setup();
        await t.api.exportToCsv('x', [{ id: '7', name: 'Given', score: 1 }]);
        expect(await text(blobs[0])).toBe('﻿ID,Name,Score\r\n7,Given,1');
        // toCsv and toXlsx take a plain array the same way (review 12)
        expect(await t.api.toCsv([{ id: '8', name: 'Also', score: 2 }])).toBe('ID,Name,Score\r\n8,Also,2');
        expect(sheetXml(await t.api.toXlsx([{ id: '8', name: 'Also', score: 2 }])).split('<row ')).toHaveLength(3);
    });
});

describe('export addon: rows, columns and data', () => {
    const A: Row = { id: 'a', name: 'A', score: 1 };
    const B: Row = { id: 'b', name: 'B', score: 2 };
    const C: Row = { id: 'c', name: 'C', score: 3 };

    it('picks the rows by scope: filtered (default), all, selected (in filtered order, hidden selected rows left out), page', async () => {
        const t = setup();
        Object.assign(t.state, { sorted: [C, A], raw: [A, B, C], page: [C] });
        t.selected.add('a').add('b').add('c');
        expect(await t.api.toCsv()).toBe('ID,Name,Score\r\nc,C,3\r\na,A,1');
        expect(await t.api.toCsv({ scope: 'all' })).toBe('ID,Name,Score\r\na,A,1\r\nb,B,2\r\nc,C,3');
        t.selected.delete('c');
        expect(await t.api.toCsv({ scope: 'selected' })).toBe('ID,Name,Score\r\na,A,1');
        expect(await t.api.toCsv({ scope: 'page' })).toBe('ID,Name,Score\r\nc,C,3');
    });

    it("includes hidden columns with columns: 'all' and leaves the header out with includeHeaders: false", async () => {
        const t = setup();
        t.state.sorted = [{ ...A, when: 'x' }];
        expect(await t.api.toCsv({ columns: 'all' })).toBe('ID,Name,Score,When\r\na,A,1,x');
        expect(await t.api.toCsv({ includeHeaders: false })).toBe('a,A,1');
    });

    it('builds the grid in chunks of rows, yielding between them', async () => {
        const t = setup();
        t.state.sorted = Array.from({ length: EXPORT_CHUNK_ROWS * 2 + 1 }, (_, i) => ({ id: `r${i}`, name: 'n', score: i }));
        const csv = await t.api.toCsv();
        expect(csv.split('\r\n')).toHaveLength(EXPORT_CHUNK_ROWS * 2 + 2);
        expect(t.calls.map((c) => c.rows)).toEqual([0, EXPORT_CHUNK_ROWS, EXPORT_CHUNK_ROWS, 1]);
        // The downloaded file, written in parts (review 9), is the same text with the BOM.
        await t.api.exportToCsv('big');
        expect(await text(blobs.at(-1))).toBe(`﻿${csv}`);
    });

    it('yields between chunks through a message task, not a timer a hidden tab would throttle (review 7)', async () => {
        const t = setup();
        t.state.sorted = Array.from({ length: EXPORT_CHUNK_ROWS * 2 + 1 }, (_, i) => ({ id: `r${i}`, name: 'n', score: i }));
        const timer = vi.spyOn(globalThis, 'setTimeout');
        const post = vi.spyOn(MessagePort.prototype, 'postMessage');
        try {
            await t.api.toCsv();
            expect(timer).not.toHaveBeenCalled();
            expect(post).toHaveBeenCalledTimes(3); // before each of the three chunks, the first too (review 8)
        } finally {
            timer.mockRestore();
            post.mockRestore();
        }
    });

    it('keeps the columns of the start for the whole export when a column is hidden during a chunked export (review)', async () => {
        const t = setup();
        t.state.sorted = Array.from({ length: EXPORT_CHUNK_ROWS * 2 }, (_, i) => ({ id: `r${i}`, name: 'n', score: i }));
        // 'score' is hidden while the export runs: right after the first chunk is built, before the second.
        const push = t.calls.push.bind(t.calls);
        let hidden = 0;
        t.calls.push = (...items) => {
            if (items[0]?.rows === EXPORT_CHUNK_ROWS && t.state.columns === COLUMNS) {
                t.state.columns = COLUMNS.slice(0, 2);
                hidden++;
            }
            return push(...items);
        };
        const hideDuring = async <R>(run: () => Promise<R>): Promise<R> => {
            t.state.columns = COLUMNS;
            const before = hidden;
            const result = await run();
            expect(hidden).toBe(before + 1); // the column went away mid-export
            return result;
        };
        const sheet = new TextDecoder().decode(readZip(await hideDuring(() => t.api.toXlsx({ typedCells: true }))).get('xl/worksheets/sheet1.xml'));
        const rows = sheet.split('<row ').slice(1);
        expect(rows).toHaveLength(EXPORT_CHUNK_ROWS * 2 + 1);
        for (const row of rows) expect(row.match(/<c r="[A-Z]+/g)).toEqual(['<c r="A', '<c r="B', '<c r="C']);
        const csv = await hideDuring(() => t.api.toCsv());
        expect(new Set(csv.split('\r\n').map((line) => line.split(',').length))).toEqual(new Set([3]));
        expect(csv.split('\r\n').at(-1)).toBe(`r${EXPORT_CHUNK_ROWS * 2 - 1},n,${EXPORT_CHUNK_ROWS * 2 - 1}`);
    });

    it('toCsv returns the text without the BOM, toXlsx the workbook bytes, neither downloads', async () => {
        const t = setup();
        expect(await t.api.toCsv()).toBe('ID,Name,Score\r\n1,Alice,30');
        const bytes = await t.api.toXlsx({ sheetName: 'People' });
        expect(new TextDecoder().decode(readZip(bytes).get('xl/workbook.xml'))).toContain('name="People"');
        expect(stub.downloads).toEqual([]);
        expect(t.busy).toEqual(['Exporting…', null, 'Exporting…', null]);
    });

    it('writes typed cells for columns without cell() only with typedCells, ISO date strings as dates', async () => {
        const t = setup();
        t.state.columns = [...COLUMNS, { accessorKey: 'when', header: 'When' }, { accessorKey: 'score', header: 'Formatted', cell: (r) => `#${r.score}` }];
        t.state.sorted = [{ id: '007', name: 'N', score: 12.5, when: '2024-02-29' }];
        const typed = sheetXml(await t.api.toXlsx({ typedCells: true }));
        expect(typed).toContain('<c r="A2" t="s">'); // '007' stays text
        expect(typed).toContain('<c r="C2" t="n"><v>12.5</v></c>');
        expect(typed).toContain('<c r="D2" s="2"><v>45351</v></c>');
        expect(typed).toContain('<c r="E2" t="s">'); // a cell() column stays its text
        const plain = sheetXml(await t.api.toXlsx());
        expect(plain).toContain('<c r="C2" t="s">');
        expect(plain).not.toContain('t="n"');
    });

    it('typedCell keeps finite numbers, booleans, valid dates and ISO date strings, and nothing else', () => {
        expect(typedCell(3)).toBe(3);
        expect(typedCell(Number.NaN)).toBeUndefined();
        expect(typedCell(false)).toBe(false);
        expect(typedCell(new Date(Number.NaN))).toBeUndefined();
        expect(typedCell('2024-02-30')).toBeUndefined();
        expect(typedCell('2023-02-30T10:00')).toBeUndefined(); // the same rollover check as a date-only string (review)
        expect(typedCell('2023-02-28T10:00')).toBeInstanceOf(Date);
        expect((typedCell('2024-02-29') as Date).getDate()).toBe(29);
        expect(typedCell('2024-02-29T10:00:00Z')).toBeInstanceOf(Date);
        expect(typedCell('12')).toBeUndefined();
        // A date Excel cannot show keeps the exported text, never a 1900s date or a UTC timestamp (export review 4 and 5).
        expect(typedCell('0050-06-15')).toBeUndefined();
        expect(typedCell('1850-06-01')).toBeUndefined();
        expect(typedCell('1900-02-28')).toBeUndefined();
        expect((typedCell('1900-03-01') as Date).getFullYear()).toBe(1900);
        expect((typedCell('9999-12-31') as Date).getFullYear()).toBe(9999);
        expect(typedCell(new Date(1850, 5, 1))).toBeUndefined();
        const late = new Date(2000, 0, 1);
        late.setFullYear(10_000);
        expect(typedCell(late)).toBeUndefined();
        // A number Excel would change keeps its text: over 15 integer digits, or above Excel's largest (review 8).
        expect(typedCell(1234567890123456)).toBeUndefined();
        expect(typedCell(-1234567890123456)).toBeUndefined();
        expect(typedCell(123456789012345)).toBe(123456789012345);
        expect(typedCell(1.5e308)).toBeUndefined();
        expect(typedCell(1e21)).toBe(1e21);
        expect(typedCell(1200)).toBe(1200);
        expect(typedCell(0.1 + 0.2)).toBe(0.1 + 0.2); // a fraction's float noise may go
        expect(typedCell(null)).toBeUndefined();
    });

    it('keeps the text of a date-only string whose local midnight a DST change skips, not a date at 01:00 (export review 5)', () => {
        const tz = process.env.TZ;
        process.env.TZ = 'America/Sao_Paulo'; // DST began at midnight on 2018-11-04
        try {
            expect(new Date(2018, 10, 4).getHours()).toBe(1); // the zone took effect
            expect(typedCell('2018-11-04')).toBeUndefined();
            expect((typedCell('2018-11-05') as Date).getHours()).toBe(0);
            process.env.TZ = 'America/New_York'; // 02:00-03:00 did not exist on 2023-03-12 (review 6)
            expect(typedCell('2023-03-12T02:30')).toBeUndefined();
            expect((typedCell('2023-03-12T03:30') as Date).getHours()).toBe(3);
            expect(typedCell('2023-03-12T02:30Z')).toBeInstanceOf(Date); // an instant with an offset is no wall-clock text
        } finally {
            if (tz === undefined) delete process.env.TZ;
            else process.env.TZ = tz;
        }
    });

    it('refuses an XLSX bigger than Excel opens before building any cell (review 6)', async () => {
        const t = setup();
        const tooMany = new Array<Row>(XLSX_MAX_ROWS); // sparse; + the header row = one too many
        await expect(t.api.toXlsx({ rows: tooMany })).rejects.toBeInstanceOf(RangeError);
        await expect(t.api.exportToExcel('big', { rows: tooMany })).rejects.toBeInstanceOf(RangeError);
        expect(t.calls).toEqual([]);
        expect(t.events.map(([name]) => name)).toEqual(['export-error']);
        expect(t.busy).toEqual(['Exporting…', null, 'Exporting…', null]);
    });

    it('bolds no row without a header, and none with boldHeader: false', async () => {
        const t = setup();
        expect(sheetXml(await t.api.toXlsx({ includeHeaders: false }))).not.toContain('s="1"');
        expect(sheetXml(await t.api.toXlsx({ boldHeader: false }))).not.toContain('s="1"');
    });
});

describe('export addon: download, signals and lifecycle', () => {
    it('makes predictable file names', () => {
        expect(exportFilename(undefined, 'csv')).toBe('export.csv');
        expect(exportFilename('  ', 'xlsx')).toBe('export.xlsx');
        expect(exportFilename('report.CSV', 'csv')).toBe('report.CSV');
        expect(exportFilename('a/b\\c:d*e?f"g<h>i|j\u0001k', 'csv')).toBe('a_b_c_d_e_f_g_h_i_j_k.csv');
        expect(exportFilename('report.csv', 'xlsx')).toBe('report.csv.xlsx');
    });

    it('uses the option filename when a call gives none', async () => {
        const t = setup({ filename: 'people' });
        await t.api.exportToCsv();
        expect(stub.downloads[0]?.name).toBe('people.csv');
    });

    it('revokes the object URL and removes the anchor only after a delay (Angular revokes at once, B1)', async () => {
        vi.useFakeTimers();
        const t = setup();
        await t.api.exportToCsv();
        expect(stub.downloads).toHaveLength(1);
        expect(stub.revoked).toEqual([]);
        expect(anchors[0]?.removed).toBe(false);
        vi.advanceTimersByTime(REVOKE_DELAY_MS);
        expect(stub.revoked).toEqual([stub.created[0]]);
        expect(anchors[0]?.removed).toBe(true);
    });

    it('announces success and emits export-complete with format, file name, rows and bytes', async () => {
        const t = setup();
        await t.api.exportToCsv('f');
        expect(t.announced).toEqual(['Export complete']);
        expect(t.events).toEqual([['export-complete', { format: 'csv', filename: 'f.csv', rows: 1, bytes: blobs[0]?.size }]]);
    });

    it('on a provider rejection emits export-error, announces the failure, clears busy and rejects', async () => {
        const error = new Error('server down');
        const t = setup({ provider: () => Promise.reject(error) });
        await expect(t.api.exportToExcel()).rejects.toBe(error);
        expect(t.events).toEqual([['export-error', { format: 'xlsx', error }]]);
        expect(t.announced).toEqual(['Export failed']);
        expect(t.busy).toEqual(['Exporting…', null]);
        expect(stub.downloads).toEqual([]);
    });

    it('runs concurrent calls of the same method independently, each with its own rows and file (review)', async () => {
        const t = setup();
        const [a, b] = await Promise.all([t.api.toCsv({ rows: [{ id: 'a', name: 'A', score: 1 }] }), t.api.toCsv({ rows: [{ id: 'b', name: 'B', score: 2 }] })]);
        expect(a).toBe('ID,Name,Score\r\na,A,1');
        expect(b).toBe('ID,Name,Score\r\nb,B,2');
        await Promise.all([t.api.exportToCsv('one'), t.api.exportToCsv('two')]);
        expect(stub.downloads.map((d) => d.name)).toEqual(['one.csv', 'two.csv']);
        expect(t.busy.at(-1)).toBeNull();
    });

    it('keeps the busy overlay until the last of two concurrent exports ends', async () => {
        let release!: (rows: Row[]) => void;
        const t = setup();
        const slow = t.api.exportToCsv('slow', { provider: () => new Promise<Row[]>((resolve) => (release = resolve)) });
        await t.api.exportToExcel('fast');
        expect(t.busy).toEqual(['Exporting…']);
        release([]);
        await slow;
        expect(t.busy).toEqual(['Exporting…', null]);
    });

    it('an aborted signal clears busy, downloads nothing, rejects with its reason, and reports no error', async () => {
        const t = setup();
        const controller = new AbortController();
        const pending = t.api.exportToCsv('x', { signal: controller.signal, provider: async () => (controller.abort('stop'), []) });
        await expect(pending).rejects.toBe('stop');
        expect(stub.downloads).toEqual([]);
        expect(t.busy).toEqual(['Exporting…', null]);
        expect(t.events).toEqual([]);
        expect(t.announced).toEqual([]);
        await expect(t.api.toCsv({ signal: AbortSignal.abort() })).rejects.toMatchObject({ name: 'AbortError' });
    });

    it('rejects at once when aborted during a pending provider, clears busy, and hands the provider the signal (review)', async () => {
        const seen: (AbortSignal | undefined)[] = [];
        const t = setup({ provider: (_query, signal) => (seen.push(signal), new Promise<Row[]>(() => undefined)) }); // never settles
        const controller = new AbortController();
        const pending = t.api.exportToCsv('x', { signal: controller.signal });
        await Promise.resolve();
        expect(t.busy).toEqual(['Exporting…']);
        controller.abort('stop');
        await expect(pending).rejects.toBe('stop');
        expect(seen).toHaveLength(1);
        expect(seen[0]?.aborted).toBe(true); // the provider's signal follows the request's
        expect(seen[0]?.reason).toBe('stop');
        expect(t.busy).toEqual(['Exporting…', null]);
        expect(stub.downloads).toEqual([]);
    });

    it('downloads nothing without a data row and says so, header or not (review)', async () => {
        const t = setup();
        t.state.sorted = [];
        await t.api.exportToCsv('x', { includeHeaders: false });
        await t.api.exportToExcel('y'); // header only
        await t.api.exportToCsv('z');
        expect(stub.downloads).toEqual([]);
        expect(t.announced).toEqual(['Nothing to export', 'Nothing to export', 'Nothing to export']);
        expect(t.events).toEqual([]);
    });

    it("exports the table's selected rows and page with a provider set, never calling it for those scopes (final review)", async () => {
        const provider = vi.fn(async () => [{ id: 'srv', name: 'Server', score: 9 }]);
        const t = setup({ provider });
        t.state.sorted = [{ id: 'a', name: 'A', score: 1 }, { id: 'b', name: 'B', score: 2 }];
        t.state.page = [{ id: 'b', name: 'B', score: 2 }];
        t.selected.add('a');
        expect(await t.api.toCsv({ scope: 'selected' })).toBe('ID,Name,Score\r\na,A,1');
        expect(await t.api.toCsv({ scope: 'page' })).toBe('ID,Name,Score\r\nb,B,2');
        expect(provider).not.toHaveBeenCalled();
        expect(await t.api.toCsv()).toBe('ID,Name,Score\r\nsrv,Server,9'); // 'filtered' still asks the provider
    });

    it('downloads nothing when every column is hidden, and says so (final review)', async () => {
        const t = setup();
        t.state.columns = [];
        await t.api.exportToCsv('x');
        await t.api.exportToExcel('y', { includeHeaders: false });
        expect(stub.downloads).toEqual([]);
        expect(t.announced).toEqual(['Nothing to export', 'Nothing to export']);
        expect(t.events).toEqual([]);
    });

    it('falls back to the option filename for an empty-string name (review)', async () => {
        const t = setup({ filename: 'people' });
        await t.api.exportToCsv('');
        expect(stub.downloads[0]?.name).toBe('people.csv');
    });

    it("exports every node of a tree table with 'filtered', and only the selected nodes of it with 'selected' (review)", async () => {
        const t = setup();
        const parents = ['p1', 'p2', 'p3'].map((id) => ({ id, name: id, score: 0 }));
        const children = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, name: `c${i}`, score: i }));
        t.state.sorted = parents; // the top-level rows only, as sortedData() is in tree mode
        t.state.tree = [parents[0] as Row, ...children.slice(0, 4), parents[1] as Row, ...children.slice(4, 7), parents[2] as Row, ...children.slice(7)];
        expect((await t.api.toCsv()).split('\r\n').slice(1).map((line) => line.split(',')[0])).toEqual(t.state.tree.map((r) => r.id));
        t.selected.add('c1').add('c8');
        expect(await t.api.toCsv({ scope: 'selected' })).toBe('ID,Name,Score\r\nc1,c1,1\r\nc8,c8,8');
    });

    it("exports the whole unfiltered tree with 'all' in a tree table (final review)", async () => {
        const t = setup();
        const node = (id: string): Row => ({ id, name: id, score: 0 });
        t.state.raw = [node('p1'), node('p2'), node('p3')]; // the top-level rows only, as `data` is
        t.state.rawTree = ['p1', 'a', 'b', 'c', 'p2', 'd', 'e', 'f', 'p3', 'g', 'h', 'i'].map(node);
        t.state.tree = [node('p1'), node('a')]; // a filter keeps fewer
        const ids = async (scope: 'all' | 'filtered'): Promise<string[]> => (await t.api.toCsv({ scope })).split('\r\n').slice(1).map((line) => line.split(',')[0] as string);
        expect(await ids('all')).toEqual(t.state.rawTree.map((r) => r.id));
        expect(await ids('filtered')).toEqual(['p1', 'a']);
    });

    it("hands the provider the sort and no filter for scope 'all', the filters for 'filtered' (export review 4)", async () => {
        const provider = vi.fn(async (_query: DataTableExportQuery) => [] as Row[]);
        const t = setup({ provider });
        await t.api.toCsv({ scope: 'all' });
        await t.api.toCsv({ scope: 'filtered' });
        expect(provider.mock.calls.map((call) => call[0])).toEqual([{ ...QUERY, globalFilter: '', columnFilters: {}, advancedFilter: null }, QUERY]);
    });

    it('ends an export waiting on a provider that never settles when the table is torn down, and aborts the signal it gave (export review 4 and 6)', async () => {
        const seen: (AbortSignal | undefined)[] = [];
        const t = setup({ provider: (_query, signal) => (seen.push(signal), new Promise<Row[]>(() => undefined)) });
        const pending = t.api.exportToCsv(); // no request signal: the provider still gets one
        await Promise.resolve();
        expect(seen[0]?.aborted).toBe(false);
        t.teardown();
        await expect(pending).resolves.toBeUndefined();
        expect(seen[0]?.aborted).toBe(true);
        expect(t.busy).toEqual(['Exporting…', null]);
        expect(stub.downloads).toEqual([]);
        expect(t.events).toEqual([]);
    });

    it('a download running at teardown downloads nothing and resolves (no unhandled rejection); toCsv rejects (review 9)', async () => {
        let release!: (rows: Row[]) => void;
        const t = setup({ provider: () => new Promise<Row[]>((resolve) => (release = resolve)) });
        const pending = t.api.exportToCsv();
        const csv = t.api.toCsv();
        t.teardown();
        release([]);
        await expect(pending).resolves.toBeUndefined();
        await expect(csv).rejects.toMatchObject({ name: 'AbortError' });
        expect(stub.downloads).toEqual([]);
        expect(t.events).toEqual([]);
        expect(t.announced).toEqual([]);
    });

    it('finishes a running export when the addon restarts while the table stays connected (changed options), file included (review 10)', async () => {
        let release!: (rows: Row[]) => void;
        const seen: (AbortSignal | undefined)[] = [];
        const t = setup({ provider: (_query, signal) => (seen.push(signal), new Promise<Row[]>((resolve) => (release = resolve))) }, 'en', { isConnected: true });
        const pending = t.api.exportToCsv('kept');
        await Promise.resolve();
        t.teardown();
        expect(seen[0]?.aborted).toBe(false);
        release([{ id: '9', name: 'Late', score: 1 }]);
        await expect(pending).resolves.toBeUndefined();
        expect(stub.downloads.map((d) => d.name)).toEqual(['kept.csv']);
        expect(await text(blobs.at(-1))).toBe('﻿ID,Name,Score\r\n9,Late,1');
    });

    it('finishes a running export when the table is moved in the DOM (disconnected and reconnected in one task) (review 11)', async () => {
        let release!: (rows: Row[]) => void;
        const root = { isConnected: true };
        const t = setup({ provider: () => new Promise<Row[]>((resolve) => (release = resolve)) }, 'en', root);
        const pending = t.api.exportToCsv('moved');
        await Promise.resolve();
        root.isConnected = false; // disconnectedCallback: the addons stop
        t.teardown();
        root.isConnected = true; // appended elsewhere in the same task
        await Promise.resolve();
        release([{ id: '9', name: 'Late', score: 1 }]);
        await expect(pending).resolves.toBeUndefined();
        expect(stub.downloads.map((d) => d.name)).toEqual(['moved.csv']);
    });

    it('ends an export kept by a restart once the table is removed later, even while its provider hangs (review 11)', async () => {
        vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
        const seen: (AbortSignal | undefined)[] = [];
        const root = { isConnected: true };
        const t = setup({ provider: (_query, signal) => (seen.push(signal), new Promise<Row[]>(() => undefined)) }, 'en', root);
        const pending = t.api.exportToCsv();
        await Promise.resolve();
        t.teardown(); // an options restart: the table stays
        await Promise.resolve();
        expect(seen[0]?.aborted).toBe(false);
        root.isConnected = false; // removed later
        vi.advanceTimersByTime(1000);
        expect(seen[0]?.aborted).toBe(true);
        await expect(pending).resolves.toBeUndefined();
        expect(stub.downloads).toEqual([]);
        expect(vi.getTimerCount()).toBe(0); // the watch stopped
    });

    it('rejects a call on the API of a torn-down addon, saying to get it again, whether or not the table stays (review 14)', async () => {
        for (const root of [{}, { isConnected: true }]) {
            const t = setup(undefined, 'en', root);
            t.teardown();
            for (const call of [() => t.api.exportToCsv(), () => t.api.exportToExcel(), () => t.api.toCsv(), () => t.api.toXlsx()]) {
                await expect(call()).rejects.toThrow(/torn-down addon; get `table.addon\("export"\)` again/);
            }
            expect(t.busy).toEqual([]);
            expect(stub.downloads).toEqual([]);
        }
    });

    it('reports a provider that returns no array (a page object) as an export error, not as nothing to export (review 9)', async () => {
        const t = setup({ provider: async () => ({ rows: [], total: 0 }) as unknown as Row[] });
        await expect(t.api.exportToCsv()).rejects.toBeInstanceOf(TypeError);
        expect(t.events.map(([name]) => name)).toEqual(['export-error']);
        expect(t.announced).toEqual(['Export failed']);
    });

    it('does nothing when switched off, and reads its strings from a locale option or the table locale (en fallback)', async () => {
        const off = setup(false);
        expect(off.api).toBeUndefined();
        const custom: ExportLocale = { exporting: 'Busy', exportDone: 'Done', exportFailed: 'Failed', exportEmpty: 'Empty' };
        const t = setup({ locale: custom });
        await t.api.exportToCsv();
        expect(t.busy[0]).toBe('Busy');
        expect(t.announced).toEqual(['Done']);
        const fallback = setup(undefined, 'xx-YY');
        await fallback.api.exportToCsv();
        expect(fallback.busy[0]).toBe('Exporting…');
    });
});
