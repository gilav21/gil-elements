import { html, unsafeCSS } from 'lit';
import { UiElement } from '@gilav21/elements-base';
import { motionScale, motionTime } from '../shared/motion.js';
import css from './flip-text.css?inline';

/**
 * Text whose characters flip in one after another: each turns up from edge-on while it sharpens out of a blur. The
 * characters are flex items, so the text does not wrap; keep it short, or let the `base` part wrap. Splitting is by UTF-16
 * code unit, so emoji and other astral characters are torn apart; stick to BMP text. A space is shown as a no-break space.
 *
 * @attr {string} text - The text to animate.
 * @attr {number} delay - Milliseconds between consecutive characters; character `n` starts at `n * delay`. Defaults to 50. Multiplied by `--motion`.
 * @attr {number} duration - Milliseconds for one character's flip. Defaults to 500. Multiplied by `--motion`.
 * @csspart base - The inline-flex row of characters.
 */
export class GeFlipText extends UiElement {
    static override readonly styles = [UiElement.styles, unsafeCSS(css)];
    static override readonly properties = {
        text: { type: String },
        delay: { type: Number },
        duration: { type: Number },
    };

    declare text: string;
    declare delay: number;
    declare duration: number;

    constructor() {
        super();
        this.text = '';
        this.delay = 50;
        this.duration = 500;
    }

    protected override render() {
        return html`<span class="base" part="base" data-slot="flip-text">${this.text.split('').map(
            (char, index) => html`<span class="char" style="animation-delay: ${motionTime(index * this.delay)}; animation-duration: ${motionTime(this.duration)}">${char === ' ' ? '\u00A0' : char}</span>`,
        )}</span>`;
    }

    /**
     * Plays the flip again. The CSS animation runs once as the characters are inserted, so this cancels what is running and
     * drives the same keyframes by hand. Its times scale with `--motion`, and at `0` (which the OS reduced-motion setting
     * implies) the characters are just left visible.
     */
    playAnimation(): void {
        const scale = motionScale();
        const characters = this.shadowRoot?.querySelectorAll<HTMLElement>('.char') ?? [];
        characters.forEach((char, index) => {
            for (const running of char.getAnimations()) running.cancel();
            if (scale === 0) {
                char.style.opacity = '1';
                return;
            }
            char.style.opacity = '0';
            char.animate(
                [
                    { opacity: 0, transform: 'rotateX(90deg)', filter: 'blur(4px)' },
                    { opacity: 1, transform: 'rotateX(0deg)', filter: 'blur(0)' },
                ],
                { duration: this.duration * scale, delay: index * this.delay * scale, easing: 'cubic-bezier(0.2, 0.6, 0.35, 1)', fill: 'forwards' },
            );
        });
    }
}
