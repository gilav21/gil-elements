import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveAddonLocale } from '../../shared/addon-locale.js';
import { EXPORT_LOCALES } from '../addons/export/export-locale.js';
import { DATA_TABLE_LOCALES, resolveDataTableLocale } from '../data-table.locales.js';
import { RANGE_CHART_LOCALES } from '../range-chart/range-chart-locale.js';
import * as he from './he.js';
import * as ar from './ar.js';
import * as de from './de.js';
import * as fr from './fr.js';
import * as es from './es.js';
import * as ja from './ja.js';
import * as zh from './zh.js';
import * as ru from './ru.js';
import * as pt from './pt.js';

/** Every language Angular's data table ships a dictionary for, besides English. */
const LANGUAGES = ['he', 'ar', 'de', 'fr', 'es', 'ja', 'zh', 'ru', 'pt'] as const;

/** The tables a locale module fills, each with its English reference. */
const TABLES = {
    core: DATA_TABLE_LOCALES,
    export: EXPORT_LOCALES,
    'range-chart': RANGE_CHART_LOCALES,
} as const satisfies Record<string, Record<string, object | undefined> & { en: object }>;

/** The name a module exports each table's dictionary under, before the language: `dataTableHe`, `exportHe`, `rangeChartHe`. */
const EXPORT_PREFIX: Record<keyof typeof TABLES, string> = { core: 'dataTable', export: 'export', 'range-chart': 'rangeChart' };

/** Each module's exports, by language. */
const exported: Record<string, Record<string, unknown>> = { he, ar, de, fr, es, ja, zh, ru, pt };

/** `[path, value]` of every leaf string, nested dictionaries flattened (`advancedFilter.operators.gt`); `code` and `rtl` are not text. */
function leaves(dictionary: object, prefix = ''): [string, unknown][] {
    return Object.entries(dictionary).flatMap(([key, value]): [string, unknown][] => {
        if (prefix === '' && (key === 'code' || key === 'rtl')) return [];
        const path = prefix + key;
        return typeof value === 'object' && value !== null ? leaves(value, `${path}.`) : [[path, value]];
    });
}

const placeholders = (text: string): string[] => [...new Set(text.match(/\{[a-z]+\}/gi) ?? [])].sort((a, b) => a.localeCompare(b));

describe('the data-table locale modules', () => {
    it('cover exactly the languages there are modules for', () => {
        const modules = readdirSync(new URL('.', import.meta.url))
            .filter((name) => /^[a-z-]+\.ts$/.test(name))
            .map((name) => name.replace(/\.ts$/, ''));
        expect(modules.sort((a, b) => a.localeCompare(b))).toEqual([...LANGUAGES].sort((a, b) => a.localeCompare(b)));
    });

    describe.each(LANGUAGES)('%s', (code) => {
        it.each(Object.keys(TABLES))('registers its %s dictionary with every key English has, and no other', (name) => {
            const table = TABLES[name as keyof typeof TABLES] as Record<string, object | undefined> & { en: object };
            expect(table[code], 'registered').toBeDefined();
            // the module's own object, not the registry's copy: the registry fills what a dictionary leaves out, which would hide a gap
            const own = exported[code]?.[`${EXPORT_PREFIX[name as keyof typeof TABLES]}${code[0]?.toUpperCase()}${code.slice(1)}`];
            expect(own, 'exported by name').toBeDefined();
            const paths = (dictionary: object): string[] => leaves(dictionary).map(([path]) => path).sort((a, b) => a.localeCompare(b));
            expect(paths(own as object)).toEqual(paths(table.en));
        });

        it.each(Object.keys(TABLES))('translates every %s string, with the placeholders English has', (name) => {
            const table = TABLES[name as keyof typeof TABLES] as Record<string, object | undefined> & { en: object };
            const english = new Map(leaves(table.en));
            for (const [path, value] of leaves(table[code] as object)) {
                expect(typeof value === 'string' && value.trim() !== '', `${path} is text`).toBe(true);
                expect(placeholders(value as string), path).toEqual(placeholders(english.get(path) as string));
            }
        });

        it('names its dictionaries by its code', () => {
            expect(DATA_TABLE_LOCALES[code]?.code).toBe(code);
            expect(RANGE_CHART_LOCALES[code]?.code).toBe(code);
            expect(DATA_TABLE_LOCALES[code]?.rtl === true).toBe(code === 'he' || code === 'ar');
        });

        it('is what the table and the addons resolve for the language', () => {
            expect(resolveDataTableLocale(code)).toBe(DATA_TABLE_LOCALES[code]);
            expect(resolveDataTableLocale(`${code}-XX`).code).toBe(code);
            expect(resolveAddonLocale(EXPORT_LOCALES, { resolvedLocale: { code } })).toBe(EXPORT_LOCALES[code]);
            expect(resolveDataTableLocale(code).rowActionsFor).not.toBe(DATA_TABLE_LOCALES.en.rowActionsFor);
        });
    });

    it("keeps Angular's own strings", () => {
        expect(EXPORT_LOCALES['he']?.exporting).toBe('מייצא…');
        expect(DATA_TABLE_LOCALES['he']?.filterPlaceholder).toBe('...סינון');
        expect(DATA_TABLE_LOCALES['ar']?.columnsLabel).toBe('الأعمدة');
        expect(DATA_TABLE_LOCALES['de']?.filterPlaceholder).toBe('Filtern...');
        expect(DATA_TABLE_LOCALES['fr']?.sortAscending).toBe('Tri croissant');
        expect(DATA_TABLE_LOCALES['es']?.columnsLabel).toBe('Columnas');
        expect(DATA_TABLE_LOCALES['ja']?.columnsLabel).toBe('列');
        expect(DATA_TABLE_LOCALES['zh']?.columnsLabel).toBe('列');
        expect(DATA_TABLE_LOCALES['ru']?.columnsLabel).toBe('Столбцы');
        expect(DATA_TABLE_LOCALES['pt']?.columnsLabel).toBe('Colunas');
    });
});
