import { html, nothing, svg, unsafeCSS, type PropertyValues } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { createRef, ref } from 'lit/directives/ref.js';
import { UiElement } from '@gilav21/elements-base';
import { resolveIdRefs } from '../shared/aria-refs.js';
import { findParent } from '../shared/compound.js';
import { INPUT_GROUP_REGISTER, type InputGroupHost } from '../input-group/input-group-contract.js';
import css from './input.css?inline';
import { resolveInputLocale, type InputLocale } from './input.locales.js';
import { resolveSpinnerLocale } from '../spinner/spinner.locales.js';

export type InputVariant = 'outline' | 'underline' | 'ghost';

const X = svg`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 6 12 12" /><path d="M18 6 6 18" /></svg>`;
const RING = svg`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg>`;

const isGroup = (node: Node | null): node is Element => node instanceof Element && node.localName === 'ge-input-group';

/**
 * The nearest `ge-input-group` around the input: up its parents in its own tree and, at each step, into a group around
 * a slot the element is assigned to (a wrapper that slots it into a group in its own shadow root), but never out of a
 * shadow root to its host. An input another component renders in its shadow root (a color picker's hex field) belongs
 * to that component, not to a group that wraps the component; the composed register request alone would let such a
 * group adopt it.
 */
function enclosingGroup(input: HTMLElement): Element | undefined {
    for (let node: Node | null = input; node && !(node instanceof ShadowRoot); node = node.parentNode) {
        if (isGroup(node.parentNode)) return node.parentNode;
        for (let slot = (node as Element).assignedSlot; slot; slot = slot.assignedSlot) {
            const group = slot.parentElement?.closest('ge-input-group');
            if (group) return group;
        }
    }
    return undefined;
}

let nextId = 0;

/**
 * A text input.
 *
 * The native `<input>` lives in the shadow root, so everything the browser normally does for an
 * input (typing, selection, IME, autofill, the keyboard) stays native. What cannot cross the shadow
 * boundary is an ID reference, so `aria-labelledby` and `aria-describedby` on the host are resolved
 * to elements here and handed to the inner input, which is how a `ge-label` names it.
 *
 * @fires input - On every edit; the native event, which already crosses the shadow boundary.
 * @fires change - When an edit is committed (blur or Enter), re-fired from the host because the native one does not leave the shadow root.
 * @attr {string} name - Field name; with it the value is submitted with the surrounding form.
 * @attr {string} value - Current text.
 * @attr {string} type - Native input type: `text`, `email`, `password`, ... Defaults to `text`.
 * @attr {string} placeholder - Hint shown while empty. Not a label.
 * Inside a `ge-input-group` it joins the group like `ge-input-group-input`: the group draws the one border and focus ring
 * (an `outline` input, the default, turns `ghost`; its prefix, suffix, clear button and spinner draw no second frame),
 * and a disabled group disables it.
 *
 * @attr {'outline' | 'underline' | 'ghost'} variant - Border treatment. Defaults to `outline`; `ghost` inside a `ge-input-group`.
 * @attr {boolean} disabled - Blocks editing and dims the field. A disabled `ge-input-group` disables it too.
 * @attr {boolean} loading - Show a spinner at the end of the field.
 * @attr {boolean} skeleton - Show a placeholder instead of the field.
 * @attr {boolean} autofocus - Focus the field when it first renders.
 * @attr {boolean} clearable - Show a clear button once the field has a value.
 * @attr {boolean} floating - Float `label` above the field on focus or value. Ignored without `label`.
 * @attr {string} label - Text of the floating label.
 * @attr {string} inputmode - Which on-screen keyboard a touch device offers.
 * @attr {string} prefix - Text before the field, such as a currency symbol.
 * @attr {string} suffix - Text after the field.
 * @attr {string} aria-label - Accessible name; forwarded to the inner input.
 * @attr {string} locale - Locale id (or an `InputLocale` object as a property) for the clear button's name and the loading
 *   spinner's; defaults to the page's `lang`, then `en`.
 * @attr {string} aria-labelledby - Space-separated ids in the host's tree; resolved to elements for the inner input.
 * @attr {string} aria-describedby - Space-separated ids in the host's tree; resolved to elements for the inner input.
 * @csspart input - The native input element.
 * @csspart label - The floating label; style it with `::part(label)`.
 * @cssprop --density-input - Height and padding multiplier for this component; falls back to `--density`.
 */
