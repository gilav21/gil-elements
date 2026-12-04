import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LitElement } from 'lit';
import '@gilav21/elements-base/tokens.css';
import '../alert-dialog/define.js';
import '../banner/define.js';
import '../bento-grid/define.js';
import '../breadcrumb/define.js';
import '../calendar/define.js';
import '../carousel/define.js';
import '../chart-brush/define.js';
import '../chat-input/define.js';
import '../chip-list/define.js';
import '../combo-chart/define.js';
import '../command/define.js';
import '../currency-input/define.js';
import '../dialog/define.js';
import '../duration-input/define.js';
import '../input/define.js';
import '../kanban/define.js';
import '../pagination/define.js';
import '../rating/define.js';
import '../resizable/define.js';
import '../select/define.js';
import '../sheet/define.js';
import '../sidebar/define.js';
import '../signature-pad/define.js';
import '../sortable/define.js';
import '../speed-dial/define.js';
import '../spinner/define.js';
import '../split-button/define.js';
import '../time-picker/define.js';
import '../waterfall-chart/define.js';
import { BENTO_GRID_LOCALES } from '../bento-grid/bento-grid.locales.js';
import { BREADCRUMB_LOCALES } from '../breadcrumb/breadcrumb.locales.js';
import { CAROUSEL_LOCALES } from '../carousel/carousel.locales.js';
import { CHART_BRUSH_LOCALES } from '../chart-brush/chart-brush.locales.js';
import { CHAT_LOCALES } from '../chat-input/chat-input.locales.js';
import { CHIP_LIST_LOCALES } from '../chip-list/chip-list.locales.js';
import { COMBO_CHART_LOCALES } from '../combo-chart/combo-chart.locales.js';
import { CURRENCY_INPUT_LOCALES } from '../currency-input/currency-input.locales.js';
import { DURATION_INPUT_LOCALES } from '../duration-input/duration-input.locales.js';
import { INPUT_LOCALES } from '../input/input.locales.js';
import { KANBAN_LOCALES } from '../kanban/kanban.locales.js';
import { PAGINATION_LOCALES } from '../pagination/pagination.locales.js';
import { RATING_LOCALES } from '../rating/rating.locales.js';
import { RESIZABLE_LOCALES } from '../resizable/resizable.locales.js';
import { SIDEBAR_LOCALES } from '../sidebar/sidebar.locales.js';
import { SIGNATURE_PAD_LOCALES } from '../signature-pad/signature-pad.locales.js';
import { SORTABLE_LOCALES } from '../sortable/sortable.locales.js';
import { SPEED_DIAL_LOCALES } from '../speed-dial/speed-dial.locales.js';
import { SPINNER_LOCALES } from '../spinner/spinner.locales.js';
import { SPLIT_BUTTON_LOCALES } from '../split-button/split-button.locales.js';
import { TIME_PICKER_LOCALES } from '../time-picker/time-picker.locales.js';
import { WATERFALL_CHART_LOCALES } from '../waterfall-chart/waterfall-chart.locales.js';
import { CALENDAR_LOCALES } from './calendar-locales.js';
import { COMMON_LOCALES } from './common-locales.js';
import { interpolate } from './interpolate.js';
import { GePagination, GePaginationNext } from '../pagination/index.js';
import { mount } from '../test-utils.js';

/**
 * Every default accessible name an element renders comes from its locale dictionary. Each row renders on a page whose
 * `lang` is `he-IL` (a region tag, as pages set it, so the dictionary is found by its language) with no `locale` on the
 * element, collects the names it renders and expects each Hebrew entry among them, and none of the English ones. The
 * fields that format with their own `locale` get a German one: the value is written the German way, but the name still
 * follows the page.
 */
interface Row {
    readonly name: string;
    readonly markup: string;
    /** Runs after mounting, before the names are read (properties that have no attribute). */
    readonly setup?: (page: HTMLElement) => void | Promise<void>;
    readonly he: string[];
    readonly en: string[];
}

const he = <T>(table: Record<string, T | undefined>) => table['he']!;
const en = <T>(table: Record<string, T | undefined> & { en: T }) => table.en;
const NAMING = ['aria-label', 'aria-roledescription', 'aria-valuetext', 'title', 'placeholder'];

