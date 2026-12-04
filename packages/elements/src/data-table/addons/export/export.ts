/**
 * The export addon (Angular `uiDtExport`): CSV and XLSX of the table's rows, downloaded or returned. No UI: `table.addon<ExportApi>('export')`
 * reaches it. It imports no core value (only types), so its entry carries the CSV and xlsx writers and nothing of the table.
 */
import { resolveAddonLocale } from '../../../shared/addon-locale.js';
import { CSV_BOM, toCsv } from '../../../shared/csv.js';
import { EXCEL_MAX_NUMBER, generateXlsx, isExcelDate, XLSX_MAX_COLUMNS, XLSX_MAX_ROWS, type XlsxCell } from '../../../shared/xlsx.js';
import type { DataTableAddon, DataTableAddonHost } from '../../data-table-addon-kit.js';
import type { QueryService } from '../../data-table-providers.js';
import type { ColumnDef, DataTableExportQuery } from '../../data-table.types.js';
import { EXPORT_LOCALES, type ExportLocale } from './export-locale.js';

/**
 * Server-side rows: given the current query (filters and sort, no paging), returns every matching row (Angular `ExportDataProvider`). For
 * `scope: 'all'` the query carries no filter (empty `globalFilter` and `columnFilters`, `advancedFilter` null), only the sort. `signal` aborts
 * when the request's signal does or the table is torn down, so a fetch can stop with it; either rejects the export at once whether or not
 * the provider honours it.
 */
export type ExportDataProvider<T> = (query: DataTableExportQuery, signal?: AbortSignal) => Promise<readonly T[]> | readonly T[];

export type ExportFormat = 'csv' | 'xlsx';

/** One export call. */
export interface ExportRequest<T = unknown> {
    /**
     * Which rows, unless `rows` gives them; a provider (call or option) supplies the rows of `'filtered'` and `'all'` only, never of
     * `'selected'` or `'page'`. `'filtered'` (default, Angular) the filtered and sorted rows of every page;
     * `'all'` the unfiltered `data` in data order (a provider still gets the sort: a server has no data order of its own); `'selected'` the filtered and sorted rows that are selected (a selected row a filter hides is not exported;
     * in server mode only the loaded rows can be: a selected row of another page is not);
     * `'page'` the data rows of the page as drawn. Tree and grouped tables export flat rows (no indentation, no group rows; a grouped table in
     * sort order, as Angular, not group by group); in a tree table
     * `'filtered'` and `'selected'` walk the whole filtered tree, children included, whatever is collapsed or paged, and `'all'` the whole
     * unfiltered tree in data order.
     */
    scope?: 'filtered' | 'all' | 'selected' | 'page';
    /** `'visible'` (default) the drawn data columns in drawn order; `'all'` every data column as defined, hidden ones included. */
    columns?: 'visible' | 'all';
    /** Write the header row. Default true. */
    includeHeaders?: boolean;
    /** These rows instead of the table's (Angular `customData`). */
    rows?: readonly T[];
    /** Server-side rows for this call; wins over the addon option's provider. Used for the `'filtered'` and `'all'` scopes only: `'selected'` and `'page'` always export the table's own rows. */
    provider?: ExportDataProvider<T>;
    /** XLSX: the sheet tab's name (default `Sheet1`), made valid for Excel. */
    sheetName?: string;
    /** XLSX: bold header row. Default true. */
    boldHeader?: boolean;
    /**
     * XLSX: numbers, booleans and dates as typed cells (ISO date strings as dates) for columns without a `cell()` formatter. Default false
     * (parity: every cell is text). A date is written at the exporting machine's local wall-clock time (Excel dates carry no time zone); one
     * Excel cannot show (before 1900-03-01, after 9999-12-31) or a local time that does not exist (a DST gap) keeps its text.
     */
    typedCells?: boolean;
    /** Aborting it stops the export: busy clears, nothing downloads, the promise rejects with the signal's reason. */
    signal?: AbortSignal;
}

