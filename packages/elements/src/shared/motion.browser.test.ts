import { afterEach, describe, expect, it } from 'vitest';
import { cdp } from 'vitest/browser';
import '@gilav21/elements-base/tokens.css';
import '../badge/define.js';
import '../bar-race-chart/define.js';
import '../blur-fade/define.js';
import '../button/define.js';
import '../copy-to/define.js';
import '../dock/define.js';
import '../flip-text/define.js';
import '../magnetic/define.js';
import '../marquee/define.js';
import '../morphing-text/define.js';
import '../number-ticker/define.js';
import '../orbit/define.js';
import '../ripple/define.js';
import '../skeleton/define.js';
import '../sortable/define.js';
import '../speed-dial/define.js';
import '../spinner/define.js';
import '../stagger-children/define.js';
import '../switch/define.js';
import '../text-reveal/define.js';
import { mount } from '../test-utils.js';
import { motionScale, motionTime, prefersReducedMotion } from './motion.js';
import type { GeBarRaceChart } from '../bar-race-chart/index.js';
import type { GeBlurFade } from '../blur-fade/index.js';
import type { GeDockItem } from '../dock/index.js';
import type { GeFlipText } from '../flip-text/index.js';
import type { GeNumberTicker, GeNumberTickerDigit } from '../number-ticker/index.js';
import type { GeSortable } from '../sortable/index.js';
import type { GeStaggerChildren } from '../stagger-children/index.js';

const root = document.documentElement;
const send = (method: string, params: object) => (cdp() as unknown as { send(m: string, p: object): Promise<unknown> }).send(method, params);
const reduceMotion = () => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
const setMotion = (value: string) => root.style.setProperty('--motion', value);
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
const timing = (el: Element, index = 0) => el.getAnimations()[index]!.effect!.getTiming();

afterEach(async () => {
    root.style.removeProperty('--motion');
    await send('Emulation.setEmulatedMedia', { features: [] });
});

describe('motionScale', () => {
    it('reads the root --motion: 1 from tokens.css by default, the level a page sets, 0 for none, and 1 for a value that is not a number', () => {
        expect(motionScale()).toBe(1);
        setMotion('1.5');
        expect(motionScale()).toBe(1.5);
        expect(prefersReducedMotion()).toBe(false);
        setMotion('0');
        expect(motionScale()).toBe(0);
        expect(prefersReducedMotion()).toBe(true);
        setMotion('-2');
        expect(motionScale()).toBe(0);
        setMotion('fast');
        expect(motionScale()).toBe(1);
    });

    it('is 0 when the OS asks for reduced motion, even where the page sets a level of its own', async () => {
        await reduceMotion();
        expect(getComputedStyle(root).getPropertyValue('--motion').trim()).toBe('0');
        setMotion('1.5');
        expect(motionScale()).toBe(0);
        expect(prefersReducedMotion()).toBe(true);
    });

    it('writes a CSS time scaled by the --motion each element inherits', () => {
        expect(motionTime(150)).toBe('calc(150ms * var(--motion, 1))');
    });
});

