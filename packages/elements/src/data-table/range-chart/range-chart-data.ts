import type { ChartDataPoint, ChartSeries } from '../../shared/chart/chart.types.js';

/**
 * What the dialog charts: row labels plus one numeric series per column. Declared here, not imported from the table, so the range
 * chart depends only on the chart and dialog elements; the table's `RangeChartPayload` (the `range-chart-open` detail) is the same
 * shape and passes straight in.
 */
export interface RangeChartData {
    categories: string[];
    series: { name: string; values: number[] }[];
}

export type RangeChartType = 'bar' | 'pie' | 'stacked';

export const RANGE_CHART_TYPES: readonly RangeChartType[] = ['bar', 'pie', 'stacked'];

/** At most this many rows go into the visually hidden data table; a range is usually small, a whole column is not. */
export const DATA_TABLE_ROW_CAP = 50;

/** At most this many categories are charted: a bar per row of a whole column would freeze the page and could not be read anyway. */
export const CHART_CATEGORY_CAP = 100;

/** At most this many series (columns) are charted, picked from and tabled, for the same reason across a wide range. */
export const CHART_SERIES_CAP = 20;

/** A cap as a whole count: a negative one is 0, and anything that is not a number (`NaN`, `null`) is `fallback`. */
const capOf = (cap: unknown, fallback: number): number => (typeof cap !== 'number' || Number.isNaN(cap) ? fallback : Math.max(0, Math.floor(cap)));

/** Whether a value has the payload's shape: a categories array, and a series array whose entries each carry a values array. */
export function isRangeChartData(value: unknown): value is RangeChartData {
    if (typeof value !== 'object' || value === null) return false;
    const { categories, series } = value as Partial<RangeChartData>;
    return (
        Array.isArray(categories) &&
        Array.isArray(series) &&
        series.every((entry: unknown) => typeof entry === 'object' && entry !== null && Array.isArray((entry as { values?: unknown }).values))
    );
}

/** A label as text: a number or the like written out, a missing one empty. */
const label = (value: unknown): string => (typeof value === 'string' ? value : value == null ? '' : String(value));

/** The payload with its categories and series names as text (untyped JS may give numbers); the payload itself when they are. */
function textual(payload: RangeChartData): RangeChartData {
    const text = payload.categories.every((c) => typeof c === 'string') && payload.series.every((s) => typeof s.name === 'string');
    if (text) return payload;
    return { categories: payload.categories.map(label), series: payload.series.map((s) => ({ name: label(s.name), values: s.values })) };
}

/**
 * What the dialog charts of a payload, when it has the payload's shape (anything else is null, which draws nothing): its first
 * `seriesCap` series over its first `cap` categories, the payload itself when that is all of it; and the payload's own counts.
 */
export function chartableData(
    input: unknown,
    cap = CHART_CATEGORY_CAP,
    seriesCap = CHART_SERIES_CAP,
): { data: RangeChartData | null; total: number; seriesTotal: number } {
    if (!isRangeChartData(input)) return { data: null, total: 0, seriesTotal: 0 };
    const payload = textual(input);
    const total = payload.categories.length;
    const seriesTotal = payload.series.length;
    const rows = capOf(cap, CHART_CATEGORY_CAP);
    const columns = capOf(seriesCap, CHART_SERIES_CAP);
    const series = seriesTotal > columns ? payload.series.slice(0, columns) : payload.series;
    if (total <= rows && series === payload.series) return { data: payload, total, seriesTotal };
    const categories = total > rows ? payload.categories.slice(0, rows) : payload.categories;
    return { data: { categories, series: series.map((s) => ({ name: s.name, values: s.values.slice(0, rows) })) }, total, seriesTotal };
}

/** A value the charts can draw: a missing or non-finite one (`NaN`, `Infinity`, a stray string) is 0, as Angular's `?? 0` for a missing one. */
const finite = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/** The payload's categories, or none. */
export const chartCategories = (payload: RangeChartData | null | undefined): string[] => payload?.categories ?? [];

/** Whether stacked means anything: more than one series. */
export const hasMultipleSeries = (payload: RangeChartData | null | undefined): boolean => (payload?.series.length ?? 0) > 1;

/** The series index actually used: the asked one when it exists, else the first (a new, smaller payload keeps working). */
export function seriesIndexOf(payload: RangeChartData | null | undefined, index: number): number {
    const count = payload?.series.length ?? 0;
    return Number.isInteger(index) && index >= 0 && index < count ? index : 0;
}

/**
 * The chart type drawn: an unknown one (an attribute typo) is bar, and stacked needs several series, so with one it falls back to bar
 * too (whose switch is the one shown pressed).
 */
export function effectiveChartType(payload: RangeChartData | null | undefined, type: RangeChartType): RangeChartType {
    if (!RANGE_CHART_TYPES.includes(type)) return 'bar';
    return type === 'stacked' && !hasMultipleSeries(payload) ? 'bar' : type;
}

/** Bar data: one series (the first by default, as Angular) mapped onto the categories. */
export function barData(payload: RangeChartData | null | undefined, index = 0): ChartDataPoint[] {
    const series = payload?.series[seriesIndexOf(payload, index)];
    if (!payload || !series) return [];
    return payload.categories.map((name, i) => ({ name, value: finite(series.values[i]) }));
}

/**
 * Pie data: the bar data without the negative values, which a pie cannot draw (Angular passes them through and the pie breaks), and
 * whether any were dropped, so the dialog can say so. Zeros stay: the pie draws no slice for them.
 */
export function pieData(payload: RangeChartData | null | undefined, index = 0): { data: ChartDataPoint[]; droppedNegatives: boolean } {
    const all = barData(payload, index);
    const data = all.filter((point) => point.value >= 0);
    return { data, droppedNegatives: data.length < all.length };
}

/** Stacked data: every series across the categories. */
export function stackedSeries(payload: RangeChartData | null | undefined): ChartSeries[] {
    if (!payload) return [];
    return payload.series.map((series) => ({
        name: series.name,
        data: payload.categories.map((name, i) => ({ name, value: finite(series.values[i]) })),
    }));
}

/** The visually hidden data table: the charted series as columns, at most `cap` category rows, and the row count before the cap. */
export function dataTableOf(
    payload: RangeChartData | null | undefined,
    type: RangeChartType,
    index = 0,
    cap = DATA_TABLE_ROW_CAP,
): { columns: string[]; rows: { category: string; values: number[] }[]; total: number } {
    if (!payload) return { columns: [], rows: [], total: 0 };
    const drawn = effectiveChartType(payload, type);
    const picked = payload.series[seriesIndexOf(payload, index)];
    const shown = drawn === 'stacked' ? payload.series : picked ? [picked] : [];
    // no series, nothing drawn: no table of bare categories either
    if (shown.length === 0) return { columns: [], rows: [], total: 0 };
    let rows = payload.categories.map((category, i) => ({ category, values: shown.map((series) => finite(series.values[i])) }));
    // the pie leaves out the negative values (see pieData): so does its table
    if (drawn === 'pie') rows = rows.filter((row) => (row.values[0] ?? 0) >= 0);
    return { columns: shown.map((series) => series.name), rows: rows.slice(0, capOf(cap, DATA_TABLE_ROW_CAP)), total: rows.length };
}
