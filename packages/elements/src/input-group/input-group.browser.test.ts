import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import '@gilav21/elements-base/tokens.css';
import './define.js';
import '../button/define.js';
import '../input/define.js';
import { mount, useTheme } from '../test-utils.js';
import type { GeInputGroup, GeInputGroupInput } from './index.js';

const MARKUP = `<form id="form"><ge-input-group id="group" style="width:20rem">
  <ge-input-group-addon><ge-input-group-text>https://</ge-input-group-text></ge-input-group-addon>
  <ge-input-group-input id="field" name="site" value="example.com" aria-label="Website"></ge-input-group-input>
  <ge-input-group-addon align="inline-end"><ge-button id="copy" size="sm" variant="ghost">Copy</ge-button></ge-input-group-addon>
</ge-input-group><button id="after" type="button">after</button></form>`;

const group = (page: HTMLElement) => page.querySelector<GeInputGroup>('ge-input-group')!;
const field = (page: HTMLElement) => page.querySelector<GeInputGroupInput>('ge-input-group-input')!;
const row = (page: HTMLElement) => group(page).shadowRoot!.querySelector('fieldset')!;
const settle = async (page: HTMLElement) => {
    for (let round = 0; round < 2; round++) {
        await group(page).updateComplete;
        await field(page).updateComplete;
        await new Promise((r) => setTimeout(r, 0));
    }
};

describe('ge-input-group', () => {
    it('shows one focus ring while the field has focus, and not while an addon button does', async () => {
        const page = await mount(MARKUP);
        await settle(page);

        expect(row(page).hasAttribute('data-focus')).toBe(false);
        field(page).inner!.focus();
        await settle(page);
        expect(row(page).hasAttribute('data-focus')).toBe(true);
        expect(getComputedStyle(row(page)).boxShadow).not.toBe('none');

        page.querySelector<HTMLElement>('#copy')!.shadowRoot!.querySelector('button')!.focus();
        await settle(page);
        expect(row(page).hasAttribute('data-focus')).toBe(false);

        field(page).inner!.focus();
        page.querySelector<HTMLElement>('#after')!.focus();
        await settle(page);
        expect(row(page).hasAttribute('data-focus')).toBe(false);
    });

    it('disables the field and dims the row when the group is disabled, and undoes both', async () => {
        const page = await mount(MARKUP);
        await settle(page);
        expect(field(page).inner!.disabled).toBe(false);

        group(page).disabled = true;
        await settle(page);
        expect(field(page).inner!.disabled).toBe(true);
        expect(getComputedStyle(row(page)).opacity).toBe('0.5');

        group(page).disabled = false;
        await settle(page);
        expect(field(page).inner!.disabled).toBe(false);
        expect(getComputedStyle(row(page)).opacity).toBe('1');
    });

    it('is a form field: submits its value, follows typing, resets, and takes its name from aria-label', async () => {
        const page = await mount(MARKUP);
        await settle(page);
        const form = page.querySelector<HTMLFormElement>('#form')!;
        const sent = () => new FormData(form).get('site');

        expect(sent()).toBe('example.com');
        expect(field(page).inner!.getAttribute('aria-label')).toBe('Website');
        await userEvent.clear(field(page).inner!);
        await userEvent.type(field(page).inner!, 'gil.dev');
        expect(field(page).value).toBe('gil.dev');
        expect(sent()).toBe('gil.dev');

        form.reset();
        await settle(page);
        expect(field(page).value).toBe('example.com');
        expect(sent()).toBe('example.com');
    });

    it('re-fires change on the host when an edit is committed', async () => {
        const page = await mount(MARKUP);
        await settle(page);
        let fired = 0;
        field(page).addEventListener('change', () => fired++);
        await userEvent.type(field(page).inner!, 'x');
        await userEvent.tab();

        expect(fired).toBe(1);
    });

    it('lays the field out between its addons and gives the underline variant no side border', async () => {
        const page = await mount(MARKUP);
        await settle(page);
        const [start, end] = [...page.querySelectorAll('ge-input-group-addon')].map((a) => a.shadowRoot!.querySelector('.addon')!.getBoundingClientRect());
        const input = field(page).inner!.getBoundingClientRect();

        expect(input.left).toBeGreaterThanOrEqual(start.right);
        expect(input.right).toBeLessThanOrEqual(end.left);
        group(page).variant = 'underline';
        await settle(page);
        const style = getComputedStyle(row(page));
        expect([style.borderTopWidth, style.borderLeftWidth, style.borderBottomWidth]).toEqual(['0px', '0px', '1px']);
    });

    describe.each(['light', 'dark'] as const)('%s theme', (theme) => {
        useTheme(theme);
        it('has no axe violations', async () => {
            const page = await mount(MARKUP);
            await settle(page);
            const out = await axe.run(page, { rules: { 'color-contrast': { enabled: false } } });
            expect(out.violations).toEqual([]);
        });
    });
});

