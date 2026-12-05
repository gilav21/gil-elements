import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../../', import.meta.url);

/** A `sideEffects` glob as a regular expression: `**` any path, `*` any file name part. */
const globToRegex = (glob: string): RegExp => new RegExp(`^${glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\//g, '(?:.*/)?').replace(/\*/g, '[^/]*')}$`);

describe('package.json sideEffects', () => {
    it('lists every lazy entry of the data table (a bundler must keep what a lazy module defines as a side effect)', () => {
        const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')) as { sideEffects: string[] };
        const vite = readFileSync(new URL('vite.config.ts', root), 'utf8');
        const entries = [...vite.matchAll(/'(data-table\/lazy\/[a-z-]+)':/g)].map((match) => `dist/${match[1]}.js`);
        expect(entries.length).toBeGreaterThanOrEqual(5);
        const patterns = pkg.sideEffects.map(globToRegex);
        for (const entry of entries) expect(patterns.some((pattern) => pattern.test(entry)), entry).toBe(true);
        // wave5: and their SOURCES, for a consumer (or the parity bundle) that builds from `src`: a bare import of a lazy module must not be dropped.
        for (const entry of entries) {
            const source = entry.replace(/^dist\//, 'src/').replace(/\.js$/, '.ts');
            expect(patterns.some((pattern) => pattern.test(source)), source).toBe(true);
        }
    });

    it('lists the locale modules and the full bundle (wave 8: each exists only for what it registers), built and as sources, and exports them', () => {
        const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')) as { sideEffects: string[]; exports: Record<string, { default: string; development: string }> };
        const vite = readFileSync(new URL('vite.config.ts', root), 'utf8');
        const entries = [...vite.matchAll(/'(data-table\/(?:locales\/[a-z-]+|full))':/g)].map((match) => match[1] as string);
        expect(entries).toHaveLength(10);
        const patterns = pkg.sideEffects.map(globToRegex);
        for (const entry of entries) {
            const exported = pkg.exports[`./${entry}`];
            expect(exported, entry).toEqual(expect.objectContaining({ default: `./dist/${entry}.js`, development: `./src/${entry}.ts` }));
            for (const file of [`dist/${entry}.js`, `src/${entry}.ts`]) expect(patterns.some((pattern) => pattern.test(file)), file).toBe(true);
        }
    });
});