describe('CSS durations follow --motion', () => {
    const switchThumb = (page: HTMLElement) => page.querySelector('ge-switch')!.shadowRoot!.querySelector<HTMLElement>('[part="thumb"], .thumb')!;

    it('multiplies an element\'s transition by the --motion it inherits, so a subtree can set its own level', async () => {
        const page = await mount('<div id="slow" style="--motion: 2"><ge-switch></ge-switch></div><ge-switch></ge-switch>');
        const [slow, normal] = [...page.querySelectorAll('ge-switch')].map((el) => getComputedStyle(el.shadowRoot!.querySelector<HTMLElement>('[part="thumb"], .thumb')!).transitionDuration);
        expect(slow).toBe('0.3s');
        expect(normal).toBe('0.15s');
    });

    it('drops every duration to 0 when the OS asks for reduced motion', async () => {
        const page = await mount('<ge-switch></ge-switch><ge-skeleton style="width:40px;height:10px"></ge-skeleton>');
        await reduceMotion();
        expect(getComputedStyle(switchThumb(page)).transitionDuration).toBe('0s');
    });

    it('stops a skeleton pulsing at --motion 0', async () => {
        const page = await mount('<ge-skeleton style="width:40px;height:10px"></ge-skeleton>');
        const skeleton = page.querySelector('ge-skeleton')!;
        expect(getComputedStyle(skeleton).animationDuration).not.toBe('0s');
        setMotion('0');
        expect(getComputedStyle(skeleton).animationDuration).toBe('0s');
    });

    it('keeps a spinner turning at its own speed at every level, reduced motion included: it says work is pending', async () => {
        const page = await mount('<ge-spinner></ge-spinner><ge-spinner variant="dots"></ge-spinner><ge-spinner variant="bars"></ge-spinner><ge-spinner variant="pulse"></ge-spinner><span class="ge-spin">*</span>');
        const [ring, dots, bars, pulse] = [...page.querySelectorAll('ge-spinner')].map((el) => el.shadowRoot!);
        const parts = () => [ring!.querySelector('svg')!, dots!.querySelector('.dot')!, bars!.querySelector('.bar')!, pulse!.querySelector('.pulse')!, page.querySelector('.ge-spin')!];
        const read = () => parts().map((el) => { const style = getComputedStyle(el); return `${style.animationName} ${style.animationDuration}`; });
        const normal = read();
        expect(normal.every((entry) => !entry.startsWith('none') && !entry.endsWith(' 0s'))).toBe(true);
        setMotion('0');
        expect(read()).toEqual(normal);
        await reduceMotion();
        expect(read()).toEqual(normal);
    });

    it('scales the bar race transition up to 1 but never slows it past the step', async () => {
        const page = await mount('<div style="width:600px"><ge-bar-race-chart animation-duration="400"></ge-bar-race-chart></div>');
        const chart = page.querySelector<GeBarRaceChart>('ge-bar-race-chart')!;
        chart.frames = [[{ name: 'A', value: 3 }, { name: 'B', value: 2 }]];
        await chart.updateComplete;
        const bar = () => getComputedStyle(chart.shadowRoot!.querySelector('[data-slot="race-bar"] rect')!).transitionDuration;
        setMotion('0.5');
        expect(bar()).toBe('0.2s');
        setMotion('2');
        expect(bar()).toBe('0.4s');
        setMotion('0');
        expect(bar()).toBe('0s');
    });

    it('scales the inline times of flip-text, text-reveal, morphing-text, magnetic and the speed-dial items', async () => {
        setMotion('2');
        const page = await mount(`
            <ge-flip-text text="ab" delay="50" duration="500"></ge-flip-text>
            <ge-text-reveal text="one two" delay="50"></ge-text-reveal>
            <ge-morphing-text></ge-morphing-text>
            <ge-magnetic smoothing="150"><button>m</button></ge-magnetic>
            <div style="position:relative;width:300px;height:300px"><ge-speed-dial style="position:absolute;left:120px;top:120px"><ge-speed-dial-trigger>+</ge-speed-dial-trigger><ge-speed-dial-menu label="Actions"><ge-speed-dial-item><ge-button size="icon" aria-label="Edit">E</ge-button></ge-speed-dial-item><ge-speed-dial-item><ge-button size="icon" aria-label="Copy">C</ge-button></ge-speed-dial-item></ge-speed-dial-menu></ge-speed-dial></div>`);
        const chars = [...page.querySelector('ge-flip-text')!.shadowRoot!.querySelectorAll('.char')].map((c) => getComputedStyle(c));
        expect([chars[1]!.animationDelay, chars[1]!.animationDuration]).toEqual(['0.1s', '1s']);
        const words = [...page.querySelector('ge-text-reveal')!.shadowRoot!.querySelectorAll('.word')].map((w) => getComputedStyle(w));
        expect([words[1]!.animationDelay, words[1]!.animationDuration]).toEqual(['0.1s', '2s']);
        const morph = page.querySelector('ge-morphing-text')!;
        (morph as unknown as { texts: string[] }).texts = ['a', 'b'];
        await (morph as unknown as { updateComplete: Promise<unknown> }).updateComplete;
        expect(getComputedStyle(morph.shadowRoot!.querySelector('.text')!).transitionDuration).toBe('1s');
        expect(getComputedStyle(page.querySelector('ge-magnetic')!).transitionDuration).toBe('0.3s');
        const items = [...page.querySelectorAll('ge-speed-dial-item')].map((item) => getComputedStyle(item.shadowRoot!.querySelector('.item')!));
        expect(items.map((style) => [style.transitionDuration.split(', ')[0], style.transitionDelay.split(', ')[0]])).toEqual([['0.4s', '0.16s'], ['0.4s', '0s']]);
    });
});

