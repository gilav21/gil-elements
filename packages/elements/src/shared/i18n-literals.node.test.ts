import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findLiteralNames, isScannedSource, stringLiterals, withoutAllowed, withoutSubstitutions, type I18nAllowance, type I18nViolation } from './i18n-literals.js';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Literals that are not language, or not ours to translate. Every entry says why. */
const ALLOWED: readonly I18nAllowance[] = [
    {
        file: 'rich-text-editor/addons/tables/tables.ts',
        text: 'x',
        reason: 'The table-size grid names each cell "3x4": a dimension separator between two numbers, not a word.',
    },
    {
        file: 'rich-text-editor/addons/history/history.ts',
        text: 'Ctrl/Cmd + Shift + H',
        reason: 'A keyboard-shortcut tooltip in key notation, as the toolbar writes every shortcut; shadcn-angular allows the same one.',
    },
    ...['start', 'end'].map((text) => ({
        file: 'field-mapper/field-mapper.ts',
        text,
        reason: 'The side argument of itemName(side, item), which builds the name from the locale dictionary.',
    })),
];

const CHART_GAP =
    'A chart summary or point label built in English, as shadcn-angular still builds it (getChartSummary and the per-point labels its gate cannot see). It belongs to one pass over every chart summary.';
const ANGULAR_GAP = 'Still an English literal in shadcn-angular at the mirrored commit; it moves to a dictionary when Angular localizes it.';
const GIL_ONLY = 'A name shadcn-angular does not give at all (its control is unnamed), so there is no Angular dictionary key to mirror yet.';
const OTHER_OWNER = 'File-viewer parser output; that element is being changed in another pull request. Follow-up: `embeddedImage`/`pageImage`/`image` keys in FILE_VIEWER_LOCALES.';
const DATA_TABLE =
    'Data-table is being changed in other pull requests. Follow-up: read the calendar labels from the resolved CALENDAR_LOCALES dictionary, which now fills every label from English, instead of `?? literal`.';

/**
 * Accessible names that are language and are still English: open work, not exceptions. Remove an entry when its element
 * is localized; never add one to get a new literal past the gate.
 */
const KNOWN_GAPS: readonly I18nAllowance[] = [
    ...[
        ['area-chart/area-chart.ts', 'Area chart'],
        ['bar-chart-drilldown/bar-chart-drilldown.ts', 'Column chart with drilldown'],
        ['boxplot/boxplot.ts', ': outlier'],
        ['bubble-chart/bubble-chart.ts', 'Bubble chart'],
        ['calendar-heatmap/calendar-heatmap.ts', 'Calendar heatmap with  days.'],
        ['candlestick/candlestick.ts', ': open , high , low , close'],
        ['column-range-chart/column-range-chart.ts', ':  to'],
        ['column-range-chart/column-range-chart.ts', 'Column range chart'],
        ['funnel-chart/funnel-chart.ts', 'Funnel chart'],
        ['heatmap/heatmap.ts', 'Heatmap with  rows and  columns.'],
        ['line-chart/line-chart.ts', 'Line chart'],
        ['radar-chart/radar-chart.ts', 'Radar chart'],
        ['scatter-chart/scatter-chart.ts', 'Scatter chart'],
        ['stacked-bar-chart/stacked-bar-chart.ts', 'in :'],
        ['stacked-bar-chart/stacked-bar-chart.ts', 'Stacked column chart'],
    ].map(([file, text]) => ({ file: file!, text: text!, reason: CHART_GAP })),
    ...[
        ['bar-chart-drilldown/bar-chart-drilldown.ts', 'Back'],
        ['chip-list/chip-list.ts', 'Add item...'],
        ['date-picker/date-picker.ts', 'Pick a date'],
        ['date-picker/sub/date-range-picker.ts', 'Pick a date range'],
        ['pie-chart-drilldown/pie-chart-drilldown.ts', 'Back'],
        ['comparison-slider/comparison-slider.ts', '% before, % after'],
        ['emoji-picker/sub/emoji-picker-content.ts', 'Search emojis'],
        ['rich-text-editor/addons/actions/actions-form.ts', 'Select…'],
        ['rich-text-editor/addons/actions/presets-hover-card.ts', 'Hover card'],
        ['rich-text-editor/addons/actions/presets-linked-preview-dialog.ts', 'Preview + dialog'],
        ['rich-text-editor/addons/actions/presets-open-dialog.ts', 'Open dialog'],
        ['rich-text-editor/addons/images/images-utils.ts', 'Image'],
    ].map(([file, text]) => ({ file: file!, text: text!, reason: ANGULAR_GAP })),
    { file: 'phone-input/phone-input.ts', text: 'number', reason: GIL_ONLY },
    ...[
        ['file-viewer/parsers/pdf-parser.ts', 'Embedded image'],
        ['file-viewer/parsers/pdf-parser.ts', 'Page image'],
        ['file-viewer/parsers/pdf-readable/pdf-readable.ts', 'Page image'],
        ['file-viewer/parsers/pdf-readable/readable-emit.ts', 'Embedded image'],
        ['file-viewer/parsers/docx-to-editor-html.ts', 'image'],
    ].map(([file, text]) => ({ file: file!, text: text!, reason: OTHER_OWNER })),
    ...[
        ['data-table/data-table-filter-panels.ts', 'Today'],
        ['data-table/data-table-filter-panels.ts', 'Last 7 days'],
        ['data-table/data-table-filter-panels.ts', 'Last 30 days'],
        ['data-table/data-table-filter-panels.ts', 'This month'],
        ['data-table/sub/data-table-date-filter.ts', 'Today'],
        ['data-table/sub/data-table-date-filter.ts', 'Clear'],
        ['data-table/sub/data-table-date-range-filter.ts', 'Clear'],
    ].map(([file, text]) => ({ file: file!, text: text!, reason: DATA_TABLE })),
];

