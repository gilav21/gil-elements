import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..');
const TOKENS = join(SRC, '..', '..', 'base', 'src', 'tokens.css');

/**
 * Not scaled on purpose. Loading indicators keep their speed at every `--motion` level, reduced motion included: one
 * that stops no longer says work is pending (WCAG 2.3.3 treats progress indicators as essential motion).
 * `spinner/spinner.css` is the spinner element, every rule of it. Any other declaration that times a loading indicator
 * marks itself with a `/* loading indicator *\/` comment inside its value.
 */
const LOADING_FILES = new Set(['spinner/spinner.css']);
const LOADING_ANIMATION = /^\s*(?:spin|overlay-spin|ge-virtual-spin|ge-spin|ge-rte-auto-upload-shimmer)\s/;
/** Owned by the data-table work in flight; it scales its own durations when it lands. */
const SKIPPED_DIRS = ['data-table/'];

const DECLARATION = /(?<![\w-])((?:-webkit-)?(?:transition|animation)(?:-duration|-delay)?)\s*:([^;{}]*)/g;
const TIME = /(?<![\w.-])(\d*\.?\d+)(ms|s)(?![\w-])/g;

/** A transition or animation list split into its comma-separated entries, commas inside functions left alone. */
function entries(value: string): string[] {
    const parts: string[] = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < value.length; i++) {
        const char = value[i];
        if (char === '(') depth++;
        else if (char === ')') depth--;
        else if (char === ',' && depth === 0) {
            parts.push(value.slice(start, i));
            start = i + 1;
        }
    }
    parts.push(value.slice(start));
    return parts;
}

function cssFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return cssFiles(path);
        return name.endsWith('.css') ? [path] : [];
    });
}

/** Every non-zero time in a transition or animation declaration that is not multiplied by `--motion`. */
function unscaled(path: string): string[] {
    const found: string[] = [];
    for (const [, property, value] of readFileSync(path, 'utf8').matchAll(DECLARATION)) {
        if (value!.includes('/* loading indicator */')) continue;
        // Entry by entry: one scaled transition does not excuse another in the same list.
        for (const entry of entries(value!)) {
            if (entry.includes('var(--motion')) continue;
            if (property!.startsWith('animation') && LOADING_ANIMATION.test(entry)) continue;
            for (const [time, amount] of entry.matchAll(TIME)) {
                if (Number(amount) !== 0) found.push(`${property}:${value!.trim()} (${time})`);
            }
        }
    }
    return found;
}

describe('every CSS duration follows --motion', () => {
    it('multiplies each transition and animation time in every element stylesheet by var(--motion, 1), loading indicators excepted', () => {
        const offenders: string[] = [];
        for (const path of [...cssFiles(SRC), TOKENS]) {
            const rel = relative(SRC, path).split(sep).join('/');
            if (LOADING_FILES.has(rel) || SKIPPED_DIRS.some((dir) => rel.startsWith(dir))) continue;
            for (const entry of unscaled(path)) offenders.push(`${rel}: ${entry}`);
        }
        expect(offenders).toEqual([]);
    });

    it('caps a countdown bar retargeted every second at 1s, so a --motion above 1 cannot make it lag the count', () => {
        for (const file of ['toast/toast.css', 'kanban/kanban.css']) {
            expect(readFileSync(join(SRC, file), 'utf8'), file).toMatch(/transition: width calc\(1(?:000ms|s) \* min\(var\(--motion, 1\), 1\)\) linear;/);
        }
    });

    it('never stops a loading spinner under reduced motion', () => {
        for (const path of cssFiles(SRC)) {
            const rel = relative(SRC, path).split(sep).join('/');
            if (SKIPPED_DIRS.some((dir) => rel.startsWith(dir))) continue;
            const stops = readFileSync(path, 'utf8').match(/prefers-reduced-motion: reduce\)\s*\{[^@]*?\.(?:spinner|spin|ring)\b[^{]*\{\s*animation: none/g);
            expect(stops, rel).toBeNull();
        }
    });

    it('checks each entry of a list and times inside calc(), so an unscaled one cannot hide beside a scaled one', () => {
        const dir = mkdtempSync(join(tmpdir(), 'motion-css-'));
        try {
            const file = join(dir, 'a.css');
            writeFileSync(file, '.a { transition: opacity 200ms ease, transform calc(150ms * var(--motion, 1)) ease; }\n.b { transition: color calc(150ms * 2); }\n.c { transition: width calc(1s * min(var(--motion, 1), 1)) linear, height calc(2s * var(--motion, 1)); }');
            expect(unscaled(file).map((entry) => entry.split(' (').pop())).toEqual(['200ms)', '150ms)']);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('drops --motion to 0 on the root when the OS asks for reduced motion, after the theme blocks so it wins', () => {
        const tokens = readFileSync(TOKENS, 'utf8');
        const rule = tokens.search(/@media \(prefers-reduced-motion: reduce\) \{\s*:root \{\s*--motion: 0;/);
        expect(rule).toBeGreaterThan(tokens.lastIndexOf('[data-theme="dark"]'));
    });
});
