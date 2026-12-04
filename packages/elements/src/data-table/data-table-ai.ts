/**
 * The pure half of the AI features (wave 7, package D; Angular cmp 1146-1170, 5058-5100): the request columns, the value-shape hardening of a
 * compiled filter spec (spec D5, Angular B9), one provider call with cancel and timeout, the row projection and the AI fill loop. No DOM, no
 * lit: node-tested. The lazy AI part (`lazy/ai.ts`) wires them to the table. Also the NL spec parser (`parseNlFilterSpec`, Angular utils 16-50).
 */
// Only `import type` from shared/ai and no import of the filter module: a lazy entry that imports a module the core shares with other entries
// splits rollup's shared chunks, and every entry pays for the extra chunk boundaries (measured: about +800 B on define.js).
import type { AiProvider, AiRequest } from '../shared/ai.js';
import type { ColumnDef } from './data-table.types.js';
import { asEditableDate, isFilterValueEmpty, isPlainObject, isSpecialColumnKey } from './data-table.utils.js';

/** A filter spec compiled from a natural-language query by an AI provider. */
export interface NlFilterSpec {
    globalFilter?: string;
    columnFilters?: Record<string, unknown>;
}

/**
 * Parses an AI provider's JSON into a safe {@link NlFilterSpec}: keeps a string `globalFilter` and only the
 * `columnFilters` whose keys are known columns. Malformed input gives an empty spec; the provider's output is never
 * trusted to address unknown columns. An explicit empty `columnFilters: {}` is kept (it clears the column filters); one whose keys are all
 * unknown is dropped.
 */
export function parseNlFilterSpec(raw: string, validColumnKeys: readonly string[]): NlFilterSpec {
    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return {};
    }
    if (!parsed || typeof parsed !== 'object') return {};
    const obj = parsed as Record<string, unknown>;
    const spec: NlFilterSpec = {};
    if (typeof obj['globalFilter'] === 'string') spec.globalFilter = obj['globalFilter'];
    const columnFilters = obj['columnFilters'];
    if (columnFilters && typeof columnFilters === 'object') {
        const valid = new Set(validColumnKeys);
        const entries = Object.entries(columnFilters);
        const kept = entries.filter(([key]) => valid.has(key));
        // fromEntries defines own properties, so a column named `__proto__` cannot rewrite the prototype.
        if (kept.length > 0 || (entries.length === 0 && isPlainObject(columnFilters))) spec.columnFilters = Object.fromEntries(kept);
    }
    return spec;
}

/**
 * The provider's answer holds a `columnFilters` value (not `null`), whatever the parser and hardening keep of it. Used with the hardened spec: a
 * value they left nothing of (unknown columns, unfit values, a malformed record such as an array) counts as omitted and the user's column filters
 * stay; an explicit `{}` (kept by both) or no record at all clears them.
 */
export function sentColumnFilters(raw: string): boolean {
    try {
        const parsed: unknown = JSON.parse(raw);
        return isPlainObject(parsed) && parsed['columnFilters'] != null;
    } catch {
        return false;
    }
}

/** A provider that never answers is given up after this long (per request). */
export const AI_TIMEOUT_MS = 60_000;

/** A data column with `enableFiltering`: the only ones the filter pipeline reads a column filter for. */
const filterable = <T>(column: ColumnDef<T>): boolean => !!column.enableFiltering && !isSpecialColumnKey(column.accessorKey);

/** The columns an NL request describes to the provider (`context.columns`), `{ key, header }`: the filterable data columns (Angular sends all). */
export const nlColumns = <T>(columns: readonly ColumnDef<T>[]): { key: string; header: string }[] =>
    columns.filter(filterable).map((c) => ({ key: String(c.accessorKey), header: c.header }));

/** A `Date`, or an ISO date or date-time string (`YYYY-MM-DD...`) that reads as a date; never a bare number. */
const isDateish = (v: unknown): boolean => (v instanceof Date || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v))) && asEditableDate(v) !== null;
const isRangeEnd = (v: unknown): boolean => v == null || isDateish(v);

/**
 * The value fits the column's filter: the built-in multiselect panel takes an array of primitives, the date panel a date (a `Date` or an ISO string),
 * the date-range panel `{ start, end }` (dates or open ends, nothing else); a column filtered by the default text match takes a string, a boolean or a finite
 * number. A consumer's own `filterFn` or panel decides its own shapes: its value passes as given.
 */
