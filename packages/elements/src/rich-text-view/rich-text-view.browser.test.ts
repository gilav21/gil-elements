import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import '@gilav21/elements-base/tokens.css';
import { mount, useTheme } from '../test-utils.js';
import './define.js';
import '../rich-text-editor/define.js';
import '../rich-text-editor/locales/he.js';
import { bindRichTextActions, type RichTextActionEvent } from '../rich-text-editor/addons/actions/actions-runtime.js';
import type { ResourcePolicyDecision } from '../rich-text-editor/rich-text-resource-policy.js';
import type { GeRichTextEditor } from '../rich-text-editor/rich-text-editor.js';
import type { GeRichTextView } from './rich-text-view.js';

const TRACKER = 'https://tracker.example/p.png';
const TRUSTED = 'https://cdn.trusted.com/logo.png';

class AllowStub extends HTMLElement {
    allow: { imageHosts?: readonly string[]; linkSchemes?: readonly string[] } = { imageHosts: ['cdn.trusted.com'], linkSchemes: ['acme-crm'] };
}
if (!customElements.get('ge-rich-text-allow')) customElements.define('ge-rich-text-allow', AllowStub);

/** Creates a view, lets `setup` set properties and listeners before it connects, and waits for its first render. */
async function view(setup: (el: GeRichTextView) => void = () => undefined, parent?: HTMLElement): Promise<GeRichTextView> {
    const host = parent ?? (await mount('<div></div>')).firstElementChild as HTMLElement;
    const el = document.createElement('ge-rich-text-view') as GeRichTextView;
    setup(el);
    host.append(el);
    await el.updateComplete;
    return el;
}

const htmlView = (value: string, setup: (el: GeRichTextView) => void = () => undefined) =>
    view((el) => {
        el.mode = 'html';
        el.value = value;
        setup(el);
    });

const content = (el: GeRichTextView): HTMLElement => el.querySelector<HTMLElement>('[data-slot="rich-text-view"]')!;

async function set(el: GeRichTextView, props: Partial<Pick<GeRichTextView, 'value' | 'mode' | 'size' | 'dir' | 'locale' | 'blockedImageMessage' | 'allowedImageHosts'>>): Promise<void> {
    Object.assign(el, props);
    await el.updateComplete;
}

