import { describe, expect, it } from 'vitest';
import { BAR_RACE_CHART_LOCALES } from '../bar-race-chart/bar-race-chart.locales.js';
import { BENTO_GRID_LOCALES } from '../bento-grid/bento-grid.locales.js';
import { BREADCRUMB_LOCALES } from '../breadcrumb/breadcrumb.locales.js';
import { CAROUSEL_LOCALES } from '../carousel/carousel.locales.js';
import { CHART_BRUSH_LOCALES } from '../chart-brush/chart-brush.locales.js';
import { CHAT_LOCALES } from '../chat-input/chat-input.locales.js';
import { CHIP_LIST_LOCALES } from '../chip-list/chip-list.locales.js';
import { COLOR_PICKER_LOCALES } from '../color-picker/color-picker.locales.js';
import { COMBO_CHART_LOCALES } from '../combo-chart/combo-chart.locales.js';
import { CURRENCY_INPUT_LOCALES } from '../currency-input/currency-input.locales.js';
import { DURATION_INPUT_LOCALES } from '../duration-input/duration-input.locales.js';
import { FILE_UPLOAD_LOCALES } from '../file-upload/file-upload.locales.js';
import { INPUT_LOCALES } from '../input/input.locales.js';
import { KANBAN_LOCALES } from '../kanban/kanban.locales.js';
import { PAGINATION_LOCALES } from '../pagination/pagination.locales.js';
import { RATING_LOCALES } from '../rating/rating.locales.js';
import { RESIZABLE_LOCALES } from '../resizable/resizable.locales.js';
import { SHORTCUT_BINDINGS_DIALOG_LOCALES } from '../shortcut-bindings-dialog/shortcut-bindings-dialog.locales.js';
import { SIDEBAR_LOCALES } from '../sidebar/sidebar.locales.js';
import { SIGNATURE_PAD_LOCALES } from '../signature-pad/signature-pad.locales.js';
import { SORTABLE_LOCALES } from '../sortable/sortable.locales.js';
import { SPEED_DIAL_LOCALES } from '../speed-dial/speed-dial.locales.js';
import { SPINNER_LOCALES } from '../spinner/spinner.locales.js';
import { SPLIT_BUTTON_LOCALES } from '../split-button/split-button.locales.js';
import { TIME_PICKER_LOCALES } from '../time-picker/time-picker.locales.js';
import { WATERFALL_CHART_LOCALES } from '../waterfall-chart/waterfall-chart.locales.js';
import { CALENDAR_LOCALES, resolveCalendarLocale } from './calendar-locales.js';
import { COMMON_LOCALES, resolveCommonLocale } from './common-locales.js';

/**
 * The dictionaries the elements read their default accessible names from, each copied from shadcn-angular (#296 and the
 * dictionaries before it). The count is the number of keys the Angular dictionary has besides `code` and `rtl`, so a key
 * dropped in a copy fails here; the common dictionary is gil's subset of Angular's `COMMON_LOCALES`.
 */
