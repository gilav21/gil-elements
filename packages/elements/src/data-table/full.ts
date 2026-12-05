/**
 * `ge-data-table` with everything: defines the table, registers its three addons (context menu, export, pivot) and defines
 * `ge-data-table-range-chart`, then re-exports the public API of those five entries. One import instead of five; what it loads is
 * the sum of them (see `size-budget.json`).
 *
 * The addons are registered, not switched on: a table still lists the ones it uses, `addons="context-menu export pivot"`.
 * Languages other than English stay separate modules (`data-table/locales/<code>`).
 */
import './define.js';
import './addons/context-menu/define.js';
import './addons/export/define.js';
import './addons/pivot/define.js';
import './range-chart/define.js';

export * from './index.js';
export * from './addons/context-menu/index.js';
export * from './addons/export/index.js';
export * from './addons/pivot/index.js';
export * from './range-chart/index.js';