export function fitsFilter<T>(column: ColumnDef<T>, value: unknown): boolean {
    const panel = column.filterComponent?.toLowerCase(); // the built-in panels (BUILT_IN_FILTER_PANELS), whatever the tag's case
    if (panel === 'ge-data-table-multiselect-filter') return Array.isArray(value) && value.every((v) => v === null || typeof v !== 'object');
    if (panel === 'ge-data-table-date-filter') return isDateish(value);
    if (panel === 'ge-data-table-date-range-filter') {
        const keys = isPlainObject(value) ? Object.keys(value) : [];
        // At least one end given: `{}` is not a range (the filter would show as on and let every row through).
        return isPlainObject(value) && keys.length > 0 && keys.every((k) => k === 'start' || k === 'end') && isRangeEnd(value['start']) && isRangeEnd(value['end']);
    }
    if (column.filterFn || column.filterComponent) return true;
    return typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value);
}

/**
 * `spec` without the column filters of a column that is not filterable or whose value does not fit its filter (`fitsFilter`); a record this empties
 * is dropped, an explicit empty one (it clears) is kept. A "no filter" value (`isFilterValueEmpty`: `null`, `''`, `[]`, an empty range) on a
 * filterable column is the provider saying that column has no filter: it is kept as the column's absence (`{ status: null }` gives `{}`). Like
 * every answer it then REPLACES both records (D5: the provider is sent the question, not the current filters), so it clears them all.
 */
export function hardenSpec<T>(spec: NlFilterSpec, columns: readonly ColumnDef<T>[]): NlFilterSpec {
    if (!spec.columnFilters || Object.keys(spec.columnFilters).length === 0) return spec;
    const kept = Object.entries(spec.columnFilters).filter(([key, value]) => {
        const column = columns.find((c) => String(c.accessorKey) === key);
        return column !== undefined && filterable(column) && (isFilterValueEmpty(value) || fitsFilter(column, value));
    });
    const { columnFilters: _, ...rest } = spec;
    return kept.length > 0 ? { ...rest, columnFilters: Object.fromEntries(kept.filter(([, value]) => !isFilterValueEmpty(value))) } : rest;
}

/**
 * What an NL answer applies (D5), from the parsed answer, its hardened form, whether the answer held a `columnFilters` value (`sentColumnFilters`)
 * and the current column filters: both records REPLACE the current ones (no `globalFilter` is `''`, no `columnFilters` is `{}`), except that
 * - a column whose value was dropped as unfit keeps the user's value for it (dropping never clears a column the provider meant to set),
 * - a sent record nothing of which survived leaves every column filter as it is: the result has no `columnFilters`.
 * An answer with nothing usable applies nothing (`{}`). This is the spec the `nl-filter` event reports and `applyFilters` receives.
 */
/** A held value's copy, equal by content and not by reference: `applyFilters` counts the SAME array or object as a change (it may be mutated in place). */
const copyOf = (value: unknown): unknown => {
    if (Array.isArray(value)) return [...value];
    if (value instanceof Date) return new Date(value.getTime());
    return isPlainObject(value) ? { ...value } : value;
};

export function nlApplied(parsed: NlFilterSpec, hardened: NlFilterSpec, sent: boolean, current: Readonly<Record<string, unknown>>): NlFilterSpec {
    if (hardened.globalFilter === undefined && !hardened.columnFilters) return {};
    const globalFilter = hardened.globalFilter ?? '';
    if (sent && !hardened.columnFilters) return { globalFilter };
    const kept = hardened.columnFilters ?? {};
    const asked = parsed.columnFilters ?? {};
    const held = Object.keys(asked)
        .filter((key) => !Object.hasOwn(kept, key) && !isFilterValueEmpty(asked[key]) && Object.hasOwn(current, key))
        .map((key) => [key, copyOf(current[key])] as const);
    // fromEntries: own properties only, a `__proto__` column cannot rewrite the prototype.
    return { globalFilter, columnFilters: Object.fromEntries([...held, ...Object.entries(kept)]) };
}

/**
 * A signal that aborts, with that reason, as soon as one of `signals` does (`AbortSignal.any` without needing it: older engines lack it), and
 * `dispose`, which removes its listeners from `signals` (call it once the work is done; it also runs when the combined signal aborts).
 */