/** The addon's options (`addonOptions.export` or `use(exportAddon, options)`). */
export interface ExportOptions<T = unknown> {
    /** Server-side rows for every `'filtered'` / `'all'` call (Angular `exportDataProvider`); `'selected'` and `'page'` export the table's own rows. */
    provider?: ExportDataProvider<T>;
    /** File name without extension when a call gives none. Default `export`. */
    filename?: string;
    /** A locale code of `EXPORT_LOCALES` or a whole dictionary; default the table's locale. */
    locale?: string | ExportLocale;
}

/**
 * What `table.addon<ExportApi>('export')` returns. Concurrent calls run independently; the busy overlay stays while any runs. In server mode
 * (`local-filtering` or `local-pagination` off) without a `provider` (option or per call) or `rows`, an export holds only the rows loaded in
 * the table, as in Angular; the table warns once. Give a provider to fetch every matching row (it receives `exportQuery()`). When the
 * table is removed mid-export, `exportToCsv` / `exportToExcel` resolve without a file and `toCsv` / `toXlsx` reject with an AbortError; an
 * addon restart (changed options) or a DOM move while the table stays lets running exports finish and download their file, without
 * their `export-complete` / `export-error`, announcement or busy overlay (those belonged to the addon that was torn down).
 */
export interface ExportApi<T = unknown> {
    /** Downloads `<filename>.csv` (UTF-8 with BOM, CRLF, formula-guarded cells). The second argument may be the rows, as in Angular. */
    exportToCsv(filename?: string, request?: ExportRequest<T> | readonly T[]): Promise<void>;
    /** Downloads `<filename>.xlsx`. */
    exportToExcel(filename?: string, request?: ExportRequest<T> | readonly T[]): Promise<void>;
    /** The CSV text (no BOM), without downloading. One string: a very large export can pass the engine's string limit, where `exportToCsv` does not. */
    toCsv(request?: ExportRequest<T> | readonly T[]): Promise<string>;
    /** The XLSX bytes, without downloading. */
    toXlsx(request?: ExportRequest<T> | readonly T[]): Promise<Uint8Array>;
}

export interface ExportCompleteDetail {
    format: ExportFormat;
    filename: string;
    rows: number;
    bytes: number;
}

export interface ExportErrorDetail {
    format: ExportFormat;
    error: unknown;
}

declare module '../../data-table-events.js' {
    interface DataTableAddonEvents {
        'export-complete': ExportCompleteDetail;
        'export-error': ExportErrorDetail;
    }
}

export const CSV_MIME = 'text/csv;charset=utf-8;';
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Rows per `exportData` call (and per CSV text part). Before each the export yields to the event loop: input and an abort run, and the
 * busy overlay paints when a frame is due, so building the rows of a large export does not freeze the page. The XLSX file itself is
 * written in one synchronous pass after them, in bytes a piece at a time.
 */
export const EXPORT_CHUNK_ROWS = 5000;

/** How long the object URL lives after the click: revoking it at once cancels the download in Safari and some Firefox builds (Angular B1). */
export const REVOKE_DELAY_MS = 4000;

/** `name` (or `export`) made a predictable file name: path, reserved and control characters become `_`, and the extension is added once. */
export function exportFilename(name: string | undefined, extension: ExportFormat): string {
    const base = (name?.trim() || 'export').replace(/[/\\:*?"<>|\u0000-\u001F\u007F]/g, '_');
    return base.toLowerCase().endsWith(`.${extension}`) ? base : `${base}.${extension}`;
}

/** Hands `blob` to the browser as a download named `filename`. */
export function downloadBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.append(a); // connected, so Firefox honours the click
    a.click();
    setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(url);
    }, REVOKE_DELAY_MS);
}

/** Tables already told that a server-mode export without a provider holds only the loaded rows. */
const serverModeWarned = new WeakSet<object>();