/** Every name, role description, tooltip and placeholder under `root`, shadow roots included, plus sr-only, paragraph and button text. */
function names(root: Element | ShadowRoot, out: string[] = []): string[] {
    const elements = root instanceof Element ? [root, ...root.querySelectorAll('*')] : [...root.querySelectorAll('*')];
    for (const el of elements) {
        for (const attribute of NAMING) {
            const value = el.getAttribute(attribute);
            if (value) out.push(value);
        }
        if (el.classList.contains('sr-only') || /^(?:button|p|span|ge-button|ge-alert-dialog-(?:cancel|action))$/.test(el.localName))
            out.push((el.textContent ?? '').trim());
        if (el.shadowRoot && el !== root) names(el.shadowRoot, out);
    }
    if (root instanceof Element && root.shadowRoot) names(root.shadowRoot, out);
    return out;
}

async function settle(page: HTMLElement): Promise<void> {
    for (let i = 0; i < 3; i++) {
        const lit = [...page.querySelectorAll('*')].filter((el): el is LitElement => 'updateComplete' in el);
        await Promise.all(lit.map((el) => el.updateComplete));
        await new Promise((resolve) => requestAnimationFrame(resolve));
    }
}

const ROWS: Row[] = [
    { name: 'spinner', markup: '<ge-spinner></ge-spinner>', he: [he(SPINNER_LOCALES).loading], en: [en(SPINNER_LOCALES).loading] },
    { name: 'split-button', markup: '<ge-split-button label="Save"></ge-split-button>', he: [he(SPLIT_BUTTON_LOCALES).moreOptions], en: [en(SPLIT_BUTTON_LOCALES).moreOptions] },
    { name: 'time-picker formatted in German', markup: '<ge-time-picker locale="de-DE"></ge-time-picker>', he: [he(TIME_PICKER_LOCALES).time], en: [en(TIME_PICKER_LOCALES).time] },
    {
        name: 'currency-input formatted in German',
        markup: '<ge-currency-input locale="de-DE" currency="EUR"></ge-currency-input>',
        he: [he(CURRENCY_INPUT_LOCALES).amount],
        en: [en(CURRENCY_INPUT_LOCALES).amount],
    },
    {
        name: 'duration-input formatted in German',
        markup: '<ge-duration-input locale="de-DE"></ge-duration-input>',
        he: [he(DURATION_INPUT_LOCALES).duration],
        en: [en(DURATION_INPUT_LOCALES).duration],
    },
    {
        name: 'input, clearable and loading',
        markup: '<ge-input clearable loading value="x"></ge-input>',
        he: [he(INPUT_LOCALES).clear, he(SPINNER_LOCALES).loading],
        en: [en(INPUT_LOCALES).clear, en(SPINNER_LOCALES).loading],
    },
    {
        name: 'chart-brush',
        markup: '<ge-chart-brush></ge-chart-brush>',
        setup: (page) => {
            (page.firstElementChild as HTMLElement & { selection: unknown }).selection = { start: 40, end: 200 };
        },
        he: [he(CHART_BRUSH_LOCALES).zoomBrush, he(CHART_BRUSH_LOCALES).resetZoom, he(CHART_BRUSH_LOCALES).reset],
        en: [en(CHART_BRUSH_LOCALES).zoomBrush, en(CHART_BRUSH_LOCALES).resetZoom],
    },
    { name: 'chat-input', markup: '<ge-chat-input></ge-chat-input>', he: [he(CHAT_LOCALES).sendMessage, he(CHAT_LOCALES).typeMessage], en: [en(CHAT_LOCALES).sendMessage, en(CHAT_LOCALES).typeMessage] },
    {
        name: 'chip-list',
        markup: '<ge-chip-list></ge-chip-list>',
        setup: (page) => {
            (page.firstElementChild as HTMLElement & { value: string[] }).value = ['Angular'];
        },
        he: [interpolate(he(CHIP_LIST_LOCALES).removeItem, { item: 'Angular' })],
        en: [interpolate(en(CHIP_LIST_LOCALES).removeItem, { item: 'Angular' })],
    },
    {
        name: 'resizable-handle',
        markup: '<ge-resizable-panel-group style="width:400px;height:200px"><ge-resizable-panel>A</ge-resizable-panel><ge-resizable-handle></ge-resizable-handle><ge-resizable-panel>B</ge-resizable-panel></ge-resizable-panel-group>',
        he: [he(RESIZABLE_LOCALES).resizeHandle],
        en: [en(RESIZABLE_LOCALES).resizeHandle],
    },
    {
        name: 'sidebar trigger and rail',
        markup: '<ge-sidebar-provider><ge-sidebar><ge-sidebar-rail></ge-sidebar-rail></ge-sidebar><ge-sidebar-trigger></ge-sidebar-trigger></ge-sidebar-provider>',
        he: [he(SIDEBAR_LOCALES).toggleSidebar, he(SIDEBAR_LOCALES).collapseSidebar],
        en: [en(SIDEBAR_LOCALES).toggleSidebar, en(SIDEBAR_LOCALES).collapseSidebar, 'Toggle Sidebar'],
    },
    {
        name: 'signature-pad',
        markup: '<ge-signature-pad></ge-signature-pad>',
        he: [he(SIGNATURE_PAD_LOCALES).signature, he(SIGNATURE_PAD_LOCALES).undo, he(SIGNATURE_PAD_LOCALES).clear],
        en: [en(SIGNATURE_PAD_LOCALES).signature, en(SIGNATURE_PAD_LOCALES).undo],
    },
    {
        name: 'speed-dial trigger',
        markup: '<ge-speed-dial><ge-speed-dial-trigger>+</ge-speed-dial-trigger><ge-speed-dial-menu label="Actions"></ge-speed-dial-menu></ge-speed-dial>',
        he: [he(SPEED_DIAL_LOCALES).toggleSpeedDial],
        en: [en(SPEED_DIAL_LOCALES).toggleSpeedDial],
    },
    {
        name: 'breadcrumb with an ellipsis',
        markup: '<ge-breadcrumb><ge-breadcrumb-ellipsis></ge-breadcrumb-ellipsis></ge-breadcrumb>',
        he: [he(BREADCRUMB_LOCALES).breadcrumb, he(BREADCRUMB_LOCALES).more],
        en: [en(BREADCRUMB_LOCALES).breadcrumb, en(BREADCRUMB_LOCALES).more],
    },
    {
        name: 'pagination, quick form',
        markup: '<ge-pagination total-pages="20" current-page="10"></ge-pagination>',
        he: [he(PAGINATION_LOCALES).pagination, he(PAGINATION_LOCALES).previous, he(PAGINATION_LOCALES).next, he(PAGINATION_LOCALES).morePages],
        en: [en(PAGINATION_LOCALES).pagination, en(PAGINATION_LOCALES).previous, en(PAGINATION_LOCALES).morePages],
    },
    {
        name: 'rating',
        markup: '<ge-rating max="5"></ge-rating>',
        he: [he(RATING_LOCALES).rating, interpolate(he(RATING_LOCALES).rateAriaLabel, { n: 1, total: 5 })],
        en: [en(RATING_LOCALES).rating, interpolate(en(RATING_LOCALES).rateAriaLabel, { n: 1, total: 5 })],
    },
    {
        name: 'bento-grid',
        markup: '<ge-bento-grid cols="4" style="width:440px"></ge-bento-grid>',
        setup: (page) => {
            (page.firstElementChild as HTMLElement & { items: unknown[] }).items = [{ id: 'a', x: 1, y: 1, cols: 2, rows: 1, content: 'A' }];
        },
        he: [he(BENTO_GRID_LOCALES).itemOptions, he(BENTO_GRID_LOCALES).dragToReorder],
        en: [en(BENTO_GRID_LOCALES).itemOptions, en(BENTO_GRID_LOCALES).dragToReorder],
    },
    {
        name: 'carousel',
        markup: '<ge-carousel style="display:block;width:300px"><ge-carousel-content><ge-carousel-item>One</ge-carousel-item><ge-carousel-item>Two</ge-carousel-item></ge-carousel-content><ge-carousel-previous></ge-carousel-previous><ge-carousel-next></ge-carousel-next></ge-carousel>',
        he: [he(CAROUSEL_LOCALES).carousel, he(CAROUSEL_LOCALES).slide, he(CAROUSEL_LOCALES).previousSlide, he(CAROUSEL_LOCALES).nextSlide],
        en: [en(CAROUSEL_LOCALES).carousel, en(CAROUSEL_LOCALES).slide, en(CAROUSEL_LOCALES).previousSlide],
    },
    {
        name: 'calendar with month and year selects',
        markup: '<ge-calendar show-month-select show-year-select></ge-calendar>',
        he: [he(CALENDAR_LOCALES).monthLabel!, he(CALENDAR_LOCALES).yearLabel!, he(CALENDAR_LOCALES).prevMonthLabel!],
        en: [en(CALENDAR_LOCALES).monthLabel!, en(CALENDAR_LOCALES).yearLabel!],
    },
    {
        name: 'combo-chart and waterfall-chart summaries',
        markup: '<ge-combo-chart></ge-combo-chart><ge-waterfall-chart></ge-waterfall-chart>',
        setup: (page) => {
            const [combo, waterfall] = [...page.children] as (HTMLElement & Record<string, unknown>)[];
            combo!['barSeries'] = [{ name: 'Sales', data: [{ label: 'Q1', value: 1 }, { label: 'Q2', value: 2 }] }];
            waterfall!['data'] = [{ name: 'Start', value: 10 }, { name: 'Gain', value: 5 }];
        },
        he: [he(COMBO_CHART_LOCALES).summary(2), he(WATERFALL_CHART_LOCALES).summary(2)],
        en: [en(COMBO_CHART_LOCALES).summary(2), en(WATERFALL_CHART_LOCALES).summary(2)],
    },
    {
        name: 'kanban-column placed by hand',
        markup: '<ge-kanban-column column-id="todo" heading="To do"></ge-kanban-column>',
        he: [he(KANBAN_LOCALES).addCard, he(KANBAN_LOCALES).collapseColumn, he(KANBAN_LOCALES).noCardsYet],
        en: [en(KANBAN_LOCALES).addCard, en(KANBAN_LOCALES).collapseColumn, en(KANBAN_LOCALES).noCardsYet],
    },
    {
        name: 'dialog, sheet and alert-dialog',
        markup: `<ge-dialog open><ge-dialog-content heading="D"></ge-dialog-content></ge-dialog>
            <ge-sheet open><ge-sheet-content heading="S"></ge-sheet-content></ge-sheet>
            <ge-alert-dialog open><ge-alert-dialog-content heading="A"></ge-alert-dialog-content></ge-alert-dialog>`,
        he: [he(COMMON_LOCALES).close, he(COMMON_LOCALES).cancel, he(COMMON_LOCALES).continue],
        en: [en(COMMON_LOCALES).close, en(COMMON_LOCALES).cancel, en(COMMON_LOCALES).continue],
    },
    { name: 'banner', markup: '<ge-banner dismissible message="Hi"></ge-banner>', he: [he(COMMON_LOCALES).close], en: [en(COMMON_LOCALES).close] },
    {
        name: 'command input',
        markup: '<ge-command><ge-command-input></ge-command-input></ge-command>',
        he: [he(COMMON_LOCALES).search, he(COMMON_LOCALES).searchPlaceholder],
        en: [en(COMMON_LOCALES).search, en(COMMON_LOCALES).searchPlaceholder],
    },
    {
        name: 'select without a placeholder',
        markup: '<ge-select><ge-select-trigger><ge-select-value></ge-select-value></ge-select-trigger><ge-select-content><ge-select-item value="a">A</ge-select-item></ge-select-content></ge-select>',
        he: [he(COMMON_LOCALES).selectPlaceholder],
        en: [en(COMMON_LOCALES).selectPlaceholder],
    },
    {
        name: 'sortable item',
        markup: '<ge-sortable><ge-sortable-item>A</ge-sortable-item></ge-sortable>',
        he: [he(SORTABLE_LOCALES).itemRoleDescription],
        en: [en(SORTABLE_LOCALES).itemRoleDescription],
    },
];