describe('ge-input inside ge-input-group (shadcn-angular #284)', () => {
    const container = (el: Element) => el.shadowRoot!.querySelector<HTMLElement>('[data-slot="input-container"]')!;
    const field = (el: Element) => el.shadowRoot!.querySelector<HTMLInputElement>('input')!;
    const pad = (el: Element) => getComputedStyle(el).paddingInlineStart;

    it.each(['outline', 'underline', 'ghost'] as const)('a clearable input in a %s group draws no second frame, and is inset from the group\'s frame only when it has one', async (variant) => {
        const page = await mount(`<ge-input-group variant="${variant}" style="width:20rem"><ge-input clearable value="Clear me" aria-label="Search"></ge-input></ge-input-group>`);
        const input = page.querySelector('ge-input')!;
        const style = getComputedStyle(container(input));
        expect([style.borderTopWidth, style.borderBottomWidth, style.borderLeftWidth, style.boxShadow]).toEqual(['0px', '0px', '0px', 'none']);
        const clear = input.shadowRoot!.querySelector<HTMLElement>('.clear')!;
        const framed = variant === 'outline';
        expect(pad(field(input))).toBe(framed ? '12px' : '0px');
        expect(getComputedStyle(clear).paddingInlineEnd).toBe(framed ? '8px' : '0px');
    });

    it('turns a plain outline input ghost, keeps an explicit underline one a bottom rule, and follows a change of the group\'s variant', async () => {
        const page = await mount(`<ge-input-group id="g" style="width:20rem"><ge-input id="plain" value="Plain" aria-label="Plain"></ge-input></ge-input-group>
            <ge-input-group style="width:20rem"><ge-input id="under" variant="underline" clearable value="Under" aria-label="Under"></ge-input></ge-input-group>`);
        const plain = getComputedStyle(field(page.querySelector('#plain')!));
        expect([plain.borderTopWidth, plain.paddingLeft]).toEqual(['0px', '0px']);
        const under = getComputedStyle(container(page.querySelector('#under')!));
        expect([under.borderBottomWidth, under.borderTopWidth]).toEqual(['1px', '0px']);

        const input = page.querySelector<GeInputGroup & { variant: string }>('#g')!;
        const prefixed = document.createElement('ge-input');
        prefixed.setAttribute('prefix', '$');
        prefixed.setAttribute('aria-label', 'Amount');
        input.append(prefixed);
        await (prefixed as unknown as { updateComplete: Promise<boolean> }).updateComplete;
        const prefix = () => getComputedStyle(prefixed.shadowRoot!.querySelector('.prefix')!).paddingInlineStart;
        expect(prefix()).toBe('12px');
        input.variant = 'ghost';
        await input.updateComplete;
        await (prefixed as unknown as { updateComplete: Promise<boolean> }).updateComplete;
        expect(prefix()).toBe('0px');
    });

    it('rings the group while the input has focus, and a disabled group disables the input', async () => {
        const page = await mount('<ge-input-group style="width:20rem"><ge-input clearable value="x" aria-label="Search"></ge-input></ge-input-group>');
        const groupEl = page.querySelector<GeInputGroup>('ge-input-group')!;
        const input = page.querySelector('ge-input')!;
        field(input).focus();
        await groupEl.updateComplete;
        expect(groupEl.shadowRoot!.querySelector('fieldset')!.hasAttribute('data-focus')).toBe(true);
        groupEl.disabled = true;
        await groupEl.updateComplete;
        await (input as unknown as { updateComplete: Promise<boolean> }).updateComplete;
        expect(field(input).disabled).toBe(true);
        // The group dims the row once; the input and its container do not dim again.
        expect([getComputedStyle(field(input)).opacity, getComputedStyle(container(input)).opacity]).toEqual(['1', '1']);
    });

    it('does not dim an input that is disabled itself again inside a disabled group', async () => {
        const page = await mount('<ge-input-group disabled style="width:20rem"><ge-input disabled clearable value="x" aria-label="Both"></ge-input></ge-input-group>');
        const input = page.querySelector('ge-input')!;
        await (input as unknown as { updateComplete: Promise<boolean> }).updateComplete;
        expect([getComputedStyle(field(input)).opacity, getComputedStyle(container(input)).opacity]).toEqual(['1', '1']);
    });

    it('draws its own frame, re-enables and submits again once moved out of a disabled group', async () => {
        const page = await mount('<form><ge-input-group disabled style="width:20rem"><ge-input name="q" value="x" aria-label="Moved"></ge-input></ge-input-group></form>');
        const form = page.querySelector('form')!;
        const input = page.querySelector('ge-input')!;
        const settled = () => (input as unknown as { updateComplete: Promise<boolean> }).updateComplete;
        await settled();
        expect(field(input).disabled).toBe(true);
        form.append(input);
        await settled();
        expect(field(input).disabled).toBe(false);
        expect(getComputedStyle(field(input)).borderTopWidth).toBe('1px');
        expect(Object.fromEntries(new FormData(form).entries())).toEqual({ q: 'x' });
    });

    it('joins a group that a wrapper renders in its shadow root and slots the input into', async () => {
        const page = await mount('<div id="wrapper"><ge-input clearable value="slotted" aria-label="Slotted"></ge-input></div>');
        const wrapper = page.querySelector('#wrapper')!;
        wrapper.attachShadow({ mode: 'open' }).innerHTML = '<ge-input-group style="width:20rem"><slot></slot></ge-input-group>';
        const input = page.querySelector('ge-input')!;
        // Re-connect so it looks for a group now that the slot exists.
        wrapper.append(input);
        await (input as unknown as { updateComplete: Promise<boolean> }).updateComplete;
        expect(getComputedStyle(container(input)).borderTopWidth).toBe('0px');
    });

    it('does not adopt a ge-input that another component renders in its own shadow root', async () => {
        const page = await mount('<ge-input-group style="width:20rem" disabled><div id="host"></div></ge-input-group>');
        const host = page.querySelector('#host')!;
        const shadow = host.attachShadow({ mode: 'open' });
        shadow.innerHTML = '<ge-input clearable value="inside" aria-label="Inside"></ge-input>';
        const input = shadow.querySelector('ge-input')!;
        await (input as unknown as { updateComplete: Promise<boolean> }).updateComplete;
        expect(field(input).disabled).toBe(false);
        expect(getComputedStyle(container(input)).borderTopWidth).toBe('1px');
    });

    it('leaves a field disabled by its group out of the form data, as a disabled fieldset does, and puts it back when re-enabled', async () => {
        const page = await mount(`<form><ge-input-group style="width:20rem">
            <ge-input name="a" value="one" aria-label="A"></ge-input>
            <ge-input-group-input name="b" value="two" aria-label="B"></ge-input-group-input>
        </ge-input-group></form>`);
        const form = page.querySelector('form')!;
        const groupEl = page.querySelector<GeInputGroup>('ge-input-group')!;
        const fields = [...page.querySelectorAll('ge-input, ge-input-group-input')] as unknown as { updateComplete: Promise<boolean> }[];
        const submitted = () => Object.fromEntries(new FormData(form).entries());
        const settled = async () => {
            await groupEl.updateComplete;
            for (const f of fields) await f.updateComplete;
        };
        await settled();
        expect(submitted()).toEqual({ a: 'one', b: 'two' });
        groupEl.disabled = true;
        await settled();
        expect(submitted()).toEqual({});
        groupEl.disabled = false;
        await settled();
        expect(submitted()).toEqual({ a: 'one', b: 'two' });
    });
});