/**
 * A turn of the event loop (paint, an abort) through a message task: a hidden tab throttles chained timers to a second or more each, a
 * message is not. `setTimeout` only where `MessageChannel` is missing.
 */
const yieldTask = (): Promise<void> =>
    new Promise((resolve) => {
        if (typeof MessageChannel === 'undefined') {
            setTimeout(resolve, 0);
            return;
        }
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => {
            port1.close();
            resolve();
        };
        port2.postMessage(null);
    });

/** A date-only ISO string as a local date; a full ISO date-time through `Date`. Anything else is not a date. */
function isoDate(value: string): Date | null {
    const parts = /^(\d{4})-(\d{2})-(\d{2})(T(\d{2}):(\d{2})(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/.exec(value);
    if (!parts) return null;
    const [year, month, day] = [Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])];
    // setUTCFullYear / setFullYear, not the Date constructor: that one reads years 0-99 as 1900-1999.
    const calendar = new Date(0);
    calendar.setUTCFullYear(year, month, day);
    if (calendar.getUTCMonth() !== month || calendar.getUTCDate() !== day) return null; // a rolled-over day (2023-02-30), with or without a time
    let date = new Date(value);
    // A local date-time in a DST gap (02:30 on a spring-forward day) moves an hour: keep the text instead.
    if (parts[4] && !parts[9] && (date.getHours() !== Number(parts[5]) || date.getMinutes() !== Number(parts[6]))) return null;
    if (!parts[4]) {
        date = new Date(0);
        date.setFullYear(year, month, day);
        date.setHours(0, 0, 0, 0);
        if (date.getHours() !== 0) return null; // local midnight skipped by a DST change: no Date says this day without an hour, keep the text
    }
    return Number.isNaN(date.getTime()) ? null : date;
}

/** The significant digits of `n` as JavaScript prints it (`1.2e+21` has 2, `1234567890123456` 16, `1200` 2). */
function significantDigits(n: number): number {
    const mantissa = String(Math.abs(n)).split('e')[0] ?? '';
    return mantissa.replace('.', '').replace(/^0+/, '').replace(/0+$/, '').length;
}

/**
 * The typed cell of a raw value, or undefined to keep the exported text: also for a date Excel cannot show (before 1900-03-01, after
 * 9999), a number above Excel's largest, and an integer of more than 15 digits (an id: Excel keeps 15 significant digits and would
 * change the last ones; a fraction's 16th digit is float noise and may go).
 */
export function typedCell(raw: unknown): XlsxCell | undefined {
    if (typeof raw === 'number') {
        if (!Number.isFinite(raw) || Math.abs(raw) > EXCEL_MAX_NUMBER) return undefined;
        return Number.isInteger(raw) && significantDigits(raw) > 15 ? undefined : raw;
    }
    if (typeof raw === 'boolean') return raw;
    const date = raw instanceof Date ? raw : typeof raw === 'string' ? isoDate(raw) : null;
    return date && isExcelDate(date) ? date : undefined;
}

function abortReason(signal: AbortSignal | undefined): unknown {
    return signal?.reason ?? new DOMException('The export was aborted.', 'AbortError');
}

/**
 * One signal that aborts, with the same reason, as soon as any of `signals` does; `release` removes its listeners (a long-lived request
 * signal keeps none after the export).
 */
function linkSignals(signals: readonly (AbortSignal | undefined)[]): { signal: AbortSignal; release: () => void } {
    const controller = new AbortController();
    const releases: (() => void)[] = [];
    for (const signal of signals) {
        if (!signal || controller.signal.aborted) continue;
        if (signal.aborted) {
            controller.abort(abortReason(signal));
            continue;
        }
        const onAbort = (): void => controller.abort(abortReason(signal));
        signal.addEventListener('abort', onAbort, { once: true });
        releases.push(() => signal.removeEventListener('abort', onAbort));
    }
    return { signal: controller.signal, release: () => releases.forEach((release) => release()) };
}

