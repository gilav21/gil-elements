import { html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { UiElement } from '@gilav21/elements-base';
import type { ChartSeries } from '../../shared/chart/chart.types.js';
import { formatChartValue } from '../../shared/chart/chart.utils.js';
import {
    barData,
    chartableData,
    chartCategories,
    dataTableOf,
    effectiveChartType,
    hasMultipleSeries,
    isRangeChartData,
    pieData,
    RANGE_CHART_TYPES,
    seriesIndexOf,
    stackedSeries,
    type RangeChartData,
    type RangeChartType,
} from './range-chart-data.js';
import { interpolate } from '../../shared/interpolate.js';
import { pickLocale } from '../../shared/locale-lookup.js';
import { RANGE_CHART_LOCALES, type RangeChartLocale } from './range-chart-locale.js';
import css from './range-chart.css?inline';

/** The chart's height (bar, stacked) and the pie's box, in px: Angular's `280`. */
const CHART_SIZE = 280;

const stop = (event: Event): void => event.stopPropagation();

/** A count as the charts write numbers (grouped digits). */
const count = (n: number): string => formatChartValue(n, { decimals: 0 });

const fraction = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 6 });

/**
 * A cell value, in the charts' en-US style: six decimals from 1 up, six significant digits below 1 (so 0.0000014 and 0.0000009 keep
 * their digits alike), and a negative zero as 0.
 */
const cell = (value: number): string => {
    const v = value || 0;
    return Math.abs(v) < 1 ? fraction.format(v) : formatChartValue(v, { decimals: 6 });
};

/**
 * The dictionary with English for every string that is empty or not a string at all (`null` from a translation file with a gap), as
 * each names something (the dialog, the figure, the table, a series); `code` stays as given (an unnamed dictionary is not English).
 * Built afresh for each render, and only when something needs filling. (A dictionary that leaves keys out is completed once by
 * `pickLocale`, which keeps that copy: replace such a dictionary, rather than edit it, to change it.)
 */
function nonEmpty(t: RangeChartLocale): RangeChartLocale {
    const en = RANGE_CHART_LOCALES.en;
    const keys = (Object.keys(en) as (keyof RangeChartLocale)[]).filter((key) => key !== 'code');
    const missing = (value: unknown): boolean => typeof value !== 'string' || value === '';
    if (!keys.some((key) => missing(t[key]))) return t;
    const result = { ...t };
    for (const key of keys) if (missing(result[key])) result[key] = en[key];
    return result;
}

/** A series' name, or the numbered fallback for one without (a column with an empty header). */
const seriesName = (t: RangeChartLocale, series: readonly { name: string }[], index: number): string =>
    series[index]?.name || interpolate(t.seriesFallback, { n: index + 1 });