type Dictionary = { code: string; rtl?: boolean } & Record<string, unknown>;
type Table = Record<string, Dictionary | undefined> & { en: Dictionary };
const TABLES: [string, Table, number][] = [
    ['bar-race-chart', BAR_RACE_CHART_LOCALES as never, 6],
    ['bento-grid', BENTO_GRID_LOCALES as never, 7],
    ['breadcrumb', BREADCRUMB_LOCALES as never, 2],
    ['calendar', CALENDAR_LOCALES as never, 14],
    ['carousel', CAROUSEL_LOCALES as never, 4],
    ['chart-brush', CHART_BRUSH_LOCALES as never, 3],
    ['chat', CHAT_LOCALES as never, 2],
    ['chip-list', CHIP_LIST_LOCALES as never, 1],
    ['color-picker', COLOR_PICKER_LOCALES as never, 28],
    ['combo-chart', COMBO_CHART_LOCALES as never, 2],
    ['common', COMMON_LOCALES as never, 18],
    ['currency-input', CURRENCY_INPUT_LOCALES as never, 1],
    ['duration-input', DURATION_INPUT_LOCALES as never, 1],
    ['file-upload', FILE_UPLOAD_LOCALES as never, 16],
    ['input', INPUT_LOCALES as never, 1],
    ['kanban', KANBAN_LOCALES as never, 56],
    ['pagination', PAGINATION_LOCALES as never, 4],
    ['rating', RATING_LOCALES as never, 2],
    ['resizable', RESIZABLE_LOCALES as never, 1],
    ['shortcut-bindings-dialog', SHORTCUT_BINDINGS_DIALOG_LOCALES as never, 17],
    ['sidebar', SIDEBAR_LOCALES as never, 4],
    ['signature-pad', SIGNATURE_PAD_LOCALES as never, 3],
    ['sortable', SORTABLE_LOCALES as never, 8],
    ['speed-dial', SPEED_DIAL_LOCALES as never, 1],
    ['spinner', SPINNER_LOCALES as never, 1],
    ['split-button', SPLIT_BUTTON_LOCALES as never, 1],
    ['time-picker', TIME_PICKER_LOCALES as never, 1],
    ['waterfall-chart', WATERFALL_CHART_LOCALES as never, 2],
];
const IDS = ['en', 'he', 'ar', 'de', 'fr', 'es', 'ja', 'zh', 'ru', 'pt'];
const keysOf = (dictionary: Dictionary) => Object.keys(dictionary).filter((key) => key !== 'code' && key !== 'rtl');
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

describe.each(TABLES)('%s locales', (_name, table, count) => {
    it('has the ten ids and the key count of the Angular dictionary', () => {
        expect(Object.keys(table).sort()).toEqual([...IDS].sort());
        expect(keysOf(table.en)).toHaveLength(count);
    });

    it.each(IDS)('%s has exactly the English keys, none empty, with the same placeholders', (id) => {
        const dictionary = table[id]!;
        expect(dictionary.code).toBe(id);
        expect(keysOf(dictionary).sort()).toEqual(keysOf(table.en).sort());
        for (const key of keysOf(table.en)) {
            const value = dictionary[key];
            const english = table.en[key];
            expect(typeof value, `${id}.${key}`).toBe(typeof english);
            if (typeof value === 'function') {
                for (const n of [1, 2, 5]) expect(String((value as (...args: unknown[]) => unknown)('Item', n, 3)).trim(), `${id}.${key}(${n})`).not.toBe('');
            } else if (typeof value === 'string') {
                expect(value.trim(), `${id}.${key}`).not.toBe('');
                expect(placeholders(value), `${id}.${key}`).toEqual(placeholders(english as string));
            } else expect(value, `${id}.${key}`).toBeTruthy();
        }
    });

    it('marks Hebrew and Arabic right-to-left and no other locale', () => {
        expect(IDS.filter((id) => table[id]!.rtl)).toEqual(['he', 'ar']);
    });
});

describe('the calendar and common resolvers', () => {
    it('fill a partial custom dictionary from English, keeping its code and never giving it English direction', () => {
        const custom = { code: 'xx', monthNames: CALENDAR_LOCALES.en.monthNames, dayNames: CALENDAR_LOCALES.en.dayNames, monthLabel: 'M' };
        const filled = resolveCalendarLocale(custom);
        expect(filled.monthLabel).toBe('M');
        expect(filled.yearLabel).toBe('Year');
        expect(filled.code).toBe('xx');
        expect('rtl' in filled).toBe(false);
        expect(resolveCalendarLocale(custom)).toBe(filled);
        expect(resolveCalendarLocale('he-IL').yearLabel).toBe(CALENDAR_LOCALES.he!.yearLabel);
        expect(resolveCalendarLocale('en')).toBe(CALENDAR_LOCALES.en);
        const unnamed = resolveCalendarLocale({ monthNames: CALENDAR_LOCALES.en.monthNames, dayNames: CALENDAR_LOCALES.en.dayNames } as never);
        expect(unnamed.code).toBe('');
        expect(unnamed.yearLabel).toBe('Year');

        const common = resolveCommonLocale({ code: 'xx', close: 'Shut' } as never);
        expect(common.close).toBe('Shut');
        expect(common.cancel).toBe('Cancel');
        expect(resolveCommonLocale('de_DE')).toBe(COMMON_LOCALES.de);
    });
});