/** `value`, or a rejection with the abort reason as soon as `signal` aborts (the listener is removed either way). */
function untilAborted<R>(value: R | Promise<R>, signal: AbortSignal): Promise<R> {
    if (signal.aborted) return Promise.reject(abortReason(signal));
    let onAbort = (): void => undefined;
    const aborted = new Promise<never>((_, reject) => {
        onAbort = () => reject(abortReason(signal));
        signal.addEventListener('abort', onAbort, { once: true });
    });
    return Promise.race([Promise.resolve(value), aborted]).finally(() => signal.removeEventListener('abort', onAbort));
}

/** The CSV file as Blob parts (BOM, then `EXPORT_CHUNK_ROWS` lines a part): one string of a very large export would pass the engine's limit. */
function csvParts(grid: readonly (readonly string[])[]): string[] {
    const parts = [CSV_BOM];
    for (let start = 0; start < grid.length; start += EXPORT_CHUNK_ROWS) {
        parts.push((start > 0 ? '\r\n' : '') + toCsv(grid.slice(start, start + EXPORT_CHUNK_ROWS)));
    }
    return parts;
}

/** A call's request: rows given as a plain array (Angular `customData`, any of the four methods) become `{ rows }`. */
function asRequest<T>(given: ExportRequest<T> | readonly T[] | undefined): ExportRequest<T> {
    return Array.isArray(given) ? { rows: given as readonly T[] } : ((given as ExportRequest<T> | undefined) ?? {});
}

/** The export flow of one table: rows, grid, file. */
class TableExporter<T> {
    private busyCount = 0;
    /** Aborted once the table is gone after the teardown: a pending provider ends the export then instead of holding it forever. */
    private readonly disposal = new AbortController();
    /** Torn down; the table may live on (an options restart, a DOM move) until it is seen disconnected. */
    private retired = false;
    /** While retired exports run: looks for the table's removal once a second. */
    private watch: ReturnType<typeof setInterval> | undefined;

    constructor(
        private readonly host: DataTableAddonHost<T>,
        private readonly options: ExportOptions<T>,
    ) {}

    readonly api: ExportApi<T> = {
        exportToCsv: async (filename, request) => {
            this.live();
            return this.download('csv', filename, request);
        },
        exportToExcel: async (filename, request) => {
            this.live();
            return this.download('xlsx', filename, request);
        },
        toCsv: async (request) => {
            this.live();
            return this.busy(async () => toCsv((await this.grid(asRequest(request), 'csv')) as string[][]));
        },
        toXlsx: async (request) => {
            this.live();
            return this.busy(async () => this.xlsx(asRequest(request)));
        },
    };

    /** A call on the API of a torn-down addon (kept from before a restart, or a removal) starts nothing: it rejects, saying why. */
    private live(): void {
        if (this.retired) throw new Error('[ge-data-table] export: this export API belongs to a torn-down addon; get `table.addon("export")` again.');
    }

    /**
     * Running exports end once the table is gone: checked after the current task (a DOM move disconnects and reconnects in one), at each
     * step of an export, and once a second while one waits. While the table stays (the addon restarts because its options changed, was
     * taken out of `addons`, or the table moved) they finish with the services they started with and still download their file; only
     * their events, announcements and busy overlay go with the old host.
     */
    dispose(): void {
        this.retired = true;
        queueMicrotask(() => this.abortIfGone());
        if (this.busyCount > 0) this.watch = setInterval(() => this.abortIfGone(), 1000);
    }

    private abortIfGone(): void {
        if (this.retired && !this.disposed && (this.host.root as { isConnected?: boolean }).isConnected !== true) {
            this.disposal.abort(new DOMException('The table was torn down during the export.', 'AbortError'));
        }
        if (this.disposed || this.busyCount === 0) this.stopWatch();
    }

    private stopWatch(): void {
        clearInterval(this.watch);
        this.watch = undefined;
    }

    private get disposed(): boolean {
        return this.disposal.signal.aborted;
    }

    private locale(): ExportLocale {
        return resolveAddonLocale(EXPORT_LOCALES, this.host, this.options.locale);
    }