/**
 * A dialog that charts a data-table range selection: bar, pie or (with several series) stacked bars. Give it the table's
 * `range-chart-open` detail as `payload` and open it, or set `for` to the table's id and it does both itself when the range
 * readout's Chart button is pressed. It imports nothing of the table.
 *
 * Bar and pie chart one series, the first unless the series picker (shown with several series) says otherwise. A pie leaves out
 * negative values and says so. At most `CHART_CATEGORY_CAP` (100) categories and `CHART_SERIES_CAP` (20) series are charted, the
 * first ones, and the dialog says so; a `payload` without the payload's shape draws nothing. The chart is a named figure with a visually hidden data table of what it draws (at most 50 rows).
 *
 * `heading` is not called `title` (Angular's input) because `title` is a native attribute: the browser would show it as a tooltip.
 *
 * @fires open-change - The user closed the dialog, or `for`'s table opened it; `detail` is the new state. Setting `open` yourself does not fire it.
 * @fires chart-type-change - The user picked another chart type; `detail` is the type.
 * @fires series-change - The user picked another series for the bar and pie chart; `detail` is its index. The inner charts' own events
 * (`bar-click`, `slice-hover` and the like) stay inside, as the dialog's and the picker's do.
 * @attr {boolean} open - Whether the dialog is showing.
 * @attr {string} heading - Dialog title; defaults to the locale's "Chart".
 * @attr {'bar' | 'pie' | 'stacked'} chart-type - The chart drawn. `stacked` with a single series draws a bar chart (Bar shown pressed) and
 * stays `stacked`, so a later range with several series draws stacked again; a click on Bar makes it `bar`.
 * @attr {number} series-index - The series the bar and pie chart draw; out of range means the first. A new range keeps it when it has
 * that series and sets it to the first (without `series-change`) when it has not, so it always names the series drawn: a parent that
 * binds it reads it back after a new `payload`. This happens while the dialog is open: an index set while it is closed waits for the
 * next range. Only the first `CHART_SERIES_CAP` (20) series are charted, so an index past them is set to the first as well.
 * @attr {string} for - Id of a `ge-data-table` in the same document or shadow root, or in an open shadow root inside it: its
 * `range-chart-open` sets `payload` and opens the dialog. When an element with the id sits in this element's own root, only it counts
 * (a same-id table inside some component's shadow root does not). A table inside a closed shadow root is not found; give `payload`
 * and `open` there.
 * @attr {string} locale - Locale id (or, as a property, a partial dictionary); an unknown id or none means the page's `lang` (`<html lang>`),
 * then `en`, as the table resolves its own, and it follows a later `lang` change.
 * Numbers (the hidden table's values, the counts in the notes) are written as the charts write theirs, in en-US, whatever the locale:
 * the shared chart utilities own number formatting.
 *
 * @prop {RangeChartData | null} payload - The categories and series to chart; the table's `RangeChartPayload` fits. Give a new object
 * for new data: what is drawn is worked out once per object, so a change made inside the same one is not seen.
 * @csspart body - The wrapper of the switcher, the chart and the note (Angular's `class` input lands here).
 */
export class GeDataTableRangeChart extends UiElement {
    static override readonly styles = [UiElement.styles, unsafeCSS(css)];
    static override readonly properties = {
        payload: { attribute: false },
        open: { type: Boolean, reflect: true },
        heading: {},
        chartType: { attribute: 'chart-type', reflect: true },
        seriesIndex: { type: Number, attribute: 'series-index', reflect: true },
        for: {},
        locale: {},
    };

    declare payload: RangeChartData | null;
    declare open: boolean;
    declare heading: string;
    declare chartType: RangeChartType;
    declare seriesIndex: number;
    declare for: string;
    declare locale: string | Partial<RangeChartLocale>;

    /** The root node the `for` listener sits on; the table's event bubbles (composed) up to it. */
    private source: Document | ShadowRoot | null = null;
    /** The `for` the listener was added for, so a second `listen()` for the same root and id (the first update) does nothing. */
    private listenedFor = '';
    /** The chartable form of `payload`, kept while `payload` is the same object (see `chartableData`). */
    private view: ({ payload: unknown } & ReturnType<typeof chartableData>) | null = null;
    /** The arrays the inner chart draws, kept while their inputs are the same, so a render that changes only strings redraws nothing. */
    private drawnCache: {
        data: RangeChartData | null;
        type: RangeChartType;
        index: number;
        names: string;
        /** Every charted series' shown name (an unnamed one's fallback included): the picker, the legend and the table use them. */
        seriesNames: string[];
        options: number[];
        display: (option: unknown) => string;
        table: ReturnType<typeof dataTableOf>;
        pie: ReturnType<typeof pieData> | null;
        bar: ReturnType<typeof barData>;
        stacked: ChartSeries[];
        categories: string[];
    } | null = null;
    /** The animation frame a resize waits for before measuring (see `updated`). */
    private fitFrame = 0;
    /** Whether focus was in the dialog's body (a switch, the picker, a bar or slice) when the update began; see `keepFocus`. */
    private focusInBody = false;
    /** Watches the page's `lang`, which the strings follow when no `locale` names a dictionary. */
    private langObserver: MutationObserver | null = null;
    /** Watches the chart area and its content box, to make it scroll only when the content does not fit (see `fitScroll`). */
    private scrollObserver: ResizeObserver | null = null;
    private observedScroll: HTMLElement | null = null;

