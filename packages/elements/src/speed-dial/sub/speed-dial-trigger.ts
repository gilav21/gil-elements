import { unsafeCSS } from 'lit';
import { GeActivator } from '../../shared/activator.js';
import { SPEED_DIAL_REGISTER, type SpeedDialHost } from '../speed-dial.js';
import css from './speed-dial-trigger.css?inline';
import { resolveSpeedDialLocale, type SpeedDialLocale } from '../speed-dial.locales.js';

/**
 * Opens and closes the enclosing `ge-speed-dial` when clicked, and turns a quarter while it is open. Plain
 * content becomes a button named by `label`; a control of your own (a `ge-button`) is left as the one tab stop
 * and should carry its own `aria-label`.
 *
 * @slot - The content, or a control of your own.
 * @attr {string} label - Accessible name of the wrapper while it is the button. Unset, it is the locale's `toggleSpeedDial`
 *   ("Toggle speed dial").
 * @csspart base - The wrapper.
 * @attr {string} locale - Locale id, or a `SpeedDialLocale` object as a property, for the default name.
 *   Defaults to the page's `lang`, then `en`.
 */
export class GeSpeedDialTrigger extends GeActivator<SpeedDialHost> {
    static override readonly styles = [...GeActivator.styles, unsafeCSS(css)];
    static override readonly properties = {
        locale: {},
        ...GeActivator.properties,
        label: {},
    };

    declare label: string | undefined;
    protected readonly registerEvent = SPEED_DIAL_REGISTER;
    protected readonly slotName = 'speed-dial-trigger';
    declare locale: string | SpeedDialLocale | undefined;

    constructor() {
        super();
        this.locale = undefined;
        this.label = undefined;
    }

    override connectedCallback(): void {
        super.connectedCallback();
        this.addEventListener('mousedown', GeSpeedDialTrigger.keepFocusOnPointer);
        this.parent?.register(this);
    }

    // The trigger turns a quarter while open, so a focus ring painted by a mouse click would spin with it. A pointer press
    // therefore does not move focus here; the keyboard still does, and shows the ring as usual.
    private static readonly keepFocusOnPointer = (event: MouseEvent): void => event.preventDefault();

    override disconnectedCallback(): void {
        this.removeEventListener('mousedown', GeSpeedDialTrigger.keepFocusOnPointer);
        this.parent?.unregister(this);
        super.disconnectedCallback();
    }

    protected activate(): void {
        this.parent?.toggle();
    }

    protected override accessibleName(): string {
        return this.label ?? resolveSpeedDialLocale(this.locale).toggleSpeedDial;
    }

    protected override stateName(): string {
        return this.parent?.open ? 'open' : 'closed';
    }
}