    /** The busy overlay for as long as any export of this table runs. */
    private async busy<R>(run: () => Promise<R>): Promise<R> {
        if (this.busyCount++ === 0) this.host.setBusy(this.locale().exporting);
        try {
            return await run();
        } finally {
            if (--this.busyCount === 0) {
                this.host.setBusy(null);
                this.stopWatch();
            }
        }
    }

    private check(signal: AbortSignal | undefined): void {
        if (signal?.aborted) throw abortReason(signal);
        if (this.retired) this.abortIfGone();
        if (this.disposed) throw abortReason(this.disposal.signal);
    }

    private async download(format: ExportFormat, filename: string | undefined, given: ExportRequest<T> | readonly T[] | undefined): Promise<void> {
        const request = asRequest(given);
        const name = exportFilename(filename || this.options.filename, format);
        try {
            await this.busy(async () => {
                const grid = await this.grid(request, format);
                this.check(request.signal);
                const rows = grid.length - (request.includeHeaders === false ? 0 : 1);
                if (rows === 0 || (grid[0]?.length ?? 0) === 0) {
                    this.host.announce(this.locale().exportEmpty); // no data row or no column: no file, header or not
                    return;
                }
                const blob = format === 'csv' ? new Blob(csvParts(grid as string[][]), { type: CSV_MIME }) : new Blob([this.workbook(grid, request)], { type: XLSX_MIME });
                downloadBlob(blob, name);
                this.host.emit('export-complete', { format, filename: name, rows, bytes: blob.size });
                this.host.announce(this.locale().exportDone);
            });
        } catch (error) {
            // Torn down mid-export: no file and nothing to report; the call resolves, so an un-awaited click handler leaves no unhandled rejection.
            if (this.disposed) return;
            if (!request.signal?.aborted) {
                this.host.emit('export-error', { format, error });
                this.host.announce(this.locale().exportFailed);
            }
            throw error;
        }
    }

    private async xlsx(request: ExportRequest<T>): Promise<Uint8Array> {
        const grid = await this.grid(request, 'xlsx');
        this.check(request.signal);
        return this.workbook(grid, request);
    }

    private workbook(grid: readonly (readonly XlsxCell[])[], request: ExportRequest<T>): Uint8Array<ArrayBuffer> {
        return generateXlsx(grid, { boldFirstRow: request.boldHeader !== false && request.includeHeaders !== false, sheetName: request.sheetName });
    }

    private query(): QueryService<T> {
        const query = this.host.provider('query');
        if (!query) throw new Error('[ge-data-table] export: the table has no query service (the addon was torn down or restarted: get `table.addon("export")` again).');
        return query;
    }

    private async rows(request: ExportRequest<T>, query: QueryService<T>): Promise<readonly T[]> {
        if (request.rows) return request.rows;
        // 'selected' and 'page' are rows the user sees in the table: always the local ones, never the provider's.
        if (request.scope === 'page') return query.renderedRows();
        if (request.scope === 'selected') {
            const selection = this.host.provider('selection');
            return selection ? this.filtered(query).filter((row) => selection.isSelected(query.rowId(row))) : [];
        }
        const provider = request.provider ?? this.options.provider;
        const { signal } = request;
        if (provider) {
            // 'all' is the unfiltered data: the provider gets the sort and no filter.
            const exportQuery = request.scope === 'all' ? { ...query.exportQuery(), globalFilter: '', columnFilters: {}, advancedFilter: null } : query.exportQuery();
            // The provider gets one signal for the request's abort and the table's teardown, so its fetch can stop on either.
            const link = linkSignals([signal, this.disposal.signal]);
            try {
                if (link.signal.aborted) throw abortReason(link.signal);
                return await untilAborted(provider(exportQuery, link.signal), link.signal);
            } finally {
                link.release();
            }
        }
        this.warnServerMode();
        switch (request.scope) {
            case 'all': {
                const tree = query.flatTree({ unfiltered: true }); // a tree table: every node of `data`, depth-first in data order
                return tree.length > 0 ? tree : query.rawRows();
            }
            default:
                return this.filtered(query);
        }
    }