export function anySignal(...signals: AbortSignal[]): { signal: AbortSignal; dispose: () => void } {
    const any = new AbortController();
    const listeners: [AbortSignal, () => void][] = [];
    const dispose = (): void => {
        for (const [signal, listener] of listeners.splice(0)) signal.removeEventListener('abort', listener);
    };
    for (const signal of signals) {
        if (signal.aborted) {
            any.abort(signal.reason);
            break;
        }
        const listener = (): void => {
            dispose();
            any.abort(signal.reason);
        };
        listeners.push([signal, listener]);
        signal.addEventListener('abort', listener);
    }
    if (any.signal.aborted) dispose();
    return { signal: any.signal, dispose };
}

/**
 * Runs one request and answers its LAST emission (an async iterable emits the full text so far). Rejects with the signal's reason once `signal`
 * aborts or `ms` pass, even when the provider ignores `request.signal`; the provider gets the combined signal, and a stream is stopped (its
 * iterator's `return()`), not read to its end.
 */
export async function askAi(provider: AiProvider, request: Omit<AiRequest, 'signal'>, signal: AbortSignal, ms = AI_TIMEOUT_MS): Promise<string> {
    const { signal: combined, dispose } = anySignal(signal, AbortSignal.timeout(ms));
    if (combined.aborted) {
        dispose();
        throw combined.reason;
    }
    let iterator: AsyncIterator<string> | undefined;
    let onAbort: () => void = () => undefined;
    const aborted = new Promise<never>((_, reject) => {
        onAbort = () => {
            reject(combined.reason);
            // `return()` may answer synchronously or throw (a hand-written iterator): neither a rejection nor a throw escapes this listener.
            try {
                Promise.resolve(iterator?.return?.()).catch(() => undefined);
            } catch {
                // the stream is being dropped: its failure to close says nothing about the answer
            }
        };
        combined.addEventListener('abort', onAbort, { once: true });
    });
    const answer = (async () => {
        // `runAiTask` (shared/ai.ts) inlined: a string or a promise is the answer, an async iterable's last emission is.
        const result = provider({ ...request, signal: combined });
        // Any thenable is an answer (a promise from another realm or library is not `instanceof Promise`).
        if (typeof result === 'string' || typeof (result as Partial<PromiseLike<string>>).then === 'function') return result as string | PromiseLike<string>;
        const stream = (result as AsyncIterable<string>)[Symbol.asyncIterator]();
        iterator = stream;
        let last = '';
        for (let step = await stream.next(); !step.done && !combined.aborted; step = await stream.next()) last = step.value;
        return last;
    })();
    try {
        return await Promise.race([answer, aborted]);
    } finally {
        combined.removeEventListener('abort', onAbort);
        dispose();
        answer.catch(() => undefined); // a provider rejecting after the abort is not an unhandled rejection
    }
}

/** What the provider sees of a row: with `columns`, only those, each read by `read` (the table's cell value: paths, `accessorFn`); else the whole row. */
export const projectRow = (row: unknown, columns: readonly string[] | undefined, read: (row: unknown, key: string) => unknown): unknown =>
    columns ? Object.fromEntries(columns.map((key) => [key, read(row, key)])) : row;

export interface FillPorts<T> {
    /** The provider's answer for `row`. */
    ask(row: T): Promise<string>;
    /** Writes one batch (in row order) and answers each cell's status. */
    write(batch: readonly { row: T; value: string }[]): readonly ('written' | 'rejected' | 'skipped')[];
    /** After each batch: `done` rows of `total` asked. */
    progress(done: number, total: number): void;
    /** Checked after each answer: an aborted run writes nothing more. */
    readonly signal: AbortSignal;
}

export interface FillResult {
    count: number;
    rejected: number;
    skipped: number;
    failed?: boolean;
    error?: unknown;
}

/**
 * The AI fill loop: `concurrency` requests at a time, each batch written once all its answers are in (row order kept). A rejected request or an
 * abort stops the run; what was written stays. Never rejects: the failure is in the result.
 */
export async function runFill<T>(rows: readonly T[], concurrency: number, ports: FillPorts<T>): Promise<FillResult> {
    const result: FillResult = { count: 0, rejected: 0, skipped: 0 };
    const size = Math.max(1, Math.floor(concurrency) || 1);
    try {
        for (let at = 0; at < rows.length; at += size) {
            const batch = rows.slice(at, at + size);
            const values = await Promise.all(batch.map((row) => ports.ask(row)));
            ports.signal.throwIfAborted();
            for (const status of ports.write(batch.map((row, i) => ({ row, value: values[i] as string })))) {
                if (status === 'written') result.count++;
                else result[status]++;
            }
            ports.progress(at + batch.length, rows.length);
        }
    } catch (error) {
        result.failed = true;
        result.error = error;
    }
    return result;
}