describe('script-driven durations follow --motion', () => {
    it('scales the Web Animations of ripple, the button ripple, blur-fade, flip-text, marquee, orbit, stagger-children and copy-to', async () => {
        setMotion('2');
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.resolve() }, configurable: true });
        const page = await mount(`
            <ge-ripple duration="300" style="display:block;width:80px;height:40px"><button style="width:100%;height:100%">r</button></ge-ripple>
            <ge-button ripple>b</ge-button>
            <ge-blur-fade duration="500" delay="100"><p>fade</p></ge-blur-fade>
            <ge-flip-text text="ab" delay="50" duration="500"></ge-flip-text>
            <div style="width:200px;height:40px"><ge-marquee speed="8"><span style="display:inline-block;width:100px">A</span></ge-marquee></div>
            <div style="position:relative;width:200px;height:200px"><ge-orbit duration="10" delay="1"><span>o</span></ge-orbit></div>
            <ge-stagger-children duration="400" stagger-delay="80"><p>1</p><p>2</p></ge-stagger-children>
            <div style="padding:40px"><ge-copy-to value="x"><button>copy</button></ge-copy-to></div>`);
        await frame();
        const clickCentre = (el: Element) => {
            const box = el.getBoundingClientRect();
            el.dispatchEvent(new MouseEvent('click', { clientX: box.left + 5, clientY: box.top + 5, detail: 1, bubbles: true, composed: true }));
        };

        const ripple = page.querySelector('ge-ripple')!;
        clickCentre(ripple);
        expect(timing(ripple.shadowRoot!.querySelector('.wave')!).duration).toBe(600);

        const button = page.querySelector('ge-button')!.shadowRoot!.querySelector('button')!;
        clickCentre(button);
        expect(timing(button.querySelector('span') ?? button.lastElementChild!).duration).toBe(1200);

        const fade = page.querySelector<GeBlurFade>('ge-blur-fade')!;
        fade.playAnimation();
        expect(timing(fade)).toMatchObject({ duration: 1000, delay: 200 });

        const flip = page.querySelector<GeFlipText>('ge-flip-text')!;
        flip.playAnimation();
        expect(timing(flip.shadowRoot!.querySelectorAll('.char')[1]!)).toMatchObject({ duration: 1000, delay: 100 });

        expect(timing(page.querySelector('ge-marquee')!.shadowRoot!.querySelector('.track')!).duration).toBe(16000);
        expect(timing(page.querySelector('ge-orbit')!)).toMatchObject({ duration: 20000, delay: 2000 });

        const stagger = page.querySelector<GeStaggerChildren>('ge-stagger-children')!;
        stagger.play();
        expect(timing(stagger.children[1]!)).toMatchObject({ duration: 800, delay: 160 });

        page.querySelector('ge-copy-to button')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await wait(0);
        const badge = document.querySelector('[data-slot="copy-to-indicator"]')!;
        expect(timing(badge).duration).toBe(300);
        badge.remove();
        delete (navigator as { clipboard?: unknown }).clipboard;
    });

    it('starts none of them at --motion 0', async () => {
        setMotion('0');
        const page = await mount(`
            <ge-ripple style="display:block;width:80px;height:40px"><button style="width:100%;height:100%">r</button></ge-ripple>
            <div style="width:200px;height:40px"><ge-marquee speed="8"><span style="display:inline-block;width:100px">A</span></ge-marquee></div>
            <div style="position:relative;width:200px;height:200px"><ge-orbit><span>o</span></ge-orbit></div>`);
        await frame();
        const ripple = page.querySelector('ge-ripple')!;
        ripple.dispatchEvent(new MouseEvent('click', { clientX: 5, clientY: 5, detail: 1, bubbles: true, composed: true }));
        expect(ripple.shadowRoot!.querySelectorAll('.wave')).toHaveLength(0);
        expect(page.querySelector('ge-marquee')!.shadowRoot!.querySelector('.track')!.getAnimations()).toHaveLength(0);
        expect(page.querySelector('ge-orbit')!.getAnimations()).toHaveLength(0);
    });

    it('rolls a ticker digit for 300ms times --motion, read once per count by the ticker and handed to its digits', async () => {
        const page = await mount('<ge-number-ticker value="1" duration="0.05"></ge-number-ticker><ge-number-ticker-digit digit="1"></ge-number-ticker-digit>');
        setMotion('2');
        const lone = page.querySelector<GeNumberTickerDigit>(':scope > ge-number-ticker-digit')!;
        lone.digit = '2';
        await lone.updateComplete;
        expect(timing(lone.shadowRoot!.querySelector('.column')!).duration).toBe(600);

        const ticker = page.querySelector<GeNumberTicker>('ge-number-ticker')!;
        ticker.value = 5;
        await ticker.updateComplete;
        await wait(150);
        const digit = ticker.shadowRoot!.querySelector<GeNumberTickerDigit>('ge-number-ticker-digit')!;
        expect(digit.motion).toBe(2);
    });

    it('ends a dock bounce after 750ms times --motion', async () => {
        setMotion('0.2');
        const page = await mount('<ge-dock-item></ge-dock-item>');
        const item = page.querySelector<GeDockItem>('ge-dock-item')!;
        item.startBounce();
        expect(item.bouncing).toBe(true);
        await wait(250);
        expect(item.bouncing).toBe(false);
    });

    it('scales a sortable\'s reorder slide and land effects: a built-in plays for its time times --motion, a class of yours comes off after 700ms times --motion', async () => {
        const row = 'style="display:block;height:30px"';
        const markup = `<ge-sortable><ge-sortable-item ${row}>A</ge-sortable-item><ge-sortable-item ${row}>B</ge-sortable-item></ge-sortable>`;
        const page = await mount(markup + markup);
        const [one, two] = [...page.querySelectorAll<GeSortable>('ge-sortable')];
        const move = async (list: GeSortable) => {
            const first = list.querySelector<HTMLElement>('ge-sortable-item')!;
            first.focus();
            first.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, composed: true }));
            first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
            await wait(30);
            return first;
        };
        setMotion('2');
        one!.landEffect = () => 'ge-sortable-land-flash';
        const flashed = await move(one!);
        const durations = (el: Element, composite: CompositeOperation) => el.getAnimations().filter((a) => (a.effect as KeyframeEffect).composite === composite).map((a) => a.effect!.getTiming().duration);
        expect(durations(flashed, 'add')).toEqual([1100]); // the 550ms flash
        expect(durations(flashed, 'replace')).toEqual([400]); // the 200ms FLIP slide to the new slot

        setMotion('0.1');
        two!.landEffect = () => 'landed';
        const landed = await move(two!);
        expect(landed.classList.contains('landed')).toBe(true);
        await wait(120);
        expect(landed.classList.contains('landed')).toBe(false);
    });
});
