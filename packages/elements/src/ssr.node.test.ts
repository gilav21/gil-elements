import { describe, expect, it } from 'vitest';
import { render } from '@lit-labs/ssr';
import { collectResult } from '@lit-labs/ssr/lib/render-result.js';
import { html } from 'lit';
import './alert/define.js';
import './avatar/define.js';
import './badge/define.js';
import './button/define.js';
import './button-group/define.js';
import './card/define.js';
import './data-table/define.js';
import './empty/define.js';
import './infinite-canvas/define.js';
import './kbd/define.js';
import './label/define.js';
import './page-header/define.js';
import './rich-text-view/define.js';
import './separator/define.js';
import './skeleton/define.js';
import './spinner/define.js';

// Server rendering: nothing in these elements may touch the DOM while rendering.
describe('elements on the server', () => {
    it.each([
        ['ge-kbd', html`<ge-kbd>Ctrl</ge-kbd>`, '<kbd'],
        ['ge-label', html`<ge-label for="x">Email</ge-label>`, '<slot'],
        ['ge-separator', html`<ge-separator .orientation=${'vertical'}></ge-separator>`, 'aria-orientation="vertical"'],
        ['ge-skeleton', html`<ge-skeleton .variant=${'shimmer'}></ge-skeleton>`, 'variant="shimmer"'],
        ['ge-spinner', html`<ge-spinner variant="dots" label="Saving"></ge-spinner>`, 'aria-label="Saving"'],
        ['ge-alert', html`<ge-alert variant="destructive" heading="Failed"></ge-alert>`, 'role="alert"'],
        ['ge-avatar', html`<ge-avatar fallback="JD"></ge-avatar>`, 'JD'],
        ['ge-button', html`<ge-button variant="outline" aria-label="Close">x</ge-button>`, 'aria-label="Close"'],
        ['ge-button-group', html`<ge-button-group orientation="vertical"></ge-button-group>`, 'role="group"'],
        ['ge-card', html`<ge-card heading="Plan" description="Monthly"></ge-card>`, 'Monthly'],
        ['ge-card-header', html`<ge-card-header bordered></ge-card-header>`, 'name="action"'],
        ['ge-empty', html`<ge-empty><ge-empty-title>None</ge-empty-title></ge-empty>`, '<slot'],
        ['ge-page-header', html`<ge-page-header heading="Invoices" .headingLevel=${2}></ge-page-header>`, '<h2'],
        ['ge-rich-text-view', html`<ge-rich-text-view mode="html" size="lg" value="<p>Hi</p>"></ge-rich-text-view>`, 'name="content"'],
    ])('%s renders into a declarative shadow root', async (tag, template, expected) => {
        const out = await collectResult(render(template));

        expect(out).toContain(`<${tag}`);
        expect(out).toContain('shadowrootmode="open"');
        expect(out).toContain(expected);
    });

    it('ge-data-table imports and renders without a DOM, and leaves the grid to the client', async () => {
        const out = await collectResult(render(html`<ge-data-table show-toolbar="false"></ge-data-table>`));

        expect(out).toContain('<ge-data-table');
        expect(out).not.toContain('data-slot="table"');
    });

    // On the server `connectedCallback` and `willUpdate` return early and `render()` answers `nothing`: nothing is assembled, so the grid,
    // its windows and its controllers are the client's. With real columns and rows and every wave 4 feature on, a renderer or controller
    // that ran on the server would throw or leave grid markup behind; neither may happen.
    it('ge-data-table given real columns and rows with every wave 4 feature on renders the host only, without a DOM', async () => {
        const columns = [{ accessorKey: 'name', header: 'Name' }, { accessorKey: 'group', header: 'Group', aggregateFn: 'count' }];
        const data = Array.from({ length: 20 }, (_, i) => ({ id: `r${i}`, name: `n${i}`, group: `g${i % 3}`, children: [{ id: `r${i}-c`, name: `c${i}`, group: 'g0' }] }));
        const out = await collectResult(
            render(
                html`<ge-data-table
                    .columns=${columns}
                    .data=${data}
                    .expandedRows=${{ r1: true }}
                    .rowSelection=${{ r2: true }}
                    .renderDetail=${(row: { name: string }) => html`<span>${row.name}</span>`}
                    enable-virtual-scroll="true"
                    enable-sub-rows
                    enable-row-selection
                    enable-row-expansion
                    enable-column-resize
                    enable-column-reorder
                    group-by="group"
                    locale="de"
                ></ge-data-table>`,
            ),
        );

        expect(out).toContain('<ge-data-table');
        expect(out).not.toContain('data-slot="table"');
        expect(out).not.toContain('data-slot="table-row"');
    });

    // Items, edges, the renderer and the engine are the client's: the server renders the region, its name and the slots, and
    // never the item mount (it is created on connect) or a frame.
    it('ge-infinite-canvas renders its labelled region without a DOM, and leaves items and edges to the client', async () => {
        const items = [{ id: 'a', x: 0, y: 0, width: 100, height: 60 }];
        const edges = [{ id: 'e', source: 'a', target: 'a' }];
        const renderItem = () => html`<b>node</b>`;
        const out = await collectResult(render(html`<ge-infinite-canvas aria-label="Plan" .items=${items} .edges=${edges} .renderItem=${renderItem}></ge-infinite-canvas>`));

        expect(out).toContain('shadowrootmode="open"');
        expect(out).toContain('data-slot="infinite-canvas"');
        expect(out).toContain('aria-label="Plan"');
        expect(out).toContain('aria-roledescription="pannable and zoomable canvas"');
        expect(out).toContain('<slot name="underlay">');
        expect(out).not.toContain('canvas-items');
        expect(out).not.toContain('<b>node</b>');
    });
});