    constructor() {
        super();
        this.payload = null;
        this.open = false;
        this.heading = '';
        this.chartType = 'bar';
        this.seriesIndex = 0;
        this.for = '';
        this.locale = '';
    }

    override connectedCallback(): void {
        super.connectedCallback();
        this.dataset.slot = 'data-table-range-chart';
        this.listen();
        const page = this.ownerDocument?.documentElement;
        if (page && typeof MutationObserver === 'function') {
            this.langObserver = new MutationObserver(() => this.requestUpdate());
            this.langObserver.observe(page, { attributes: true, attributeFilter: ['lang'] });
        }
        // a strings change while away, and the chart area's observer (dropped at disconnect) is set up again in `updated`
        if (this.hasUpdated) this.requestUpdate();
    }

    override disconnectedCallback(): void {
        super.disconnectedCallback();
        this.unlisten();
        this.langObserver?.disconnect();
        this.langObserver = null;
        this.scrollObserver?.disconnect();
        this.scrollObserver = null;
        this.observedScroll = null;
        cancelAnimationFrame(this.fitFrame);
    }

    protected override willUpdate(changed: PropertyValues<this>): void {
        // A new payload keeps the picked series index when the range has that series, and stores the first when it has not: the stored
        // index is then the one drawn, so a pick of the shown series (the picker fires nothing for its current value) is not lost later.
        // An index set out of range against the payload is stored as the first too, for the same reason. Only while open: a closed
        // dialog's payload is the last range, and an index set ahead of the next one is kept for it.
        this.focusInBody = Boolean(this.shadowRoot?.activeElement?.closest('[data-slot="range-chart"]'));
        const data = this.chartView.data;
        if (this.open && data && (changed.has('payload') || changed.has('seriesIndex') || changed.has('open'))) this.seriesIndex = seriesIndexOf(data, this.seriesIndex);
        if (changed.has('for') && this.isConnected) this.listen();
    }

    protected override updated(): void {
        if (this.focusInBody) this.keepFocus();
        this.focusInBody = false;
        // The chart area and its content box live as long as the dialog is open: observed once per opening. The observer reports
        // both sizes at the start and at every change (a viewport resize, the pie's note, a chart drawing taller), so a render that
        // changes neither measures nothing.
        const scroll = this.shadowRoot?.querySelector<HTMLElement>('[data-slot="range-chart-scroll"]') ?? null;
        if (scroll === this.observedScroll) return;
        this.scrollObserver?.disconnect();
        this.observedScroll = scroll;
        const content = scroll?.firstElementChild;
        if (!scroll || !content || typeof ResizeObserver !== 'function') return;
        // measured in the next frame, not in the callback: switching scroll mode resizes the observed area, which inside the callback
        // would be a resize the observer cannot deliver (the browser's "ResizeObserver loop" error)
        this.scrollObserver ??= new ResizeObserver(() => {
            cancelAnimationFrame(this.fitFrame);
            this.fitFrame = requestAnimationFrame(() => this.fitScroll());
        });
        this.scrollObserver.observe(scroll);
        this.scrollObserver.observe(content);
    }

    /**
     * A new range can remove what has focus: the Stacked switch and the picker (one series), a bar or slice (fewer categories, drawn
     * by the chart once it updates in turn). Focus would then drop to the page behind the modal dialog: it goes to the pressed switch,
     * now and after the chart's own update, unless it has gone somewhere else meanwhile.
     */
    private keepFocus(): void {
        const restore = (): void => {
            const active = this.ownerDocument.activeElement;
            if (!this.open || this.shadowRoot?.activeElement || (active && active !== this.ownerDocument.body)) return;
            this.shadowRoot?.querySelector<HTMLElement>('[data-slot="range-chart-switcher"] [aria-pressed="true"]')?.focus();
        };
        restore();
        const chart = this.shadowRoot?.querySelector('ge-bar-chart, ge-pie-chart, ge-stacked-bar-chart') as (Element & { updateComplete?: Promise<unknown> }) | null;
        void chart?.updateComplete?.then(restore);
    }

