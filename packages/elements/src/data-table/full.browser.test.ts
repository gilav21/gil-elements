import { describe, expect, it } from 'vitest';
import * as full from './full.js';
import './locales/he.js';
import type { ExportApi } from './addons/export/index.js';
import type { PivotApi } from './addons/pivot/index.js';
import { mountTable, qa, SAMPLE_ROWS, settle } from './data-table-fixtures.js';

describe('data-table/full (wave 8)', () => {
    it('defines the table and the range chart, and re-exports the API of every entry', () => {
        for (const tag of ['ge-data-table', 'ge-data-table-column-header', 'ge-data-table-pager', 'ge-data-table-range-chart', 'ge-context-menu']) {
            expect(customElements.get(tag), tag).toBeDefined();
        }
        expect(customElements.get('ge-data-table')).toBe(full.GeDataTable);
        expect(customElements.get('ge-data-table-range-chart')).toBe(full.GeDataTableRangeChart);
        for (const name of ['contextMenuAddon', 'exportAddon', 'pivotAddon'] as const) expect(full[name].id, name).toBeTypeOf('string');
        for (const name of ['registerAddonLocale', 'registerDataTableLocale', 'computePivot', 'generateXlsx'] as const) {
            expect(full[name], name).toBeTypeOf('function');
        }
    });

    it('registers the three addons: a table that lists them runs them all', async () => {
        const table = await mountTable({ addons: 'context-menu export pivot' });
        table.addonOptions = { 'context-menu': { rowActions: () => [{ label: 'Open' }] } };
        await settle(table);
        expect(table.addon<ExportApi>('export')?.toCsv).toBeTypeOf('function');
        expect(table.addon<PivotApi>('pivot')?.getPivot).toBeTypeOf('function');
        expect(qa(table, '[data-column="_actions"] button[data-action-id]')).toHaveLength(SAMPLE_ROWS.length);
        const csv = await table.addon<ExportApi>('export')!.toCsv();
        expect(csv).toContain('Carol');
    });

    it('with a locale module imported, `locale="he"` draws the Hebrew strings, the row buttons named by their row', async () => {
        const table = await mountTable({ addons: 'context-menu', locale: 'he' });
        table.addonOptions = { 'context-menu': { rowActions: () => [{ label: 'Open' }] } };
        await settle(table);
        const labels = qa(table, '[data-column="_actions"] button[data-action-id]').map((b) => b.getAttribute('aria-label'));
        expect(labels[0]).toBe(`פעולות שורה עבור ${SAMPLE_ROWS[0]!.name}`);
    });
});