describe('ge-rich-text-view', () => {
    it('T-20 renders sanitized HTML in html mode', async () => {
        const el = await htmlView('<p>Hi<script>x()</script></p><img src="/logo.png" onerror="alert(1)">');
        expect(content(el).querySelector('p')?.textContent).toBe('Hi');
        expect(content(el).querySelector('script')).toBeNull();
        expect(content(el).innerHTML).not.toContain('onerror');
        expect(content(el).querySelector('img')?.getAttribute('src')).toBe('/logo.png');
    });

    it('T-20b drops a javascript: href', async () => {
        const el = await htmlView('<a href="javascript:alert(1)">x</a>');
        expect(content(el).querySelector('a')?.getAttribute('href')).toBeNull();
    });

    it('T-21 renders markdown by default', async () => {
        const el = await view((v) => (v.value = '# Title\n\nSome **bold**'));
        expect(el.mode).toBe('markdown');
        expect(content(el).querySelector('h1')?.textContent).toBe('Title');
        expect(content(el).querySelector('strong')?.textContent).toBe('bold');
    });

    it('T-21b renders a raw HTML block in markdown mode through the sanitizer, not as live markup', async () => {
        const el = await view((v) => (v.value = '<div>raw</div>'));
        expect(content(el).textContent).toContain('raw');
        expect(content(el).textContent).not.toContain('</div>');
        expect(content(el).querySelector('script')).toBeNull();
    });

    it('T-21c a raw script block in markdown mode is stripped', async () => {
        const el = await view((v) => (v.value = 'text\n\n<script>window.pwned = 1</script>'));
        expect(content(el).querySelector('script')).toBeNull();
        expect(content(el).innerHTML).not.toContain('pwned');
    });

    it('T-22 the content carries the shared typography and none of the editor chrome', async () => {
        const el = await htmlView('<h1>Heading</h1><p><img src="/a.png" alt="a"></p>');
        const style = getComputedStyle(content(el));
        expect(style.paddingTop).toBe('0px');
        expect(style.overflow).toBe('visible');
        expect(content(el).hasAttribute('contenteditable')).toBe(false);
        expect(content(el).hasAttribute('placeholder')).toBe(false);
        expect(getComputedStyle(content(el).querySelector('img')!).cursor).not.toBe('pointer');
        expect(getComputedStyle(content(el).querySelector('h1')!).fontWeight).toBe('700');
    });

    it('T-24 task checkboxes reflect data-checked, are not focusable and do not toggle', async () => {
        const el = await htmlView(
            '<ul data-task-list>'
            + '<li data-task data-checked="true"><input type="checkbox"><span>done</span></li>'
            + '<li data-task data-checked="false"><input type="checkbox"><span>todo</span></li>'
            + '</ul>',
        );
        const boxes = [...content(el).querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
        expect(boxes).toHaveLength(2);
        expect(boxes[0]!.checked).toBe(true);
        expect(boxes[1]!.checked).toBe(false);
        expect(boxes[0]!.tabIndex).toBe(-1);
        expect(boxes[0]!.getAttribute('aria-disabled')).toBe('true');
        expect(boxes[0]!.getAttribute('aria-label')).toBe('done');
        expect(boxes[0]!.disabled).toBe(false);
        expect(boxes[0]!.getAttribute('aria-readonly')).toBeNull();

        const event = new MouseEvent('click', { bubbles: true, cancelable: true });
        boxes[1]!.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect(boxes[1]!.checked).toBe(false);

        boxes[1]!.click();
        expect(boxes[1]!.checked).toBe(false);
    });

    it('names a parent task checkbox from its own text, not its nested tasks', async () => {
        const el = await view((v) => (v.value = '- [ ] Ship\n  - [x] Tests\n  - [ ] Docs'));
        const boxes = [...content(el).querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
        expect(boxes.map((b) => b.getAttribute('aria-label'))).toEqual(['Ship', 'Tests', 'Docs']);
        expect(boxes.map((b) => b.checked)).toEqual([false, true, false]);
    });

    it('freezes and names a checkbox outside a task list too', async () => {
        const el = await htmlView('<p><input type="checkbox" disabled> I agree</p>');
        const box = content(el).querySelector('input')!;
        expect(box.tabIndex).toBe(-1);
        expect(box.disabled).toBe(false);
        expect(box.getAttribute('aria-disabled')).toBe('true');
        expect(box.getAttribute('aria-label')).toBe('I agree');
        box.click();
        expect(box.checked).toBe(false);
        const { violations } = await axe.run(content(el));
        expect(violations.map((v) => v.id)).toEqual([]);
    });

    it('keeps task states through a reset of a surrounding form', async () => {
        const page = await mount('<form><ge-rich-text-view mode="html"></ge-rich-text-view></form>');
        const el = page.querySelector<GeRichTextView>('ge-rich-text-view')!;
        await set(el, {
            value: '<ul data-task-list><li data-task data-checked="true"><input type="checkbox"><span>Done</span></li>'
                + '<li data-task data-checked="false"><input type="checkbox" checked><span>Open</span></li></ul>',
        });
        page.querySelector('form')!.reset();
        expect([...content(el).querySelectorAll('input')].map((b) => b.checked)).toEqual([true, false]);
    });

    it('names an empty task checkbox with the locale fallback', async () => {
        const el = await htmlView('<ul data-task-list><li data-task data-checked="false"><input type="checkbox"><span></span></li></ul>');
        expect(content(el).querySelector('input')!.getAttribute('aria-label')).toBe('Task List');
        const { violations } = await axe.run(content(el));
        expect(violations.map((v) => v.id)).toEqual([]);
    });

    it('keeps its typography after moving into another shadow root', async () => {
        const el = await htmlView('<blockquote><p>Q</p></blockquote>');
        const host = (await mount('<div></div>')).firstElementChild!;
        const shadow = host.attachShadow({ mode: 'open' });
        shadow.append(el);
        await el.updateComplete;
        expect(getComputedStyle(content(el).querySelector('blockquote')!).borderInlineStartWidth).toBe('4px');
    });

    it('reports only the resources of the rendered document, not of outside sanitize calls', async () => {
        const seen: ResourcePolicyDecision[] = [];
        const el = await view((v) => {
            v.allowedImageHosts = ['cdn.trusted.com'];
            v.addEventListener('image-blocked', (event) => seen.push((event as CustomEvent<ResourcePolicyDecision>).detail));
        });
        el.sanitizer.sanitize(`<img src="${TRACKER}">`);
        await set(el, { value: 'hello' });
        expect(seen).toEqual([]);
    });

    it('falls back to markdown when the mode attribute is removed or unknown', async () => {
        const page = await mount('<ge-rich-text-view mode="html" value="**bold**"></ge-rich-text-view>');
        const el = page.querySelector<GeRichTextView>('ge-rich-text-view')!;
        expect(content(el).querySelector('strong')).toBeNull();
        el.removeAttribute('mode');
        await el.updateComplete;
        expect(content(el).querySelector('strong')?.textContent).toBe('bold');
        el.setAttribute('mode', 'md');
        await el.updateComplete;
        expect(content(el).querySelector('strong')?.textContent).toBe('bold');
    });

    it('T-25c dir sets the attribute and the computed direction', async () => {
        const el = await view((v) => {
            v.dir = 'rtl';
            v.value = 'שלום עולם';
        });
        expect(content(el).getAttribute('dir')).toBe('rtl');
        expect(getComputedStyle(content(el)).direction).toBe('rtl');

        await set(el, { dir: '' });
        expect(content(el).hasAttribute('dir')).toBe(false);
    });

    it('T-25d an unset dir leaves no attribute, so the page direction is inherited', async () => {
        const el = await view();
        expect(content(el).hasAttribute('dir')).toBe(false);
        expect(el.hasAttribute('dir')).toBe(false);
    });

    it('T-26 changing value re-renders', async () => {
        const el = await htmlView('<p>first</p>');
        expect(content(el).textContent).toBe('first');
        await set(el, { value: '<p>second</p>' });
        expect(content(el).textContent).toBe('second');
    });

    it('T-26a changing mode re-reads the same value', async () => {
        const el = await view((v) => (v.value = '**bold**'));
        expect(content(el).querySelector('strong')).not.toBeNull();
        await set(el, { mode: 'html' });
        expect(content(el).querySelector('strong')).toBeNull();
        expect(content(el).textContent).toBe('**bold**');
    });

    it('T-26b an empty value renders an empty content element with no placeholder', async () => {
        const el = await view((v) => (v.value = ''));
        expect(content(el).innerHTML).toBe('');
        expect(content(el).hasAttribute('placeholder')).toBe(false);
    });

    it('T-26c renders a very large value without throwing', async () => {
        const el = await htmlView(`<p>${'a'.repeat(500_000)}</p>`);
        expect(content(el).querySelector('p')?.textContent).toHaveLength(500_000);
    });

    it('takes value, mode and size from attributes, and keeps one content element across reconnects', async () => {
        const page = await mount('<ge-rich-text-view mode="html" size="lg" value="<p>from markup</p>"></ge-rich-text-view>');
        const el = page.querySelector<GeRichTextView>('ge-rich-text-view')!;
        expect(content(el).querySelector('p')?.textContent).toBe('from markup');
        expect(el.contentElement).toBe(content(el));

        page.append(el);
        await el.updateComplete;
        expect(el.querySelectorAll('[data-slot="rich-text-view"]')).toHaveLength(1);
    });
});

describe('ge-rich-text-view: shared typography with the editor', () => {
    it('T-22z/T-23 an h1 in the view and in the editor have identical computed typography', async () => {
        const doc = '<h1>Heading</h1><p>Body</p>';
        const page = await mount(`<ge-rich-text-editor mode="html"></ge-rich-text-editor><ge-rich-text-view mode="html"></ge-rich-text-view>`);
        const editor = page.querySelector<GeRichTextEditor>('ge-rich-text-editor')!;
        const el = page.querySelector<GeRichTextView>('ge-rich-text-view')!;
        editor.value = doc;
        el.value = doc;
        await Promise.all([editor.updateComplete, el.updateComplete]);

        const editorH1 = editor.querySelector('[data-slot="editor"] h1')!;
        const viewH1 = content(el).querySelector('h1')!;
        expect(editorH1.textContent).toBe('Heading');
        expect(viewH1.textContent).toBe('Heading');
        const [a, b] = [getComputedStyle(editorH1), getComputedStyle(viewH1)];
        expect(b.fontSize).toBe(a.fontSize);
        expect(b.fontWeight).toBe(a.fontWeight);
        expect(b.marginTop).toBe(a.marginTop);
        expect(Number.parseFloat(b.fontSize)).toBeGreaterThan(Number.parseFloat(getComputedStyle(content(el).querySelector('p')!).fontSize));
    });

    it('keeps the editor chrome on the editable', async () => {
        const page = await mount('<ge-rich-text-editor mode="html" value=\'<p><img src="/a.png" alt="a"></p>\'></ge-rich-text-editor>');
        const editor = page.querySelector<GeRichTextEditor>('ge-rich-text-editor')!;
        await editor.updateComplete;
        const editable = editor.querySelector<HTMLElement>('[data-slot="editor"]')!;
        expect(getComputedStyle(editable.querySelector('img')!).cursor).toBe('pointer');
        expect(Number.parseFloat(getComputedStyle(editable).paddingTop)).toBeGreaterThan(0);
    });
});

describe('ge-rich-text-view: typography (browser)', () => {
    const px = (value: string): number => Number.parseFloat(value);

    it('styles the document elements the prose rules claim to cover', async () => {
        const el = await htmlView([
            '<h1>Release notes</h1>',
            '<h2>Highlights</h2>',
            '<p>The editor now ships <a href="https://example.com">a view</a> and <code>size</code>.</p>',
            '<blockquote><p>Quoted feedback from the beta.</p></blockquote>',
            '<ul><li>Faster paste</li><li>Tables</li></ul>',
            '<ol><li>Install</li><li>Import</li></ol>',
            '<pre><code>npm run build</code></pre>',
            '<table><tbody><tr><th>Key</th><td>Value</td></tr></tbody></table>',
            '<details><summary>More</summary><p>Hidden body</p></details>',
        ].join(''));
        const styleOf = (selector: string) => getComputedStyle(content(el).querySelector(selector)!);

        expect(px(styleOf('h1').fontSize)).toBeGreaterThan(px(styleOf('p').fontSize));
        expect(Number(styleOf('h1').fontWeight)).toBeGreaterThanOrEqual(700);
        expect(px(styleOf('h2').fontSize)).toBeGreaterThan(px(styleOf('p').fontSize));
        expect(styleOf('blockquote').borderInlineStartWidth).toBe('4px');
        expect(styleOf('blockquote').fontStyle).toBe('italic');
        expect(styleOf('ul').listStyleType).toBe('disc');
        expect(styleOf('ol').listStyleType).toBe('decimal');
        expect(styleOf('a').textDecorationLine).toBe('underline');
        expect(styleOf('p code').fontFamily).toContain('monospace');
        expect(styleOf('pre').overflowX).toBe('auto');
        expect(styleOf('table').borderCollapse).toBe('collapse');
        expect([styleOf('td').borderTopWidth, styleOf('th').borderTopWidth]).toEqual(['1px', '1px']);
        expect(styleOf('details').borderTopWidth).toBe('1px');
    });

    it('keeps mention and tag chips visibly styled after the sanitizer strips their class', async () => {
        const el = await htmlView(
            '<p>Hi <span class="bg-accent rounded px-1" data-mention="ada" data-mention-id="1">@Ada</span>'
            + ' <a href="https://example.com/t/news" class="x" data-tag="news" data-tag-id="2">#news</a></p>'
            + '<div data-mention="blk">Not a chip</div>',
        );
        const mention = content(el).querySelector<HTMLElement>('span[data-mention]')!;
        const tag = content(el).querySelector<HTMLElement>('[data-tag]')!;
        expect(mention.hasAttribute('class')).toBe(false);
        for (const chip of [mention, tag]) {
            const style = getComputedStyle(chip);
            expect(style.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
            expect(px(style.paddingLeft)).toBeGreaterThan(0);
        }
        expect(getComputedStyle(content(el).querySelector('div[data-mention]')!).backgroundColor).toBe('rgba(0, 0, 0, 0)');
    });

    it('leaves text-mode and link-mode entities to their own styling after the class strip', async () => {
        const el = await htmlView(
            '<p><span data-entity-mode="text" data-mention="ada" data-mention-id="1">@Ada</span>'
            + ' <a href="https://example.com/u/bob" data-entity-mode="link" data-mention="bob" data-mention-id="2">@Bob</a></p>',
        );
        const text = getComputedStyle(content(el).querySelector('span[data-mention]')!);
        expect(text.backgroundColor).toBe('rgba(0, 0, 0, 0)');
        expect(px(text.paddingLeft)).toBe(0);
        expect(getComputedStyle(content(el).querySelector('a[data-mention]')!).backgroundColor).toBe('rgba(0, 0, 0, 0)');
    });

    it('gives text in its own font size a line height in proportion, under every size preset', async () => {
        const el = await htmlView('<p><span style="font-size: 32px">Big headline text</span></p>');
        for (const size of ['sm', 'lg'] as const) {
            await set(el, { size });
            const span = content(el).querySelector('span')!;
            expect(px(getComputedStyle(span).lineHeight), size).toBeGreaterThan(32);
        }
    });

    it('orders the text size presets sm < default < lg', async () => {
        const el = await htmlView('<p>Body text</p>');
        const sizeFor = async (size: GeRichTextView['size']) => {
            await set(el, { size });
            return px(getComputedStyle(content(el)).fontSize);
        };
        const sm = await sizeFor('sm');
        const base = await sizeFor('default');
        const lg = await sizeFor('lg');
        expect(sm).toBeLessThan(base);
        expect(base).toBeLessThan(lg);
    });
});

const ACTION_HTML = '<p><span data-action-click="open" data-action-click-params=\'{"id":1}\'>Open</span></p>';

describe('ge-rich-text-view: actions on a page with no editor', () => {
    const actioned = (root: ParentNode) => root.querySelector<HTMLElement>('[data-action-click]');

    it('T-27 keeps data-action-* through sanitization once bound, and delivers the click', async () => {
        const el = await htmlView(ACTION_HTML);
        const seen: RichTextActionEvent[] = [];
        const unbind = bindRichTextActions(el, { handlers: { open: (event) => seen.push(event) }, sanitizer: el });
        await el.updateComplete;

        const target = actioned(el)!;
        expect(target.getAttribute('data-action-click')).toBe('open');
        target.click();
        expect(seen).toHaveLength(1);
        expect(seen[0]).toMatchObject({ actionId: 'open', params: { id: 1 }, trigger: 'click' });
        unbind();
    });

    it('T-27b works when the binding sits on an ancestor of the view', async () => {
        const page = await mount('<article></article>');
        const article = page.querySelector('article')!;
        const el = document.createElement('ge-rich-text-view') as GeRichTextView;
        el.mode = 'html';
        el.value = ACTION_HTML;
        const seen: RichTextActionEvent[] = [];
        const unbind = bindRichTextActions(article, { handlers: { open: (event) => seen.push(event) }, sanitizer: el });
        article.append(el);
        await el.updateComplete;

        actioned(el)!.click();
        expect(seen).toHaveLength(1);
        unbind();
    });

    it('T-27c without a binding the action attributes are stripped', async () => {
        const el = await htmlView(ACTION_HTML);
        expect(actioned(el)).toBeNull();
        expect(content(el).textContent).toBe('Open');
    });

    it('T-28 the same holds in markdown mode with the addon-serialized span', async () => {
        const el = await view((v) => (v.value = 'Click <span data-action-click="open" data-action-click-params=\'{"id":1}\'>Open</span> now'));
        const seen: RichTextActionEvent[] = [];
        const unbind = bindRichTextActions(el, { handlers: { open: (event) => seen.push(event) }, sanitizer: el });
        await el.updateComplete;

        actioned(el)!.click();
        expect(seen).toHaveLength(1);
        expect(seen[0]!.params).toEqual({ id: 1 });
        unbind();
    });

    it('T-28b the rules are gone once the binding is released', async () => {
        const el = await htmlView(ACTION_HTML);
        const unbind = bindRichTextActions(el, { handlers: {}, sanitizer: el });
        await el.updateComplete;
        expect(el.sanitizer.sanitize(ACTION_HTML)).toContain('data-action-click');
        expect(actioned(el)).not.toBeNull();

        unbind();
        await el.updateComplete;
        expect(el.sanitizer.sanitize(ACTION_HTML)).not.toContain('data-action-click');
        expect(actioned(el)).toBeNull();
    });
});

describe('ge-rich-text-view: remote resource policy', () => {
    const imgs = (el: GeRichTextView) => [...content(el).querySelectorAll('img')];

    it('T-P1 two views on one page hold independent policies', async () => {
        const doc = `![a](${TRACKER})`;
        const page = await mount(`<ge-rich-text-view id="strict" allowed-image-hosts="cdn.trusted.com"></ge-rich-text-view><ge-rich-text-view id="open"></ge-rich-text-view>`);
        const [strict, open] = [...page.querySelectorAll<GeRichTextView>('ge-rich-text-view')];
        await set(strict!, { value: doc });
        await set(open!, { value: doc });

        expect(imgs(strict!)[0]!.hasAttribute('src')).toBe(false);
        expect(imgs(strict!)[0]!.getAttribute('data-blocked-src')).toBe(TRACKER);
        expect(imgs(open!)[0]!.getAttribute('src')).toBe(TRACKER);
    });

    const wrapped = async (own = '') => {
        const page = await mount(`<ge-rich-text-allow><ge-rich-text-view ${own}></ge-rich-text-view></ge-rich-text-allow>`);
        const wrapper = page.querySelector<AllowStub>('ge-rich-text-allow')!;
        const el = page.querySelector<GeRichTextView>('ge-rich-text-view')!;
        await set(el, { value: `![a](${TRACKER}) ![b](${TRUSTED}) [c](acme-crm://contact/42)` });
        return { wrapper, el };
    };

    it('T-P2 a view under a wrapper takes its hosts without opting in', async () => {
        const { el } = await wrapped();
        const [tracker, trusted] = imgs(el);
        expect(tracker!.hasAttribute('src')).toBe(false);
        expect(tracker!.getAttribute('data-blocked-src')).toBe(TRACKER);
        expect(trusted!.getAttribute('src')).toBe(TRUSTED);
    });

    it('T-P3 the wrapper carries link schemes as well as hosts', async () => {
        const { el } = await wrapped();
        expect(content(el).querySelector('a')?.getAttribute('href')).toBe('acme-crm://contact/42');
    });

    it('T-P4 an inherited policy tracks a change the wrapper announces', async () => {
        const { el, wrapper } = await wrapped();
        expect(imgs(el)[0]!.hasAttribute('src')).toBe(false);

        wrapper.allow = { imageHosts: ['cdn.trusted.com', 'tracker.example'] };
        wrapper.dispatchEvent(new Event('change'));
        await el.updateComplete;
        expect(imgs(el)[0]!.getAttribute('src')).toBe(TRACKER);
    });

    it('T-P5 its own list wins over an inherited one, and never merges', async () => {
        const { el, wrapper } = await wrapped('allowed-image-hosts="tracker.example"');
        wrapper.allow = { imageHosts: ['cdn.trusted.com'] };
        await set(el, { value: `![a](${TRACKER}) ![b](${TRUSTED})` });
        const [tracker, trusted] = imgs(el);
        expect(tracker!.getAttribute('src')).toBe(TRACKER);
        expect(trusted!.hasAttribute('src')).toBe(false);
    });

    it('T-P6 the policy governs HTML mode as well as the markdown default', async () => {
        for (const mode of ['markdown', 'html'] as const) {
            const el = await view((v) => {
                v.mode = mode;
                v.allowedImageHosts = ['cdn.trusted.com'];
                v.value = mode === 'markdown' ? `![a](${TRACKER})` : `<p><img src="${TRACKER}" alt="a"></p>`;
            });
            const img = imgs(el)[0]!;
            expect(img, mode).toBeTruthy();
            expect(img.hasAttribute('src'), mode).toBe(false);
            expect(img.getAttribute('data-blocked-src'), mode).toBe(TRACKER);
        }
    });

    it('does not render while detached, so a value set then is judged under the wrapper policy on reconnect', async () => {
        const { el, wrapper } = await wrapped();
        el.remove();
        el.value = `![t](${TRACKER}?detached)`;
        await el.updateComplete;
        expect(el.innerHTML).not.toContain('?detached');

        wrapper.append(el);
        await el.updateComplete;
        const img = imgs(el)[0]!;
        expect(img.hasAttribute('src')).toBe(false);
        expect(img.getAttribute('data-blocked-src')).toBe(`${TRACKER}?detached`);
    });

    it('re-judges the document when moved out of its wrapper', async () => {
        const { el } = await wrapped();
        expect(content(el).querySelector('a')?.getAttribute('href')).toBe('acme-crm://contact/42');
        expect(imgs(el)[0]!.hasAttribute('src')).toBe(false);

        (await mount('<div></div>')).firstElementChild!.append(el);
        await el.updateComplete;
        expect(content(el).querySelector('a[href]')).toBeNull();
        expect(imgs(el)[0]!.getAttribute('src')).toBe(TRACKER);
    });

    it('renders under a ge-rich-text-allow wrapper that has no allow yet (not upgraded), with no policy', async () => {
        const { el, wrapper } = await wrapped();
        // What a wrapper looks like before the consumer's definition loads.
        (wrapper as { allow?: unknown }).allow = undefined;
        wrapper.dispatchEvent(new Event('change'));
        await el.updateComplete;
        expect(imgs(el)[0]!.getAttribute('src')).toBe(TRACKER);
        expect(content(el).querySelector('a[href]')).toBeNull();
    });

    it('re-judges when its own host list changes', async () => {
        const el = await view((v) => {
            v.allowedImageHosts = ['cdn.trusted.com'];
            v.value = `![a](${TRACKER})`;
        });
        expect(imgs(el)[0]!.hasAttribute('src')).toBe(false);
        await set(el, { allowedImageHosts: ['tracker.example'] });
        expect(imgs(el)[0]!.getAttribute('src')).toBe(TRACKER);
    });
});

describe('ge-rich-text-view: blocked-image caption and exposure report', () => {
    const captioned = (seen: ResourcePolicyDecision[] = [], doc = `![chart](${TRACKER})`) =>
        view((v) => {
            v.allowedImageHosts = ['cdn.trusted.com'];
            v.value = doc;
            v.addEventListener('image-blocked', (event) => seen.push((event as CustomEvent<ResourcePolicyDecision>).detail));
        });
    const imgOf = (el: GeRichTextView) => content(el).querySelector('img')!;

    it('captions a blocked image and announces it, like the editor does', async () => {
        const el = await captioned();
        const img = imgOf(el);
        expect(img.hasAttribute('src')).toBe(false);
        expect(img.getAttribute('data-blocked-label')).toBe('Image blocked by security policy');
        expect(img.getAttribute('role')).toBe('img');
        expect(img.getAttribute('aria-label')).toContain('chart');
        expect(img.getAttribute('aria-label')).toContain('blocked');
    });

    it('keeps a blocked image with an EMPTY alt presentational', async () => {
        const el = await captioned([], `![](${TRACKER})`);
        const img = imgOf(el);
        expect(img.getAttribute('data-blocked-src')).toBe(TRACKER);
        expect(img.getAttribute('data-blocked-label')).toBe('Image blocked by security policy');
        expect(img.hasAttribute('role')).toBe(false);
        expect(img.hasAttribute('aria-label')).toBe(false);
    });

    it('takes the developer override as text, and the locale otherwise', async () => {
        const el = await captioned();
        await set(el, { blockedImageMessage: '<b>Ask #it-help</b>' });
        expect(imgOf(el).getAttribute('data-blocked-label')).toBe('<b>Ask #it-help</b>');
        expect(el.querySelectorAll('b')).toHaveLength(0);

        await set(el, { blockedImageMessage: undefined, locale: 'he' });
        expect(imgOf(el).getAttribute('data-blocked-label')).toBe('התמונה נחסמה על ידי מדיניות אבטחה');
    });

    it('reports every remote resource it refused and drains the buffer each render', async () => {
        const seen: ResourcePolicyDecision[] = [];
        const el = await captioned(seen);
        expect(seen.filter((d) => d.host === 'tracker.example' && !d.allowed && d.reason === 'blocked')).toHaveLength(1);

        for (let i = 0; i < 20; i++) await set(el, { value: `![chart ${i}](${TRACKER})` });
        expect(el.sanitizer.drainResourceDecisions()).toEqual([]);
        expect(seen).toHaveLength(21);
    });
});

describe('ge-rich-text-view: syntax highlighting', () => {
    const code = (el: GeRichTextView) => content(el).querySelector<HTMLElement>('pre > code')!;

    it('colours a fenced block that names a language', async () => {
        const el = await view((v) => (v.value = '```ts\nconst a = 1;\n```'));
        expect(code(el).querySelector('.token-keyword')?.textContent).toBe('const');
        expect(code(el).querySelector('.token-number')?.textContent).toBe('1');
        expect(getComputedStyle(code(el).querySelector('.token-keyword')!).fontWeight).toBe('600');
    });

    it('re-renders the colours when the document changes', async () => {
        const el = await view((v) => (v.value = '```ts\nconst a = 1;\n```'));
        await set(el, { value: '```python\ndef f(): pass\n```' });
        expect(code(el).querySelector('.token-keyword')?.textContent).toBe('def');
    });

    it('colours an html-mode document the same way', async () => {
        const el = await htmlView('<pre><code class="language-python">def f(): pass</code></pre>');
        expect(code(el).querySelector('.token-keyword')?.textContent).toBe('def');
    });
});

/** The sanitizer security audit, through what a reader's browser actually renders. */
describe('ge-rich-text-view: security', () => {
    const rendered = async (markup: string) => content(await htmlView(markup)).innerHTML;
    const svgPayload = (output: string): string => {
        const src = /src="(data:image\/svg\+xml[^"]+)"/.exec(output);
        if (!src) return '';
        const url = src[1]!.replaceAll('&amp;', '&');
        const comma = url.indexOf(',');
        const data = url.slice(comma + 1);
        return url.slice(0, comma).endsWith(';base64') ? atob(data) : decodeURIComponent(data);
    };

    it('removes obfuscated script tags', async () => {
        expect(await rendered('<div><SCRIPT>alert(1)</SCRIPT></div>')).toBe('<div></div>');
    });

    it('removes event handlers in any case', async () => {
        const out = await rendered('<div ONCLICK="alert(1)">Click me</div>');
        expect(out.toLowerCase()).not.toContain('onclick');
        expect(out).not.toContain('alert(1)');
    });

    it('drops javascript: in style attributes', async () => {
        expect(await rendered('<div style="background-image: url(javascript:alert(1))">Test</div>')).not.toContain('javascript:');
    });

    it('drops object and embed tags', async () => {
        expect(await rendered('<object data="evil.swf"></object><embed src="evil.swf">')).not.toMatch(/<object|<embed/);
    });

    it('drops iframes, forms and inline SVG', async () => {
        const out = await rendered('<iframe src="https://evil.example"></iframe><form action="https://evil.example"><input name="x"></form><svg onload="alert(1)"></svg>');
        expect(out).not.toMatch(/<iframe|<form|<svg|onload/);
    });

    it('keeps a real PNG data image and strips a fake one', async () => {
        const png = String.fromCodePoint(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00);
        expect(await rendered(`<img src="data:image/png;base64,${btoa(png)}">`)).toContain('data:image/png');
        expect(await rendered(`<img src="data:image/png;base64,${btoa('const x = 1; function hack() {}')}">`)).not.toContain('base64');
    });

    it('keeps a clean SVG data image and strips script and foreignObject from one', async () => {
        const clean = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" fill="red"/></svg>';
        expect(await rendered(`<img src="data:image/svg+xml;base64,${btoa(clean)}">`)).toContain('data:image/svg+xml');

        const scripted = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert("XSS")</script><rect width="10" height="10"/></svg>';
        const payload = svgPayload(await rendered(`<img src="data:image/svg+xml;base64,${btoa(scripted)}">`));
        expect(payload).not.toContain('<script');
        expect(payload).not.toContain('alert');

        const foreign = '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><script>alert(1)</script></body></foreignObject></svg>';
        const foreignPayload = svgPayload(await rendered(`<img src="data:image/svg+xml;base64,${btoa(foreign)}">`));
        expect(foreignPayload).not.toContain('foreignObject');
        expect(foreignPayload).not.toContain('<script');
    });

    it.each([
        ['an embedded tab', 'java&#9;script:alert(1)'],
        ['an embedded newline', 'java&#10;script:alert(1)'],
        ['an embedded carriage return', 'java&#13;script:alert(1)'],
        ['a zero-width space', 'java&#8203;script:alert(1)'],
        ['a soft hyphen', 'java&#173;script:alert(1)'],
        ['a leading control character', '&#1;javascript:alert(1)'],
        ['vbscript: with embedded whitespace', 'vb&#9;script:alert(1)'],
    ])('strips a scheme hidden with %s', async (_, href) => {
        const out = await rendered(`<a href="${href}">Link</a>`);
        expect(out).not.toContain('href');
        expect(out).not.toContain('alert');
        expect(out).not.toContain('vbscript');
    });

    it('strips a javascript: link written in markdown', async () => {
        const el = await view((v) => (v.value = '[x](javascript:alert(1)) and [y](JavaScript:alert(1)) and [z](vbscript:msgbox(1))'));
        const links = [...content(el).querySelectorAll('a')];
        for (const a of links) {
            expect(a.getAttribute('href') ?? '').not.toMatch(/script:/i);
            if (a.hasAttribute('href')) expect(['javascript:', 'vbscript:']).not.toContain(a.protocol);
        }
    });

    it('strips a protocol-relative image source, plain or hidden behind whitespace', async () => {
        expect(await rendered('<img src="//evil.com/track.png">')).not.toContain('evil.com');
        expect(await rendered('<img src="/&#9;/evil.com/track.png">')).not.toContain('evil.com');
    });

    it('never runs a handler while rendering', async () => {
        const win = window as unknown as { pwned?: number };
        delete win.pwned;
        await rendered('<img src="x" onerror="window.pwned=1"><p onmouseover="window.pwned=2">x</p>');
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(win.pwned).toBeUndefined();
    });
});

describe('ge-rich-text-view: accessibility', () => {
    const DOC = '<h1>Release notes</h1><p>We shipped <strong>a read-only renderer</strong> with <a href="https://example.com">a link</a>.</p>'
        + '<ul data-task-list><li data-task data-checked="true"><input type="checkbox"><span>done</span></li></ul>'
        + `<p><img src="${TRACKER}" alt="chart"></p>`
        + '<pre><code class="language-ts">const a = 1;</code></pre>'
        + '<table><tbody><tr><th>Key</th><td>Value</td></tr></tbody></table>';

    for (const theme of ['light', 'dark']) {
        describe(theme, () => {
            it('has no accessibility violations', async () => {
                useTheme(theme);
                const el = await htmlView(DOC, (v) => (v.allowedImageHosts = ['cdn.trusted.com']));
                const { violations } = await axe.run(el);
                expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html + ' ' + n.failureSummary).join(' | ')}`)).toEqual([]);
            });
        });
    }
});