    /**
     * The chart area scrolls only on a viewport too short for it: a scroll container clips what the charts draw outside their box
     * (a tooltip below a short bar, or right of a long name), so while the content fits it stays unclipped. The content box's own
     * height is measured, not `scrollHeight`, which a shown tooltip would inflate.
     */
    private fitScroll(): void {
        const scroll = this.observedScroll;
        const content = scroll?.firstElementChild as HTMLElement | null | undefined;
        if (!scroll || !content) return;
        // Leaving scroll mode gives the content the scrollbar's width back, which makes a width-bound chart (a narrow pie) up to that
        // much taller: stay scrolling until the content fits with that room to spare, or each state would bring back the other forever.
        // While scrolling, the area keeps that room at its end, so it can grow to the height leaving needs (a scroll area grows no taller
        // than what it holds). An overlay scrollbar takes no width: no room, no difference.
        const gutter = (): number => scroll.offsetWidth - scroll.clientWidth;
        const room = scroll.hasAttribute('data-scroll') ? gutter() : 0;
        const scrolling = content.offsetHeight + room > scroll.clientHeight + 1;
        scroll.toggleAttribute('data-scroll', scrolling);
        const keep = scrolling ? gutter() : 0;
        scroll.style.paddingBlockEnd = keep > 0 ? `${keep}px` : '';
    }

    /** Listens on the root node rather than on the table, so a table mounted, replaced or given its id after this element still works. */
    private listen(): void {
        const root = this.getRootNode();
        if (this.source && this.source === root && this.listenedFor === this.for) return;
        this.unlisten();
        if (!this.for) return;
        if (!(root instanceof Document || root instanceof ShadowRoot)) return;
        this.source = root;
        this.listenedFor = this.for;
        root.addEventListener('range-chart-open', this.onRangeChartOpen);
    }

    private unlisten(): void {
        this.source?.removeEventListener('range-chart-open', this.onRangeChartOpen);
        this.source = null;
        this.listenedFor = '';
    }

    private readonly onRangeChartOpen = (event: Event): void => {
        // the original target (first in the composed path), not the retargeted one: a table inside a nested shadow root is found
        // too, while an ancestor that happens to carry the id is not
        const origin = event.composedPath()[0];
        if (!this.for || !(origin instanceof Element) || origin.id !== this.for) return;
        // ids are per root: an element with the id in this element's own root is the one meant, not a same-id table in a component
        const own = this.source?.getElementById(this.for);
        if (own && own !== origin) return;
        const detail: unknown = (event as CustomEvent<unknown>).detail;
        // a malformed detail (no categories or series array, a series without a values array) opens nothing
        if (!isRangeChartData(detail)) return;
        this.payload = detail;
        this.setOpen(true);
    };

    private setOpen(next: boolean): void {
        if (this.open === next) return;
        this.open = next;
        this.dispatchEvent(new CustomEvent<boolean>('open-change', { detail: next, bubbles: true, composed: true }));
    }

    /** The dialog's title: `heading`, else the locale's (English when that is empty: see `nonEmpty`). */
    private headingOf(t: RangeChartLocale): string {
        return this.heading || t.title;
    }

    private get chartView(): ReturnType<typeof chartableData> {
        if (!this.view || this.view.payload !== this.payload) this.view = { payload: this.payload, ...chartableData(this.payload) };
        return this.view;
    }

    private get text(): RangeChartLocale {
        // the page's language, as the table takes it (a shadow root has no `lang` to inherit); a server render has no document
        const picked = pickLocale(RANGE_CHART_LOCALES, this.locale as string | RangeChartLocale, this.ownerDocument?.documentElement?.lang ?? '');
        return nonEmpty(picked);
    }

    /** The dialog's own `open-change` becomes this element's; the series picker's (it bubbles through the dialog) is kept inside. */
    private readonly onDialogOpenChange = (event: Event): void => {
        event.stopPropagation();
        if (event.target === event.currentTarget) this.setOpen((event as CustomEvent<boolean>).detail);
    };

