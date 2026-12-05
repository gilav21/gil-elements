import { html, isServer, unsafeCSS, type PropertyValues } from 'lit';
import { UiElement } from '@gilav21/elements-base';
import { highlightCodeBlocks } from '../shared/code-highlight.js';
import { adoptRichTextContentStyles } from '../rich-text-editor/rich-text-content.js';
import type { RichTextAllowElement, RichTextMode, RichTextSize } from '../rich-text-editor/rich-text-editor.js';
import { resolveRichTextLocale, type RichTextLocale } from '../rich-text-editor/rich-text-locales.js';
import { RichTextMarkdown } from '../rich-text-editor/rich-text-markdown.js';
import { labelBlockedImages, reportResourceDecisions, type RichTextAllow } from '../rich-text-editor/rich-text-resource-policy.js';
import { RichTextSanitizer, type SanitizerAttributeRule } from '../rich-text-editor/rich-text-sanitizer.js';
import css from './rich-text-view.css?inline';

const tokenList = { fromAttribute: (value: string | null) => (value ?? '').split(/[\s,]+/).filter(Boolean) };
const CHECKBOX = 'input[type="checkbox"]';

/** The properties whose change means the document has to be rendered again. */
const RENDER_INPUTS = ['value', 'mode', 'allowedImageHosts', 'allowedLinkSchemes', 'blockedImageMessage', 'locale'] as const;

/**
 * Renders what `ge-rich-text-editor` produced, read-only: "author here, render there".
 *
 * The document goes through the editor's own allow-list sanitizer and Markdown parser and carries the
 * editor's content typography, so a published page looks like the editing surface did. The rendered
 * document is a light-DOM child (`[data-slot="rich-text-view"]`), so page styles, `id` references and
 * `bindRichTextActions` on the view or on any ancestor reach it. Keep the view in the document or in a
 * shadow root it can adopt the content stylesheet into.
 *
 * @fires image-blocked - Once per remote image or CSS background `allowed-image-hosts` refused, with the decision.
 * @attr {string} value - The document, HTML or Markdown per `mode`; the string the editor emits.
 * @attr {'markdown' | 'html'} mode - How to read `value`. Defaults to `markdown`, like the editor.
 * @attr {'default' | 'sm' | 'lg'} size - Text size preset, the editor's `size` values.
 * @attr {'ltr' | 'rtl' | 'auto'} dir - Text direction; unset inherits from the page.
 * @attr {string} allowed-image-hosts - Space or comma separated hosts remote images may load from; empty means no policy.
 * @attr {string} allowed-link-schemes - Link schemes allowed in addition to the built-in list.
 * @attr {string} blocked-image-message - Caption on an image the policy refused, set as text; unset uses the locale.
 * @attr {string} locale - Locale id for the blocked-image caption; set a `RichTextLocale` object through the property.
 */
export class GeRichTextView extends UiElement {
    static override readonly styles = [UiElement.styles, unsafeCSS(css)];
    static override readonly properties = {
        value: {},
        mode: { reflect: true },
        size: { reflect: true },
        dir: { reflect: true },
        allowedImageHosts: { attribute: 'allowed-image-hosts', converter: tokenList },
        allowedLinkSchemes: { attribute: 'allowed-link-schemes', converter: tokenList },
        blockedImageMessage: { attribute: 'blocked-image-message' },
        locale: {},
    };

    declare value: string;
    declare mode: RichTextMode;
    declare size: RichTextSize;
    declare allowedImageHosts: readonly string[];
    declare allowedLinkSchemes: readonly string[];
    declare blockedImageMessage: string | undefined;
    declare locale: string | RichTextLocale | undefined;

    /** This view's own sanitizer: its resource policy and contributed rules belong to this view alone. */
    readonly sanitizer = new RichTextSanitizer();
    readonly markdown = new RichTextMarkdown(this.sanitizer);

    private content?: HTMLDivElement;
    private allowHost: RichTextAllowElement | null = null;
    private stale = true;
    private releaseStyles: (() => void) | null = null;

    constructor() {
        super();
        this.value = '';
        this.mode = 'markdown';
        this.size = 'default';
        this.allowedImageHosts = [];
        this.allowedLinkSchemes = [];
        // Read at the moment each sanitize pass runs. A list the view sets wins whole over a wrapper's, never merged,
        // so a strict view cannot be widened by a looser ancestor.
        this.sanitizer.setRemoteHostPolicy(() => this.allowedImageHosts.length > 0 ? this.allowedImageHosts : (this.wrapperAllow?.imageHosts ?? []));
        this.sanitizer.setLinkSchemePolicy(() => this.allowedLinkSchemes.length > 0 ? this.allowedLinkSchemes : (this.wrapperAllow?.linkSchemes ?? []));
    }

    /**
     * The wrapper's lists. Read defensively: the consumer defines `ge-rich-text-allow`, and until it upgrades the
     * element has no `allow` yet.
     */
    private get wrapperAllow(): RichTextAllow | undefined {
        return (this.allowHost as { allow?: RichTextAllow } | null)?.allow;
    }

    /** The rendered document element, or null before the first render on the client. */
    get contentElement(): HTMLElement | null {
        return this.content ?? null;
    }

    /**
     * Widens this view's sanitizer for the given attributes and renders the document again, now and when the
     * returned function releases them. Pass the view as `sanitizer` to `bindRichTextActions` so `data-action-*`
     * survives on a page with no editor.
     */
    registerAttributeRules(rules: SanitizerAttributeRule[]): () => void {
        const release = this.sanitizer.registerAttributeRules(rules);
        this.rerender();
        let released = false;
        return () => {
            if (released) return;
            released = true;
            release();
            this.rerender();
        };
    }

