// shadcn-angular rich-text-view.component.ts / .html, with RICH_TEXT_PROSE_CLASSES from rich-text-editor/rich-text-prose.ts.
// The reference holds the document as the Angular view leaves it in the DOM (sanitized, highlighted, task boxes frozen);
// the element is given the source and has to produce the same.
const PROSE = [
    '[&_h1]:text-3xl [&_h1]:font-bold [&_h1]:mt-4 [&_h1]:mb-2',
    '[&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:mt-3 [&_h2]:mb-2',
    '[&_h3]:text-xl [&_h3]:font-semibold [&_h3]:mt-2 [&_h3]:mb-1',
    '[&_ul]:list-disc [&_ul]:ps-6 [&_ul]:my-2',
    '[&_ol]:list-decimal [&_ol]:ps-6 [&_ol]:my-2',
    '[&_li]:my-1',
    '[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_a]:cursor-pointer [&_a]:font-medium hover:[&_a]:text-primary/80',
    '[&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-sm [&_code]:font-mono',
    '[&_pre]:bg-muted [&_pre]:p-3 [&_pre]:rounded-lg [&_pre]:overflow-x-auto',
    '[&_pre_code]:bg-transparent [&_pre_code]:p-0',
    '[&_img]:inline [&_img]:max-w-full [&_img]:h-auto [&_img]:my-0 [&_img]:mx-0',
    '[&_table]:border-collapse [&_table]:w-full [&_table]:my-2',
    '[&_td]:border [&_td]:border-border [&_td]:p-2 [&_td]:min-w-[60px]',
    '[&_th]:border [&_th]:border-border [&_th]:p-2 [&_th]:bg-muted [&_th]:font-semibold [&_th]:text-start',
    '[&_ul_ul]:my-0 [&_ol_ol]:my-0 [&_ul_ol]:my-0 [&_ol_ul]:my-0',
    '[&_ul[data-task-list]]:list-none [&_ul[data-task-list]]:ps-0 [&_ul[data-task-list]]:my-2',
    '[&_li_ul[data-task-list]]:ps-6 [&_li_ul[data-task-list]]:my-0',
    '[&_li[data-task]]:flex [&_li[data-task]]:flex-wrap [&_li[data-task]]:items-start [&_li[data-task]]:gap-2 [&_li[data-task]]:my-1',
    '[&_li[data-task]>ul]:w-full',
    '[&_li[data-task]_input[type=checkbox]]:mt-1 [&_li[data-task]_input[type=checkbox]]:h-4 [&_li[data-task]_input[type=checkbox]]:w-4 [&_li[data-task]_input[type=checkbox]]:cursor-pointer [&_li[data-task]_input[type=checkbox]]:accent-primary',
    '[&_li[data-task]_input[type=checkbox]]:shrink-0',
    '[&_li[data-task][data-checked=true]>span]:line-through [&_li[data-task][data-checked=true]>span]:text-muted-foreground',
    '[&_details]:border [&_details]:border-border [&_details]:rounded-md [&_details]:my-2 [&_details]:overflow-hidden',
    '[&_summary]:bg-muted/40 [&_summary]:px-3 [&_summary]:py-2 [&_summary]:cursor-pointer [&_summary]:font-medium',
    '[&_details>:not(summary)]:px-3 [&_details>:not(summary)]:py-2',
    '[&_:where(span,a):where([data-mention],[data-tag]):not([class],[data-entity-mode])]:bg-accent [&_:where(span,a):where([data-mention],[data-tag]):not([class],[data-entity-mode])]:text-accent-foreground [&_:where(span,a):where([data-mention],[data-tag]):not([class],[data-entity-mode])]:rounded [&_:where(span,a):where([data-mention],[data-tag]):not([class],[data-entity-mode])]:px-1',
    '[&_hr]:border-t [&_hr]:border-border [&_hr]:my-4',
    '[&_blockquote]:border-s-4 [&_blockquote]:border-border [&_blockquote]:ps-4 [&_blockquote]:py-1 [&_blockquote]:my-2 [&_blockquote]:text-muted-foreground [&_blockquote]:italic',
    '[&_.token-keyword]:text-violet-700 dark:[&_.token-keyword]:text-violet-300 [&_.token-keyword]:font-semibold',
    '[&_.token-string]:text-emerald-700 dark:[&_.token-string]:text-emerald-300',
    '[&_.token-comment]:text-muted-foreground [&_.token-comment]:italic',
    '[&_.token-number]:text-amber-700 dark:[&_.token-number]:text-amber-300',
    '[&_.token-function]:text-blue-700 dark:[&_.token-function]:text-blue-300',
    '[&_.token-decorator]:text-fuchsia-700 dark:[&_.token-decorator]:text-fuchsia-300',
    '[&_.token-tag]:text-rose-700 dark:[&_.token-tag]:text-rose-300',
    '[&_.token-selector]:text-rose-700 dark:[&_.token-selector]:text-rose-300 [&_.token-selector]:font-semibold',
    '[&_.token-attr]:text-sky-700 dark:[&_.token-attr]:text-sky-300',
    '[&_.token-property]:text-sky-700 dark:[&_.token-property]:text-sky-300',
].join(' ');
const SIZE = { default: '', sm: 'text-sm', lg: 'text-lg' };
const WIDTH = 'display:block;width:480px;';