    private pickType(type: RangeChartType): void {
        // the user's pick wins: a click on Bar while a one-series `stacked` (or a typo) draws bar makes it `bar`; the event only for a new value
        if (this.chartType === type) return;
        this.chartType = type;
        this.dispatchEvent(new CustomEvent<RangeChartType>('chart-type-change', { detail: type, bubbles: true, composed: true }));
    }

    private readonly onSeriesChange = (event: Event): void => {
        event.stopPropagation();
        const index = Number((event as CustomEvent<unknown>).detail);
        if (!Number.isInteger(index) || index === this.seriesIndex) return;
        this.seriesIndex = index;
        this.dispatchEvent(new CustomEvent<number>('series-change', { detail: index, bubbles: true, composed: true }));
    };

    protected override render(): TemplateResult {
        const t = this.text;
        return html`<ge-dialog .open=${live(this.open)} @open-change=${this.onDialogOpenChange}>
            <ge-dialog-content heading=${this.headingOf(t)} close-label=${t.close}>
                ${this.open ? this.body(t) : nothing}
            </ge-dialog-content>
        </ge-dialog>`;
    }

    private body(t: RangeChartLocale): TemplateResult {
        const { data, total, seriesTotal } = this.chartView;
        const type = effectiveChartType(data, this.chartType);
        const index = seriesIndexOf(data, this.seriesIndex);
        const multiple = hasMultipleSeries(data);
        const drawn = this.drawnOf(t, data, type, index);
        const pie = drawn.pie;
        const shown = data?.categories.length ?? 0;
        const shownSeries = data?.series.length ?? 0;
        const rowsNote = shown < total ? interpolate(t.cappedNote, { shown: count(shown), total: count(total) }) : '';
        const seriesNote = shownSeries < seriesTotal ? interpolate(t.cappedSeriesNote, { shown: count(shownSeries), total: count(seriesTotal) }) : '';
        return html`<div class="body" part="body" data-slot="range-chart">
            <div class="controls" data-slot="range-chart-controls">
                <div class="switcher" role="group" aria-label=${t.chartType} data-slot="range-chart-switcher">
                    ${RANGE_CHART_TYPES.filter((option) => option !== 'stacked' || multiple).map(
                        (option) => html`<ge-button
                            size="sm"
                            data-type=${option}
                            variant=${option === type ? 'default' : 'outline'}
                            aria-pressed=${option === type ? 'true' : 'false'}
                            @click=${() => this.pickType(option)}
                            >${t[option]}</ge-button
                        >`,
                    )}
                </div>
                ${multiple && type !== 'stacked' ? this.seriesPicker(t, drawn, index) : nothing}
            </div>
            <div class="scroll" data-slot="range-chart-scroll">
                <div class="content">
                    <div
                        class="canvas"
                        @bar-click=${stop}
                        @bar-hover=${stop}
                        @slice-click=${stop}
                        @slice-hover=${stop}
                        @segment-click=${stop}
                        role="figure" aria-label=${this.chartLabel(t, data, type, index)} data-slot="range-chart-canvas">
                        ${this.chart(t, type, drawn)} ${this.dataTable(t, drawn, type, index, [rowsNote, type === 'stacked' ? seriesNote : ''].filter(Boolean).join(' '))}
                    </div>
                    ${rowsNote ? html`<p class="note" data-slot="range-chart-capped">${rowsNote}</p>` : nothing}
                    ${seriesNote ? html`<p class="note" data-slot="range-chart-capped-series">${seriesNote}</p>` : nothing}
                    ${pie?.droppedNegatives ? html`<p class="note" data-slot="range-chart-note">${t.negativeNote}</p>` : nothing}
                </div>
            </div>
        </div>`;
    }

    private seriesPicker(t: RangeChartLocale, drawn: NonNullable<GeDataTableRangeChart['drawnCache']>, index: number): TemplateResult {
        return html`<div class="series" data-slot="range-chart-series">
            <span id="series-label" class="series-label">${t.series}</span>
            <ge-select
                aria-labelledby="series-label"
                position="popper"
                .options=${drawn.options}
                .displayWith=${drawn.display}
                .value=${live(index)}
                @value-change=${this.onSeriesChange}
                @input=${stop}
                @change=${stop}
            ></ge-select>
        </div>`;
    }

