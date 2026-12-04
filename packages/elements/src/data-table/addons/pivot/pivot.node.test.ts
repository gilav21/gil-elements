/** The pivot addon against a fake host (no DOM): what it does once the table is gone. */
import { describe, expect, it } from 'vitest';
import type { DataTableAddonHost } from '../../data-table-addon-kit.js';
import { pivotAddon, type PivotApi } from './pivot.js';

interface Sale {
    region: string;
    product: string;
    sales: number;
}

const CONFIG = { rows: ['region'], column: 'product', value: 'sales', aggregate: 'sum' } as const;

describe('pivot addon without a query service (review 9)', () => {
    it('throws instead of pivoting nothing, and still pivots rows it is given', () => {
        let api: PivotApi<Sale> | undefined;
        const host = { expose: (a: object) => (api = a as PivotApi<Sale>), provider: () => undefined } as unknown as DataTableAddonHost;
        pivotAddon.setup(host, true);
        expect(() => api?.getPivot({ ...CONFIG, rows: [...CONFIG.rows] })).toThrow(/no query service/);
        const result = api?.getPivot({ ...CONFIG, rows: [...CONFIG.rows] }, [{ region: 'N', product: 'A', sales: 2 }]);
        expect(result?.rows).toEqual([{ region: 'N', 'pivot:A': 2 }]);
    });
});