    override connectedCallback(): void {
        super.connectedCallback();
        if (isServer) return;
        // Per connection, into the tree the view is in now: a view moved into another shadow root or document keeps its
        // typography there. The sheet is shared and counted, so this adopts it once per tree.
        const root = this.getRootNode();
        this.releaseStyles = adoptRichTextContentStyles(root instanceof ShadowRoot ? root : this.ownerDocument);
        const wrapper = this.closest<RichTextAllowElement>('ge-rich-text-allow');
        // allowHost survives a disconnect: it is what the document was last judged under, so moving the view out of
        // (or into another) wrapper re-judges it.
        wrapper?.addEventListener('change', this.onAllowChange);
        if (wrapper !== this.allowHost) {
            this.allowHost = wrapper;
            this.rerender();
        } else if (this.stale) {
            this.requestUpdate();
        }
    }

    override disconnectedCallback(): void {
        this.allowHost?.removeEventListener('change', this.onAllowChange);
        this.releaseStyles?.();
        this.releaseStyles = null;
        super.disconnectedCallback();
    }

    protected override firstUpdated(): void {
        // A clone of a rendered view already carries its content element; take it over rather than add a second.
        let content = [...this.children].find((child): child is HTMLDivElement => child instanceof HTMLDivElement && child.dataset['slot'] === 'rich-text-view');
        if (!content) {
            content = this.ownerDocument.createElement('div');
            content.dataset['slot'] = 'rich-text-view';
            this.append(content);
        }
        content.slot = 'content';
        content.addEventListener('click', blockCheckboxToggle);
        this.content = content;
    }

    protected override updated(changed: PropertyValues<this>): void {
        const content = this.content;
        if (!content) return;
        if (changed.has('dir')) {
            if (this.dir) content.setAttribute('dir', this.dir);
            else content.removeAttribute('dir');
        }
        const due = this.stale || RENDER_INPUTS.some((key) => changed.has(key));
        // Never render detached: the wrapper policy is not known there, and an <img> in a detached element of a live
        // document is still fetched. The render runs on reconnect.
        if (due && !this.isConnected) this.stale = true;
        else if (due) this.renderDocument(content);
    }

    protected override render() {
        return html`<slot name="content"></slot>`;
    }

    private rerender(): void {
        this.stale = true;
        this.requestUpdate();
    }

    private readonly onAllowChange = (event: Event): void => {
        if (event.target === this.allowHost) this.rerender();
    };

    /**
     * Markdown goes through `toHtml`, which sanitizes its own output, so the two paths are exclusive: sanitizing
     * a second time would be wasted work, not extra safety.
     */
    private renderDocument(content: HTMLElement): void {
        this.stale = false;
        const value = this.value ?? '';
        // Decisions from sanitize calls made outside a render (the public `sanitizer`) are not about this document.
        this.sanitizer.drainResourceDecisions();
        // Anything but 'html' is Markdown, the default, so a removed or unknown `mode` attribute falls back to it.
        content.innerHTML = this.mode !== 'html' && value ? this.markdown.toHtml(value) : this.sanitizer.sanitize(value);
        const locale = resolveRichTextLocale(this.locale);
        freezeTaskCheckboxes(content, locale.toolbar.taskList);
        // Over the DOM, not the string: the pass is idempotent, so a document that already carries token spans
        // re-highlights rather than nesting a second layer.
        highlightCodeBlocks(content);
        labelBlockedImages(content, this.blockedImageMessage ?? locale.editor.blockedImage);
        // The sanitizer buffers its decisions and only this drains them, so a live preview cannot grow it without bound.
        reportResourceDecisions(
            this.sanitizer.drainResourceDecisions(),
            (decision) => this.dispatchEvent(new CustomEvent('image-blocked', { detail: decision, bubbles: true, composed: true })),
            'rich-text-view',
        );
    }
}

/**
 * Rendered task checkboxes show the authored state and are display-only: out of the tab order, announced as
 * unavailable (`aria-disabled`, not `disabled`, so screen-reader form navigation still finds a checked task), and
 * named from the task's own text.
 */
function freezeTaskCheckboxes(root: HTMLElement, fallbackLabel: string): void {
    // Every checkbox, not only task ones: the sanitizer keeps <input type="checkbox"> anywhere, and nothing in a
    // read-only document may be toggled.
    for (const box of root.querySelectorAll<HTMLInputElement>(CHECKBOX)) {
        const task = box.closest<HTMLElement>('li[data-task]');
        const checked = task ? task.dataset['checked'] === 'true' : box.hasAttribute('checked');
        // The attribute too, so a form reset around the view cannot flip it back to the authored attribute.
        box.toggleAttribute('checked', checked);
        box.checked = checked;
        box.tabIndex = -1;
        box.removeAttribute('disabled');
        box.setAttribute('aria-disabled', 'true');
        box.removeAttribute('aria-readonly');
        // An empty task still needs a name, or a reader announces a bare "checkbox".
        const owner = task ?? box.parentElement;
        box.setAttribute('aria-label', (owner ? ownText(owner) : '') || fallbackLabel);
    }
}

/** A task's own text, without the text of the tasks nested under it. */
function ownText(item: HTMLElement): string {
    return [...item.childNodes]
        .filter((node) => !(node instanceof HTMLUListElement || node instanceof HTMLOListElement))
        .map((node) => node.textContent ?? '')
        .join('')
        .replaceAll(/\s+/g, ' ')
        .trim();
}

/** Cancels a click on a frozen task checkbox, on mouse, touch and keyboard alike. */
function blockCheckboxToggle(event: Event): void {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.matches(CHECKBOX)) event.preventDefault();
}