    /** The inner chart's arrays for this data, type and series, the cached ones when nothing they depend on changed. */
    private drawnOf(t: RangeChartLocale, data: RangeChartData | null, type: RangeChartType, index: number): NonNullable<GeDataTableRangeChart['drawnCache']> {
        // the series' shown names (an unnamed one's fallback from the strings) are part of what is drawn
        const seriesNames = (data?.series ?? []).map((_, i) => seriesName(t, data?.series ?? [], i));
        const names = seriesNames.join('\u0000');
        const cached = this.drawnCache;
        if (cached && cached.data === data && cached.type === type && cached.index === index && cached.names === names) return cached;
        this.drawnCache = {
            data,
            type,
            index,
            names,
            seriesNames,
            options: seriesNames.map((_, i) => i),
            display: (option: unknown) => seriesNames[option as number] ?? '',
            table: dataTableOf(data, type, index),
            pie: type === 'pie' ? pieData(data, index) : null,
            bar: type === 'bar' ? barData(data, index) : [],
            stacked: type === 'stacked' ? stackedSeries(data).map((s, i) => ({ ...s, name: seriesNames[i] ?? s.name })) : [],
            categories: type === 'stacked' ? chartCategories(data) : [],
        };
        return this.drawnCache;
    }

    private chart(t: RangeChartLocale, type: RangeChartType, drawn: NonNullable<GeDataTableRangeChart['drawnCache']>): TemplateResult {
        const heading = this.headingOf(t);
        if (type === 'pie') return html`<ge-pie-chart heading=${heading} .data=${drawn.pie?.data ?? []} .size=${CHART_SIZE}></ge-pie-chart>`;
        if (type === 'stacked') {
            return html`<ge-stacked-bar-chart heading=${heading} .series=${drawn.stacked} .categories=${drawn.categories} .height=${CHART_SIZE}></ge-stacked-bar-chart>`;
        }
        return html`<ge-bar-chart heading=${heading} .data=${drawn.bar} .height=${CHART_SIZE}></ge-bar-chart>`;
    }

    private chartLabel(t: RangeChartLocale, data: RangeChartData | null, type: RangeChartType, index: number): string {
        const series = data?.series ?? [];
        // the names the picker, the legend and the data table show, an unnamed series' fallback included
        const shown = type === 'stacked' ? series.map((_, i) => i) : series.length > 0 ? [index] : [];
        const named = shown.map((i) => seriesName(t, series, i)).join(', ');
        return interpolate(named ? t.chartLabel : t.chartLabelNoSeries, { title: this.headingOf(t), type: t[type], series: named });
    }

    /**
     * The hidden table of what the chart draws (at most its first rows); `capped`, the visible notes when the range is larger than what
     * is charted (rows, columns), ends its caption, so the table's counts are not taken for the range's.
     */
    private dataTable(t: RangeChartLocale, drawn: NonNullable<GeDataTableRangeChart['drawnCache']>, type: RangeChartType, index: number, capped: string): TemplateResult | typeof nothing {
        const table = drawn.table;
        const headers = type === 'stacked' ? drawn.seriesNames : [drawn.seriesNames[index] ?? ''];
        if (table.rows.length === 0) return nothing;
        const own = table.rows.length < table.total ? interpolate(t.dataTableCapped, { shown: count(table.rows.length), total: count(table.total) }) : t.dataTable;
        const caption = capped ? interpolate(t.dataTableWithNote, { table: own, note: capped }) : own;
        // the wrapper is what is clipped: a table box does not shrink below its content
        return html`<div class="sr-only"><table data-slot="range-chart-data">
            <caption>${caption}</caption>
            <thead>
                <tr>
                    <th scope="col">${t.category}</th>
                    ${headers.map((name) => html`<th scope="col">${name}</th>`)}
                </tr>
            </thead>
            <tbody>
                ${table.rows.map(
                    (row) => html`<tr>
                        <th scope="row">${row.category}</th>
                        ${row.values.map((value) => html`<td>${cell(value)}</td>`)}
                    </tr>`,
                )}
            </tbody>
        </table></div>`;
    }
}