    /** Server filtering or paging and no provider: the export holds only the loaded rows (Angular too); said once per table. */
    private warnServerMode(): void {
        const table = this.host.root as Partial<Record<'localFiltering' | 'localPagination', unknown>>;
        if ((table.localFiltering !== false && table.localPagination !== false) || serverModeWarned.has(this.host.root)) return;
        serverModeWarned.add(this.host.root);
        console.warn('[ge-data-table] export: server-mode export without a provider exports only the loaded rows; give the export addon a `provider`.');
    }

    /** The filtered, sorted rows of every page; in a tree table every node of the filtered tree, depth-first in drawn order, whatever is collapsed. */
    private filtered(query: QueryService<T>): readonly T[] {
        const tree = query.flatTree();
        return tree.length > 0 ? tree : query.sortedData();
    }

    /**
     * Header plus the rows' cells, built `EXPORT_CHUNK_ROWS` rows at a time; XLSX with `typedCells` swaps raw values in where the column has
     * no `cell()`. An XLSX grid bigger than Excel opens is refused before any cell is built.
     */
    private async grid(request: ExportRequest<T>, format: ExportFormat): Promise<XlsxCell[][]> {
        const typed = format === 'xlsx' && request.typedCells === true;
        this.check(request.signal);
        const query = this.query(); // once, at the start: an addon restart during the export (the table lives on) leaves it working
        const rows = await this.rows(request, query);
        this.check(request.signal);
        if (!Array.isArray(rows)) throw new TypeError(`[ge-data-table] export: the rows must be an array, got ${rows === null ? 'null' : typeof rows} (a provider returns the rows, not a page object).`);
        const options = { onlyVisible: request.columns !== 'all' };
        const columns = query.exportColumns(options); // one snapshot: a column hidden or moved during a yield does not change the file
        if (format === 'xlsx') {
            const lines = rows.length + (request.includeHeaders === false ? 0 : 1);
            if (lines > XLSX_MAX_ROWS) throw new RangeError(`[ge-data-table] export: ${lines} rows exceed Excel's limit of ${XLSX_MAX_ROWS}.`);
            if (columns.length > XLSX_MAX_COLUMNS) throw new RangeError(`[ge-data-table] export: ${columns.length} columns exceed Excel's limit of ${XLSX_MAX_COLUMNS}.`);
        }
        const grid: XlsxCell[][] = request.includeHeaders === false ? [] : query.exportData({ ...options, includeHeaders: true }, [], columns);
        for (let start = 0; start < rows.length; start += EXPORT_CHUNK_ROWS) {
            await yieldTask(); // the first chunk too: the busy label set in this task gets its chance to paint
            this.check(request.signal);
            const chunk = rows.slice(start, start + EXPORT_CHUNK_ROWS);
            const cells = query.exportData({ ...options, includeHeaders: false }, chunk, columns);
            for (const [i, line] of cells.entries()) grid.push(typed ? this.typedLine(query, columns, chunk[i] as T, line) : line);
        }
        return grid;
    }

    private typedLine(query: QueryService<T>, columns: readonly ColumnDef<T>[], row: T, line: string[]): XlsxCell[] {
        return line.map((text, j) => {
            const column = columns[j];
            if (!column || column.cell) return text;
            return typedCell(query.cellValue(row, column.accessorKey, column)) ?? text;
        });
    }
}

/** The export addon, id `export`. */
export const exportAddon: DataTableAddon = {
    id: 'export',
    setup(host, setting) {
        if (setting === false) return undefined;
        const options = typeof setting === 'object' && setting !== null ? (setting as ExportOptions) : {};
        const exporter = new TableExporter(host, options);
        host.expose(exporter.api);
        return () => exporter.dispose();
    },
};
