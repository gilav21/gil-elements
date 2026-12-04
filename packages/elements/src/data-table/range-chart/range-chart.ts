import { html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { UiElement } from '@gilav21/elements-base';
import type { ChartSeries } from '../../shared/chart/chart.types.js';
import {
    barData,
    chartCategories,
    dataTableOf,
    effectiveChartType,
    hasMultipleSeries,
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

/** A series' name, or the numbered fallback for one without (a column with an empty header). */
const seriesName = (t: RangeChartLocale, series: readonly { name: string }[], index: number): string =>
    series[index]?.name || interpolate(t.seriesFallback, { n: index + 1 });

/**
 * A dialog that charts a data-table range selection: bar, pie or (with several series) stacked bars. Give it the table's
 * `range-chart-open` detail as `payload` and open it, or set `for` to the table's id and it does both itself when the range
 * readout's Chart button is pressed. It imports nothing of the table.
 *
 * Bar and pie chart one series, the first unless the series picker (shown with several series) says otherwise. A pie leaves out
 * negative values and says so. The chart is a named figure with a visually hidden data table of what it draws (at most 50 rows).
 *
 * `heading` is not called `title` (Angular's input) because `title` is a native attribute: the browser would show it as a tooltip.
 *
 * @fires open-change - The user closed the dialog, or `for`'s table opened it; `detail` is the new state. Setting `open` yourself does not fire it.
 * @fires chart-type-change - The user picked another chart type; `detail` is the type.
 * @fires series-change - The user picked another series for the bar and pie chart; `detail` is its index.
 * @attr {boolean} open - Whether the dialog is showing.
 * @attr {string} heading - Dialog title; defaults to the locale's "Chart".
 * @attr {'bar' | 'pie' | 'stacked'} chart-type - The chart drawn. `stacked` with a single series draws a bar chart.
 * @attr {number} series-index - The series the bar and pie chart draw; out of range means the first. A new range keeps it when it has
 * that series and sets it to the first (without `series-change`) when it has not, so it always names the series drawn.
 * @attr {string} for - Id of a `ge-data-table` in the same document or shadow root, or in an open shadow root inside it: its
 * `range-chart-open` sets `payload` and opens the dialog. A table inside a closed shadow root is not found; give `payload` and `open` there.
 * @attr {string} locale - Locale id (or, as a property, a partial dictionary); an unknown id or none means the page's `lang` (`<html lang>`),
 * then `en`, as the table resolves its own, and it follows a later `lang` change.
 * @prop {RangeChartData | null} payload - The categories and series to chart; the table's `RangeChartPayload` fits.
 * @csspart body - The wrapper of the switcher, the chart and the note (Angular's `class` input lands here).
 */
export class GeDataTableRangeChart extends UiElement {
    static override readonly styles = [UiElement.styles, unsafeCSS(css)];
    static override readonly properties = {
        payload: { attribute: false },
        open: { type: Boolean, reflect: true },
        heading: {},
        chartType: { attribute: 'chart-type', reflect: true },
        seriesIndex: { type: Number, attribute: 'series-index' },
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
    /** Watches the page's `lang`, which the strings follow when no `locale` names a dictionary. */
    private langObserver: MutationObserver | null = null;
    /** Watches the chart area and its content, to make it scroll only when the content does not fit (see `fitScroll`). */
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
        const html = this.ownerDocument?.documentElement;
        if (html && typeof MutationObserver === 'function') {
            this.langObserver = new MutationObserver(() => this.requestUpdate());
            this.langObserver.observe(html, { attributes: true, attributeFilter: ['lang'] });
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
    }

    protected override willUpdate(changed: PropertyValues<this>): void {
        // A new payload keeps the picked series index when the range has that series, and stores the first when it has not: the stored
        // index is then the one drawn, so a pick of the shown series (the picker fires nothing for its current value) is not lost later.
        // An index set out of range against the payload is stored as the first too, for the same reason.
        if ((changed.has('payload') || changed.has('seriesIndex')) && this.payload) this.seriesIndex = seriesIndexOf(this.payload, this.seriesIndex);
        if (changed.has('for') && this.isConnected) this.listen();
    }

    protected override updated(): void {
        const scroll = this.shadowRoot?.querySelector<HTMLElement>('[data-slot="range-chart-scroll"]') ?? null;
        if (scroll !== this.observedScroll) {
            this.scrollObserver?.disconnect();
            this.observedScroll = scroll;
            if (scroll && typeof ResizeObserver === 'function') {
                this.scrollObserver ??= new ResizeObserver(() => this.fitScroll());
                this.scrollObserver.observe(scroll);
            }
        }
        // children come and go (the pie's note): observing one already observed does nothing
        if (scroll && this.scrollObserver) for (const child of scroll.children) this.scrollObserver.observe(child);
        this.fitScroll();
    }

    /**
     * The chart area scrolls only on a viewport too short for it: a scroll container clips what the charts draw outside their box
     * (a tooltip below a short bar, or right of a long name), so while the content fits it stays unclipped. Its children's own heights
     * are measured, not `scrollHeight`, which a shown tooltip would inflate.
     */
    private fitScroll(): void {
        const scroll = this.observedScroll;
        if (!scroll) return;
        const children = [...scroll.children] as HTMLElement[];
        const gap = Number.parseFloat(getComputedStyle(scroll).rowGap) || 0;
        const content = children.reduce((sum, child) => sum + child.offsetHeight, 0) + gap * Math.max(0, children.length - 1);
        scroll.toggleAttribute('data-scroll', content > scroll.clientHeight + 1);
    }

    /** Listens on the root node rather than on the table, so a table mounted, replaced or given its id after this element still works. */
    private listen(): void {
        this.unlisten();
        if (!this.for) return;
        const root = this.getRootNode();
        if (!(root instanceof Document || root instanceof ShadowRoot)) return;
        this.source = root;
        root.addEventListener('range-chart-open', this.onRangeChartOpen);
    }

    private unlisten(): void {
        this.source?.removeEventListener('range-chart-open', this.onRangeChartOpen);
        this.source = null;
    }

    private readonly onRangeChartOpen = (event: Event): void => {
        // the original target (first in the composed path), not the retargeted one: a table inside a nested shadow root is found
        // too, while an ancestor that happens to carry the id is not
        const origin = event.composedPath()[0];
        if (!this.for || !(origin instanceof Element) || origin.id !== this.for) return;
        const detail = (event as CustomEvent<RangeChartData | null>).detail;
        // a malformed detail (no categories or series array) would break every render after it
        if (!detail || !Array.isArray(detail.categories) || !Array.isArray(detail.series)) return;
        this.payload = detail;
        this.setOpen(true);
    };

    private setOpen(next: boolean): void {
        if (this.open === next) return;
        this.open = next;
        this.dispatchEvent(new CustomEvent<boolean>('open-change', { detail: next, bubbles: true, composed: true }));
    }

    private get text(): RangeChartLocale {
        // the page's language, as the table takes it (a shadow root has no `lang` to inherit); a server render has no document
        return pickLocale(RANGE_CHART_LOCALES, this.locale as string | RangeChartLocale, this.ownerDocument?.documentElement?.lang ?? '');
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
            <ge-dialog-content heading=${this.heading || t.title} close-label=${t.close}>
                ${this.open ? this.body(t) : nothing}
            </ge-dialog-content>
        </ge-dialog>`;
    }

    private body(t: RangeChartLocale): TemplateResult {
        const payload = this.payload;
        const type = effectiveChartType(payload, this.chartType);
        const index = seriesIndexOf(payload, this.seriesIndex);
        const multiple = hasMultipleSeries(payload);
        const pie = type === 'pie' ? pieData(payload, index) : null;
        return html`<div class="body" part="body" data-slot="range-chart">
            <div class="controls">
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
                ${multiple && type !== 'stacked' ? this.seriesPicker(t, index) : nothing}
            </div>
            <div class="scroll" data-slot="range-chart-scroll">
                <div class="canvas" role="figure" aria-label=${this.chartLabel(t, type, index)} data-slot="range-chart-canvas">
                    ${this.chart(type, index, pie)} ${this.dataTable(t, type, index)}
                </div>
                ${pie?.droppedNegatives ? html`<p class="note" data-slot="range-chart-note">${t.negativeNote}</p>` : nothing}
            </div>
        </div>`;
    }

    private seriesPicker(t: RangeChartLocale, index: number): TemplateResult {
        const series = this.payload?.series ?? [];
        return html`<div class="series" data-slot="range-chart-series">
            <span id="series-label" class="series-label">${t.series}</span>
            <ge-select
                aria-labelledby="series-label"
                position="popper"
                .options=${series.map((_, i) => i)}
                .displayWith=${(option: unknown) => seriesName(t, series, option as number)}
                .value=${live(index)}
                @value-change=${this.onSeriesChange}
                @input=${stop}
                @change=${stop}
            ></ge-select>
        </div>`;
    }

    private chart(type: RangeChartType, index: number, pie: ReturnType<typeof pieData> | null): TemplateResult {
        const heading = this.heading || this.text.title;
        if (type === 'pie') return html`<ge-pie-chart heading=${heading} .data=${pie?.data ?? []} .size=${CHART_SIZE}></ge-pie-chart>`;
        if (type === 'stacked') {
            const t = this.text;
            const series: ChartSeries[] = stackedSeries(this.payload).map((s, i) => ({ ...s, name: seriesName(t, this.payload?.series ?? [], i) }));
            return html`<ge-stacked-bar-chart heading=${heading} .series=${series} .categories=${chartCategories(this.payload)} .height=${CHART_SIZE}></ge-stacked-bar-chart>`;
        }
        return html`<ge-bar-chart heading=${heading} .data=${barData(this.payload, index)} .height=${CHART_SIZE}></ge-bar-chart>`;
    }

    private chartLabel(t: RangeChartLocale, type: RangeChartType, index: number): string {
        const series = this.payload?.series ?? [];
        // the names the picker, the legend and the data table show, an unnamed series' fallback included
        const shown = type === 'stacked' ? series.map((_, i) => i) : series.length > 0 ? [index] : [];
        const named = shown.map((i) => seriesName(t, series, i)).join(', ');
        return interpolate(named ? t.chartLabel : t.chartLabelNoSeries, { title: this.heading || t.title, type: t[type], series: named });
    }

    private dataTable(t: RangeChartLocale, type: RangeChartType, index: number): TemplateResult | typeof nothing {
        const table = dataTableOf(this.payload, type, index);
        if (table.rows.length === 0) return nothing;
        const caption = table.rows.length < table.total ? interpolate(t.dataTableCapped, { shown: table.rows.length, total: table.total }) : t.dataTable;
        // the wrapper is what is clipped: a table box does not shrink below its content
        return html`<div class="sr-only"><table data-slot="range-chart-data">
            <caption>${caption}</caption>
            <thead>
                <tr>
                    <th scope="col">${t.category}</th>
                    ${table.columns.map((name, i) => html`<th scope="col">${name || interpolate(t.seriesFallback, { n: (type === 'stacked' ? i : index) + 1 })}</th>`)}
                </tr>
            </thead>
            <tbody>
                ${table.rows.map(
                    (row) => html`<tr>
                        <th scope="row">${row.category}</th>
                        ${row.values.map((value) => html`<td>${value}</td>`)}
                    </tr>`,
                )}
            </tbody>
        </table></div>`;
    }
}