const DOCS = {
    headings: {
        src: '<h1>Release notes</h1><h2>Highlights</h2><h3>Details</h3><p>We shipped <strong>a read-only renderer</strong>, <em>styled</em> like the editor.</p>',
    },
    lists: {
        src: '<ul><li>Same sanitizer</li><li>Same parser<ul><li>Nested</li></ul></li></ul><ol><li>Install</li><li>Import</li></ol>',
    },
    quote: {
        src: '<blockquote><p>Author here, render there.</p></blockquote><hr><p>After the rule.</p>',
    },
    links: {
        src: '<p>Read <a href="https://example.com/docs">the docs</a> or ping <span data-mention="ada" data-mention-id="1">@Ada</span>.</p>',
        out: '<p>Read <a href="https://example.com/docs" rel="noopener noreferrer">the docs</a> or ping <span data-mention="ada" data-mention-id="1">@Ada</span>.</p>',
    },
    code: {
        src: '<p>Run <code>pnpm build</code> first.</p><pre><code class="language-ts">const a = 1;</code></pre>',
        out: '<p>Run <code>pnpm build</code> first.</p><pre><code class="language-ts"><span class="token token-keyword">const</span> a = <span class="token token-number">1</span>;</code></pre>',
    },
    table: {
        src: '<table><tbody><tr><th>Key</th><th>Value</th></tr><tr><td>mode</td><td>markdown</td></tr></tbody></table>',
    },
    tasks: {
        src: '<ul data-task-list><li data-task data-checked="true"><input type="checkbox"><span>Done</span></li><li data-task data-checked="false"><input type="checkbox"><span>To do</span></li></ul>',
        out: '<ul data-task-list><li data-task data-checked="true"><input type="checkbox" checked tabindex="-1" aria-disabled="true" aria-label="Done"><span>Done</span></li><li data-task data-checked="false"><input type="checkbox" tabindex="-1" aria-disabled="true" aria-label="To do"><span>To do</span></li></ul>',
    },
    details: {
        src: '<details open><summary>More</summary><p>Hidden body</p></details>',
    },
};

const attr = (value) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
const ref = (doc, { size = 'default', dir } = {}) =>
    `<ui-rich-text-view class="block"><div class="${['w-full', PROSE, SIZE[size]].filter(Boolean).join(' ')}"${dir ? ` dir="${dir}"` : ''} data-slot="rich-text-view">${doc.out ?? doc.src}</div></ui-rich-text-view>`;
const el = (doc, { size, dir } = {}) =>
    `<ge-rich-text-view mode="html"${size ? ` size="${size}"` : ''}${dir ? ` dir="${dir}"` : ''} value="${attr(doc.src)}"></ge-rich-text-view>`;

const RTL = { src: '<h2>הערות שחרור</h2><ul><li>אותו מנקה</li><li>אותה טיפוגרפיה</li></ul><blockquote><p>ציטוט</p></blockquote>' };

export default {
    name: 'rich-text-view',
    items: [
        ...Object.entries(DOCS).map(([id, doc]) => ({ id, wrap: WIDTH, ref: ref(doc), el: el(doc) })),
        { id: 'size-sm', wrap: WIDTH, ref: ref(DOCS.headings, { size: 'sm' }), el: el(DOCS.headings, { size: 'sm' }) },
        { id: 'size-lg', wrap: WIDTH, ref: ref(DOCS.lists, { size: 'lg' }), el: el(DOCS.lists, { size: 'lg' }) },
        { id: 'rtl', wrap: WIDTH, ref: ref(RTL, { dir: 'rtl' }), el: el(RTL, { dir: 'rtl' }) },
    ],
};