export class GeInput extends UiElement {
    static override readonly styles = [UiElement.styles, unsafeCSS(css)];
    static override readonly shadowRootOptions: ShadowRootInit = { ...UiElement.shadowRootOptions, delegatesFocus: true };
    static readonly formAssociated = true;
    static override readonly properties = {
        name: { reflect: true },
        value: {},
        type: { reflect: true },
        placeholder: {},
        variant: { reflect: true },
        disabled: { type: Boolean, reflect: true },
        loading: { type: Boolean, reflect: true },
        skeleton: { type: Boolean, reflect: true },
        autofocus: { type: Boolean },
        clearable: { type: Boolean, reflect: true },
        floating: { type: Boolean, reflect: true },
        label: {},
        inputMode: { attribute: 'inputmode' },
        prefix: { reflect: true },
        suffix: { reflect: true },
        ariaLabel: { attribute: 'aria-label' },
        ariaLabelledby: { attribute: 'aria-labelledby' },
        ariaDescribedby: { attribute: 'aria-describedby' },
        locale: {},
        focused: { state: true },
        fieldsetDisabled: { state: true },
    };

    declare name: string;
    declare value: string;
    declare type: string;
    declare placeholder: string;
    declare variant: InputVariant;
    declare disabled: boolean;
    declare loading: boolean;
    declare skeleton: boolean;
    declare autofocus: boolean;
    declare clearable: boolean;
    declare floating: boolean;
    declare label: string;
    declare inputMode: string;
    declare prefix: string;
    declare suffix: string;
    declare ariaLabel: string | null;
    declare ariaLabelledby: string | null;
    declare ariaDescribedby: string | null;
    declare locale: string | InputLocale | undefined;
    declare focused: boolean;
    declare fieldsetDisabled: boolean;

    private readonly input = createRef<HTMLInputElement>();
    private readonly internals?: ElementInternals;
    private defaultValue?: string;
    private readonly autoId = `ge-input-${++nextId}`;
    private group?: InputGroupHost;

    constructor() {
        super();
        this.name = '';
        this.value = '';
        this.type = 'text';
        this.placeholder = '';
        this.variant = 'outline';
        this.disabled = false;
        this.loading = false;
        this.skeleton = false;
        this.autofocus = false;
        this.clearable = false;
        this.floating = false;
        this.label = '';
        this.inputMode = '';
        this.prefix = '';
        this.suffix = '';
        this.ariaLabel = null;
        this.ariaLabelledby = null;
        this.ariaDescribedby = null;
        this.locale = undefined;
        this.focused = false;
        this.fieldsetDisabled = false;
        // Not available while server rendering.
        this.internals = this.attachInternals?.();
    }

    get isDisabled(): boolean {
        return this.disabled || this.fieldsetDisabled || Boolean(this.group?.disabled);
    }

    /** In a disabled group, which already dims the whole row: the input does not dim itself again. */
    private get disabledByGroup(): boolean {
        return Boolean(this.group?.disabled);
    }

    /** The variant drawn: inside a group an `outline` input is `ghost`, so the group draws the single border. */
    private get effectiveVariant(): InputVariant {
        return this.variant === 'outline' && this.group ? 'ghost' : this.variant;
    }

    /**
     * Whether a frame sits on the container's start and end edges: its own outline frame or, inside a group, the group's,
     * which only an `outline` group draws. Text and affixes are inset from a frame; with none the container stays flush
     * like a plain input.
     */
    private get framed(): boolean {
        if (this.group) return (this.group.variant ?? 'outline') === 'outline';
        return this.effectiveVariant === 'outline';
    }

    /** Called by the browser when a `<fieldset disabled>` ancestor starts or stops covering this control. */
    formDisabledCallback(disabled: boolean): void {
        this.fieldsetDisabled = disabled;
    }

    /** The native input inside the shadow root. */
    get inner(): HTMLInputElement | undefined {
        return this.input.value;
    }

    /** Called by the browser when the form is reset: back to the value the markup first declared. */
    formResetCallback(): void {
        this.value = this.defaultValue ?? '';
    }

    override connectedCallback(): void {
        super.connectedCallback();
        this.defaultValue ??= this.value;
        this.joinInputGroup();
    }

