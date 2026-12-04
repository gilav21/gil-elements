// shadcn-angular scroll-area.component.html; the consumer's `class` lands on the root, which is the host here.
const ROOT = 'relative overflow-hidden';
const VIEWPORT = 'size-full rounded-[inherit] overflow-auto scrollbar-none focus-visible:ring-ring/50 transition-[color,box-shadow] outline-none focus-visible:ring-[3px]';
// With both bars shown each track stops short of the shared corner (Angular #295).
const VBAR = (both) => `absolute end-0 top-0 flex touch-none p-px transition-colors select-none w-2.5 border-s border-s-transparent ${both ? 'bottom-2.5' : 'bottom-0'}`;
const HBAR = (both) => `absolute bottom-0 start-0 flex touch-none p-px transition-colors select-none h-2.5 flex-row border-t border-t-transparent ${both ? 'end-2.5' : 'end-0'}`;
const CORNER = '<div class="absolute end-0 bottom-0 w-2.5 h-2.5 bg-transparent"></div>';
const rows = (n, wide) => Array.from({ length: n }, (_, i) => `<div style="height:2rem;white-space:nowrap">${wide ? `Row ${i + 1} with a long line of text that runs past the right edge of the box` : `Row ${i + 1}`}</div>`).join('');
const content = (n, wide) => `<div style="${wide ? 'width:36rem' : ''}">${rows(n, wide)}</div>`;
const vThumb = (h, top, both = false) => `<div class="${VBAR(both)}" data-slot="scroll-area-scrollbar" data-orientation="vertical"><div class="bg-border relative w-full rounded-full" data-slot="scroll-area-thumb" style="height:${h}%;top:${top}%"></div></div>`;
const hThumb = (w, left, both = false) => `<div class="${HBAR(both)}" data-slot="scroll-area-scrollbar" data-orientation="horizontal"><div class="bg-border relative h-full rounded-full" data-slot="scroll-area-thumb" style="width:${w}%;left:${left}%"></div></div>`;
const root = (cls, body, bars = '') => `<ui-scroll-area class="contents"><div class="${ROOT} ${cls}" data-slot="scroll-area"><div class="${VIEWPORT}" data-slot="scroll-area-viewport" tabindex="0">${body}</div>${bars}</div></ui-scroll-area>`;
const BOX = 'h-40 w-48 rounded-lg border';
const eBox = 'height:10rem;width:12rem;border:1px solid var(--border);border-radius:var(--radius)';
// Thumb sizes follow the box: the viewport is 10rem - 2px border = 158px tall and 190px wide inside.
const el = (attrs, body) => `<ge-scroll-area ${attrs} style="${eBox}">${body}</ge-scroll-area>`;
export default {
    name: 'scroll-area',
    items: [
        { id: 'fits', ref: root(BOX, content(3, false)), el: el('', content(3, false)) },
        { id: 'vertical', ref: root(BOX, content(20, false), vThumb(158 / 640 * 100, 0)), el: el('', content(20, false)) },
        { id: 'vertical-ignores-width', ref: root(BOX, content(20, true), vThumb(158 / 640 * 100, 0)), el: el('', content(20, true)) },
        { id: 'both', ref: root(BOX, content(20, true), vThumb(158 / 640 * 100, 0, true) + hThumb(190 / 576 * 100, 0, true) + CORNER), el: el('orientation="both"', content(20, true)) },
        // RTL: the vertical bar and the corner sit on the left, and the horizontal track starts on the right and stops short of the corner.
        { id: 'both-rtl', ref: `<div dir="rtl">${root(BOX, content(20, true), vThumb(158 / 640 * 100, 0, true) + hThumb(190 / 576 * 100, 0, true) + CORNER)}</div>`, el: `<div dir="rtl">${el('orientation="both"', content(20, true))}</div>` },
        { id: 'horizontal', ref: root(BOX, content(20, true), hThumb(190 / 576 * 100, 0)), el: el('orientation="horizontal"', content(20, true)) },
    ],
};