function scan(): I18nViolation[] {
    const files = (readdirSync(SRC, { recursive: true }) as string[]).map((file) => file.replaceAll('\\', '/')).filter(isScannedSource);
    return files.flatMap((file) => findLiteralNames(readFileSync(join(SRC, file), 'utf8').replaceAll('\r\n', '\n'), file));
}

const texts = (source: string) => findLiteralNames(source, 'x.ts').map((v) => `${v.where}: ${v.text}`);

describe('i18n gate: no literal accessible names in element sources', () => {
    const found = scan();

    it('finds none outside the documented allowances and known gaps', () => {
        const left = withoutAllowed(found, [...ALLOWED, ...KNOWN_GAPS]);
        expect(left.map((v) => `${v.file}:${v.line} ${v.where}: ${JSON.stringify(v.text)}`)).toEqual([]);
    });

    it('lists no allowance or gap that no longer matches anything, so a fixed literal leaves the list', () => {
        const stale = [...ALLOWED, ...KNOWN_GAPS].filter((a) => !found.some((v) => v.file === a.file && v.text === a.text));
        expect(stale.map((a) => `${a.file}: ${a.text}`)).toEqual([]);
    });

    it('explains every allowance and gap', () => {
        for (const entry of [...ALLOWED, ...KNOWN_GAPS]) expect(entry.reason.trim(), `${entry.file}: ${entry.text}`).not.toBe('');
    });
});

describe('the detector', () => {
    it('reads static naming attributes, the words around a bound value included', () => {
        expect(texts('html`<button aria-label="Close"></button><div title="Remove ${chip}"></div><i aria-label="${a}: ${b}"></i>`')).toEqual([
            'aria-label: Close',
            'title: Remove',
        ]);
    });

    it('reads a literal inside a bound naming attribute, but not an attribute read or a comparison operand', () => {
        expect(texts("html`<x aria-label=${this.label ?? 'Rating'} data-hint=${which === 'a' ? t.a : t.b} title=${this.getAttribute('title') ?? t.x}></x>`")).toEqual([
            'aria-label: Rating',
            'fallback: Rating',
        ]);
        expect(texts('html`<x aria-roledescription=${`slide ${n}`}></x>`')).toEqual(['aria-roledescription: slide']);
        expect(texts('html`<x aria-label=${t.name}></x>`')).toEqual([]);
    });

    it('reads setAttribute with a naming attribute', () => {
        expect(texts("this.setAttribute('aria-roledescription', 'carousel'); el.setAttribute('role', 'group');")).toEqual(['aria-roledescription: carousel']);
    });

    it('reads sr-only text, and skips a void or self-closing element', () => {
        expect(texts('html`<span class="sr-only">Toggle Sidebar</span><span class="sr-only">${t.close}</span>`')).toEqual(['sr-only: Toggle Sidebar']);
        expect(texts('html`<input class="sr-only" @change=${(e) => e.stopPropagation()} />next`')).toEqual([]);
    });

    it('reads English constructor defaults and fallbacks of naming members', () => {
        expect(texts("this.closeLabel = 'Close'; this.label = undefined; this.dragHandleLabel = `Drag`; this.value = 'x'; this.placeholder = 'Add item...';")).toEqual([
            'default of closeLabel: Close',
            'default of dragHandleLabel: Drag',
            'default of placeholder: Add item...',
        ]);
        expect(texts("const name = this.ariaLabel ?? 'Time'; return this.getAttribute('aria-label') ?? 'Search'; this.count ?? 'none';")).toEqual([
            'fallback: Time',
            'fallback: Search',
        ]);
        expect(texts("const alt = img.altText || 'image'; const name = this.closeLabel || 'Close'; const n = count || 'none';")).toEqual([
            'fallback: image',
            'fallback: Close',
        ]);
    });

    it('skips nested templates and substitutions when collecting literals', () => {
        expect(stringLiterals("a ? html`<b>Bold</b>` : 'Plain'")).toEqual(['Plain']);
        expect(withoutSubstitutions('Remove ${fn({ a: "}" })} now')).toBe('Remove  now');
    });

    it('scans element sources only', () => {
        expect(isScannedSource('spinner/spinner.ts')).toBe(true);
        for (const file of ['spinner/spinner.locales.ts', 'spinner/spinner.browser.test.ts', 'rich-text-editor/locales/he.ts', 'shared/calendar-locales.ts', 'css.d.ts'])
            expect(isScannedSource(file), file).toBe(false);
    });
});