describe('default accessible names follow the page language', () => {
    beforeEach(() => {
        document.documentElement.lang = 'he-IL';
    });
    afterEach(() => {
        document.documentElement.lang = '';
    });

    it.each(ROWS)('$name', async (row) => {
        const page = await mount(row.markup);
        await row.setup?.(page);
        await settle(page);
        const found = names(page);
        for (const name of row.he) expect(found, name).toContain(name);
        for (const name of row.en) expect(found, name).not.toContain(name);
    });

    it('lets an explicit attribute win over the dictionary', async () => {
        const page = await mount('<ge-spinner label="Saving"></ge-spinner><ge-split-button label="Save" dropdown-label="More"></ge-split-button><ge-resizable-panel-group><ge-resizable-panel>A</ge-resizable-panel><ge-resizable-handle aria-label="Split"></ge-resizable-handle><ge-resizable-panel>B</ge-resizable-panel></ge-resizable-panel-group>');
        await settle(page);
        const found = names(page);
        expect(found).toEqual(expect.arrayContaining(['Saving', 'More', 'Split']));
        expect(found).not.toContain(he(SPINNER_LOCALES).loading);
    });

    it("gives a hand-placed part its parent's locale, and follows a change to it", async () => {
        document.documentElement.lang = 'en';
        const page = await mount(`<ge-breadcrumb locale="he"><ge-breadcrumb-ellipsis></ge-breadcrumb-ellipsis></ge-breadcrumb>
            <ge-pagination locale="de"><ge-pagination-previous></ge-pagination-previous><ge-pagination-ellipsis></ge-pagination-ellipsis><ge-pagination-next locale="fr"></ge-pagination-next></ge-pagination>`);
        await settle(page);
        let found = names(page);
        expect(found).toContain(he(BREADCRUMB_LOCALES).more);
        expect(found).toContain(PAGINATION_LOCALES['de']!.previous);
        expect(found).toContain(PAGINATION_LOCALES['de']!.morePages);
        expect(found).toContain(PAGINATION_LOCALES['fr']!.next);

        page.querySelector<HTMLElement & { locale: unknown }>('ge-pagination')!.locale = 'ja';
        await settle(page);
        found = names(page);
        expect(found).toContain(PAGINATION_LOCALES['ja']!.previous);
        expect(found).toContain(PAGINATION_LOCALES['ja']!.morePages);
        expect(found).toContain(PAGINATION_LOCALES['fr']!.next);
    });

    it('finds the parent by class, not tag name, so a set under another prefix inherits too', async () => {
        document.documentElement.lang = 'en';
        if (!customElements.get('xl-pagination')) {
            customElements.define('xl-pagination', class extends GePagination {});
            customElements.define('xl-pagination-next', class extends GePaginationNext {});
        }
        const page = await mount('<xl-pagination locale="he"><xl-pagination-next></xl-pagination-next></xl-pagination>');
        await settle(page);
        expect(names(page)).toContain(he(PAGINATION_LOCALES).next);
        page.querySelector<HTMLElement & { locale: unknown }>('xl-pagination')!.locale = 'de';
        await settle(page);
        expect(names(page)).toContain(PAGINATION_LOCALES['de']!.next);
    });

    it("gives a hand-placed kanban column its board's locale", async () => {
        document.documentElement.lang = 'en';
        const page = await mount('<ge-kanban locale="he"><ge-kanban-column column-id="todo" heading="To do"></ge-kanban-column></ge-kanban>');
        await settle(page);
        const column = page.querySelector('ge-kanban-column')!;
        expect(names(column)).toContain(he(KANBAN_LOCALES).addCard);
        expect(names(column)).not.toContain(en(KANBAN_LOCALES).addCard);
    });

    it('renames the slides when the carousel locale changes', async () => {
        const page = await mount('<ge-carousel style="display:block;width:300px"><ge-carousel-content><ge-carousel-item>One</ge-carousel-item></ge-carousel-content></ge-carousel>');
        await settle(page);
        const slide = page.querySelector('ge-carousel-item')!;
        expect(slide.getAttribute('aria-roledescription')).toBe(he(CAROUSEL_LOCALES).slide);
        page.querySelector<HTMLElement & { locale: unknown }>('ge-carousel')!.locale = 'de';
        await settle(page);
        expect(slide.getAttribute('aria-roledescription')).toBe(CAROUSEL_LOCALES['de']!.slide);
    });

    it("names the calendar's month and year selects, listbox included, and speaks the owner's language in nested parts", async () => {
        document.documentElement.lang = 'en';
        const page = await mount(`<ge-calendar locale="he" show-month-select show-year-select></ge-calendar>
            <ge-select locale="de"><ge-select-trigger loading></ge-select-trigger></ge-select>
            <ge-sidebar-provider><ge-sidebar locale="he"><ge-sidebar-rail></ge-sidebar-rail></ge-sidebar></ge-sidebar-provider>`);
        await settle(page);
        const selects = [...page.querySelector('ge-calendar')!.shadowRoot!.querySelectorAll('ge-select')];
        expect(selects.map((s) => s.getAttribute('aria-label'))).toEqual([he(CALENDAR_LOCALES).monthLabel, he(CALENDAR_LOCALES).yearLabel]);
        for (const select of selects) expect(select.querySelector('ge-select-content')!.getAttribute('aria-label')).toBe(select.getAttribute('aria-label'));
        expect(names(page.querySelector('ge-select')!)).toContain(SPINNER_LOCALES['de']!.loading);
        expect(names(page.querySelector('ge-sidebar-rail')!)).toContain(he(SIDEBAR_LOCALES).collapseSidebar);

        page.querySelector<HTMLElement & { locale: unknown }>('ge-sidebar')!.locale = 'de';
        await settle(page);
        expect(names(page.querySelector('ge-sidebar-rail')!)).toContain(SIDEBAR_LOCALES['de']!.collapseSidebar);
    });

    it('lets a locale attribute or a custom dictionary win over the page language', async () => {
        const page = await mount('<ge-spinner locale="de"></ge-spinner><ge-chart-brush id="custom"></ge-chart-brush>');
        const brush = page.querySelector<HTMLElement & { locale: unknown }>('#custom')!;
        brush.locale = { code: 'xx', zoomBrush: 'Zoomer' };
        await settle(page);
        const found = names(page);
        expect(found).toContain(SPINNER_LOCALES['de']!.loading);
        expect(found).toContain('Zoomer');
    });
});