    /** Looks for an enclosing `ge-input-group`; the group calls it again when it is defined after this input connected. */
    joinInputGroup(): void {
        if (this.group || !this.isConnected) return;
        const own = enclosingGroup(this);
        if (!own) return;
        const group = findParent<InputGroupHost, GeInput>(this, INPUT_GROUP_REGISTER);
        if (group !== (own as unknown)) {
            group?.unregister(this);
            return;
        }
        this.group = group;
        this.requestUpdate();
    }

    override disconnectedCallback(): void {
        super.disconnectedCallback();
        if (!this.group) return;
        this.group.unregister(this);
        this.group = undefined;
        // Out of the group it draws its own frame again, follows only its own disabled state and submits its value.
        this.requestUpdate();
    }

    protected override firstUpdated(): void {
        if (this.autofocus) this.inner?.focus();
    }

    protected override willUpdate(): void {
        // A field disabled by its group is left out of the form data, as one in a disabled <fieldset> is.
        this.internals?.setFormValue(this.group?.disabled ? null : this.value);
    }

    protected override updated(changed: PropertyValues<this>): void {
        if (changed.has('ariaLabelledby') || changed.has('ariaDescribedby')) this.resolveReferences();
    }

    private resolveReferences(): void {
        const input = this.inner;
        if (!input) return;
        input.ariaLabelledByElements = resolveIdRefs(this, this.ariaLabelledby);
        input.ariaDescribedByElements = resolveIdRefs(this, this.ariaDescribedby);
    }

    private get containerNeeded(): boolean {
        return Boolean(this.prefix || this.suffix) || this.clearable || this.loading;
    }

    private get floatingNeeded(): boolean {
        return this.floating && Boolean(this.label);
    }

    private get labelActive(): boolean {
        return this.focused || Boolean(this.value);
    }

    protected override render() {
        if (this.skeleton) return html`<span class="skeleton" part="skeleton" aria-hidden="true"></span>`;
        if (this.floatingNeeded) return this.renderFloating();
        if (this.containerNeeded) return this.renderContainer();
        return this.field(this.placeholder);
    }

    private renderFloating() {
        return html`<div class="floating" data-slot="input-floating" data-variant=${this.effectiveVariant}>
            ${this.field(this.labelActive ? this.placeholder : '')}
            <label
                for=${this.autoId}
                part="label"
                class=${this.labelActive ? 'floating-label active' : 'floating-label'}
                >${this.label}</label
            >
        </div>`;
    }

    private renderContainer() {
        const t = resolveInputLocale(this.locale);
        return html`<div class="container" data-slot="input-container" data-variant=${this.effectiveVariant} ?data-framed=${this.framed} ?data-disabled=${this.isDisabled} ?data-group-disabled=${this.disabledByGroup}>
            ${this.prefix ? html`<span class="affix prefix">${this.prefix}</span>` : nothing}
            ${this.field(this.placeholder, true)}
            ${this.clearable && this.value
                ? html`<button type="button" tabindex="-1" class="clear" aria-label=${t.clear} @click=${this.clear}>${X}</button>`
                : nothing}
            ${this.loading ? html`<div class="busy"><output class="spinner" aria-label=${resolveSpinnerLocale(t.code).loading}>${RING}</output></div>` : nothing}
            ${this.suffix && !this.loading ? html`<span class="affix suffix">${this.suffix}</span>` : nothing}
        </div>`;
    }

    private field(placeholder: string, inner = false) {
        return html`<input
            ${ref(this.input)}
            part="input"
            data-slot="input"
            class=${inner ? 'inner' : 'plain'}
            data-variant=${this.effectiveVariant}
            id=${this.autoId}
            type=${this.type}
            .value=${this.value}
            placeholder=${placeholder}
            ?disabled=${this.isDisabled}
            ?data-group-disabled=${this.disabledByGroup}
            aria-label=${ifDefined(this.ariaLabel ?? undefined)}
            inputmode=${ifDefined(this.inputMode || undefined)}
            @input=${this.onInput}
            @change=${this.onChange}
            @focus=${() => (this.focused = true)}
            @blur=${() => (this.focused = false)}
        />`;
    }

    private readonly onInput = (event: Event) => {
        this.value = (event.target as HTMLInputElement).value;
    };

    // The native change event is not composed, so it never leaves the shadow root; the host fires its own.
    private readonly onChange = () => {
        this.dispatchEvent(new Event('change', { bubbles: true }));
    };

    private readonly clear = () => {
        this.value = '';
        this.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        this.dispatchEvent(new Event('change', { bubbles: true }));
        this.inner?.focus();
    };
}
