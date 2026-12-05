import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The import rules of the infinite-canvas folder (docs/infinite-canvas-port.md, section 2.7), like
 * `data-table-core-boundary.node.test.ts` for the table:
 *
 * - An addon (`addons/<id>/`) never imports the canvas element or the node-editor element, so an addon entry does not carry
 *   either. It talks to the editor through properties, events and the public API, and imports for real only DOM-free
 *   modules: the node editor's model files (`node-editor/node-editor.<part>.js`) and the canvas's `transform` and
 *   `spatial-hash` (the groups addon needs `SpatialHash`). Anything else of the canvas or the editor only as `import type`.
 *   It also imports no other addon, and outside the folder only `shared/*`, another element's `define` or class file, lit
 *   and the base package.
 * - The model files themselves are DOM-free plain TypeScript, and import nothing but each other, the canvas's DOM-free
 *   modules and `shared/*`; otherwise "a pure module" would let an addon reach an element through it. The name is the
 *   contract: `node-editor/node-editor.<part>.ts` is a model file, so a file of the element is named otherwise
 *   (`node-editor.ts`, `node-editor-<part>.ts`, `sub/`).
 * - The canvas imports nothing of the node editor or of an addon, and the node editor nothing of an addon.
 */

const DIRECTORY = new URL('.', import.meta.url);
/** Every source of the folder (relative, forward slashes), subfolders included. */
const SOURCES = (readdirSync(DIRECTORY, { recursive: true }) as string[])
    .map((name) => name.replaceAll('\\', '/'))
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts') && !name.endsWith('.d.ts'));
const read = (name: string): string => readFileSync(new URL(name, DIRECTORY), 'utf8');

/** Each import / re-export statement (and dynamic import), with whether it is type-only (`import type`, `export type`). */
function statementsOf(source: string): { specifier: string; typeOnly: boolean }[] {
    const statements = [...source.matchAll(/^\s*(?:import|export)\s+(type\s+)?(?:[^;'"]*?\sfrom\s*)?['"]([^'"]+)['"]/gm)].map((m) => ({ specifier: m[2] as string, typeOnly: m[1] !== undefined }));
    const dynamic = [...source.matchAll(/import\s*\(\s*['"]([^'"]+)['"]/g)].map((m) => ({ specifier: m[1] as string, typeOnly: false }));
    return [...statements, ...dynamic];
}

/** The canvas modules with no DOM in them, which an addon and the model may import for real. */
const CANVAS_PURE = new Set(['infinite-canvas.transform.js', 'infinite-canvas.spatial-hash.js', 'infinite-canvas.types.js']);
/** A node-editor model file: `node-editor/node-editor.<part>.js`, never the element (`node-editor.js`), `index`, `define` or `sub/`. */
const isModelFile = (target: string): boolean => /^node-editor\/node-editor\.[a-z.-]+\.js$/.test(target);

/** Where `specifier`, imported by `name` (relative to this folder), points, relative to this folder. */
const targetOf = (name: string, specifier: string): string => posix.normalize(posix.join(posix.dirname(name), specifier));

/** What is wrong with the imports of the addon source `name` (`addons/<id>/...`), one message each. */
function addonImportProblems(name: string, source: string): string[] {
    const own = `addons/${name.split('/')[1]}/`;
    const problems: string[] = [];
    for (const { specifier, typeOnly } of statementsOf(source)) {
        if (!specifier.startsWith('.')) {
            if (!/^(lit|@gilav21\/elements-base)(\/|$)/.test(specifier)) problems.push(`${specifier}: a package`);
            continue;
        }
        // A path that leaves this folder and comes back in (`../infinite-canvas/define.js`) is judged as the in-folder path.
        const target = targetOf(name, specifier).replace(/^\.\.\/infinite-canvas\//, '');
        if (target.startsWith(own)) continue;
        if (target.startsWith('addons/')) problems.push(`${specifier}: another addon`);
        else if (target.startsWith('../shared/')) continue;
        else if (target.startsWith('../')) {
            if (!/^\.\.\/([a-z-]+)\/(define|\1)\.js$/.test(target)) problems.push(`${specifier}: not an element's define or class file`);
        } else if (!typeOnly && !CANVAS_PURE.has(target) && !isModelFile(target)) {
            problems.push(`${specifier}: the canvas or the node editor beyond its DOM-free modules (import type only)`);
        }
    }
    return problems;
}

/** What is wrong with the imports of the model file `name` (`node-editor/node-editor.<part>.ts`), one message each. */
function modelImportProblems(name: string, source: string): string[] {
    const problems: string[] = [];
    for (const { specifier, typeOnly } of statementsOf(source)) {
        if (!specifier.startsWith('.')) {
            if (!typeOnly) problems.push(`${specifier}: a package`);
            continue;
        }
        const target = targetOf(name, specifier);
        if (target.startsWith('../shared/') || CANVAS_PURE.has(target) || isModelFile(target)) continue;
        problems.push(`${specifier}: not a model file, a DOM-free canvas module or shared`);
    }
    // Comments and one-line strings do not count: "not in the document." is prose.
    const code = source
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '')
        .replace(/(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g, "''");
    // `?.` counts as much as `.`: `globalThis.window?.matchMedia(...)` is DOM access too.
    if (/\b(document|window|self|navigator|location|customElements|HTMLElement|matchMedia|requestAnimationFrame|getComputedStyle)\b\s*(\?\.|[.[(])/.test(code)) {
        problems.push('touches the DOM');
    }
    return problems;
}

const ADDON_SOURCES = SOURCES.filter((name) => name.startsWith('addons/'));
const MODEL_SOURCES = SOURCES.filter((name) => isModelFile(name.replace(/\.ts$/, '.js')));
const CANVAS_SOURCES = SOURCES.filter((name) => !name.includes('/'));
const EDITOR_SOURCES = SOURCES.filter((name) => name.startsWith('node-editor/'));

describe('the addons', () => {
    // None exist before wave 7; each one that lands is checked here by name.
    for (const name of ADDON_SOURCES) {
        it(`${name} imports neither element, no other addon, and the canvas and the editor only through their DOM-free modules`, () => {
            expect(addonImportProblems(name, read(name))).toEqual([]);
        });
    }

    it('the rule refuses the elements, another addon and a package, and allows the DOM-free modules, types and the rest', () => {
        const source = [
            `import { canConnect } from '../../node-editor/node-editor.validate.js';`,
            `import type { EditorNode } from '../../node-editor/node-editor.types.js';`,
            `import { SpatialHash } from '../../infinite-canvas.spatial-hash.js';`,
            `import type { GeInfiniteCanvas } from '../../infinite-canvas.js';`,
            `import type { GeNodeEditor } from '../../node-editor/index.js';`,
            `import { signal } from '../../../shared/read-signal.js';`,
            `import '../../../context-menu/define.js';`,
            `import { html } from 'lit';`,
            `import { helper } from './helper.js';`,
            `import { GeInfiniteCanvas } from '../../infinite-canvas.js';`,
            `import '../../define.js';`,
            `import { GeNodeEditor } from '../../node-editor/node-editor.js';`,
            `export * from '../../node-editor/index.js';`,
            `import '../../node-editor/define.js';`,
            `import { NodeCard } from '../../node-editor/sub/node-editor-node.js';`,
            `import { CanvasEdgeRenderer } from '../../infinite-canvas.edge-renderer.js';`,
            `import {\n    membership,\n} from '../groups/groups.utils.js';`,
            `import { x } from 'some-package';`,
            `const lazy = () => import('../../infinite-canvas.js');`,
            `import { y } from '../../../context-menu/context-menu-content.js';`,
            `import { GeInfiniteCanvas as Again } from '../../../infinite-canvas/infinite-canvas.js';`,
            `import '../../../infinite-canvas/define.js';`,
            `import { SpatialHash as Hash } from '../../../infinite-canvas/infinite-canvas.spatial-hash.js';`,
        ].join('\n');
        expect(addonImportProblems('addons/minimap/minimap.ts', source)).toEqual([
            '../../infinite-canvas.js: the canvas or the node editor beyond its DOM-free modules (import type only)',
            '../../define.js: the canvas or the node editor beyond its DOM-free modules (import type only)',
            '../../node-editor/node-editor.js: the canvas or the node editor beyond its DOM-free modules (import type only)',
            '../../node-editor/index.js: the canvas or the node editor beyond its DOM-free modules (import type only)',
            '../../node-editor/define.js: the canvas or the node editor beyond its DOM-free modules (import type only)',
            '../../node-editor/sub/node-editor-node.js: the canvas or the node editor beyond its DOM-free modules (import type only)',
            '../../infinite-canvas.edge-renderer.js: the canvas or the node editor beyond its DOM-free modules (import type only)',
            '../groups/groups.utils.js: another addon',
            'some-package: a package',
            "../../../context-menu/context-menu-content.js: not an element's define or class file",
            // out of the folder and back in is still the canvas element
            '../../../infinite-canvas/infinite-canvas.js: the canvas or the node editor beyond its DOM-free modules (import type only)',
            '../../../infinite-canvas/define.js: the canvas or the node editor beyond its DOM-free modules (import type only)',
            // dynamic imports are read after the statements
            '../../infinite-canvas.js: the canvas or the node editor beyond its DOM-free modules (import type only)',
        ]);
    });
});

describe('the node-editor model', () => {
    it('finds its files', () => {
        expect(MODEL_SOURCES).toEqual(
            expect.arrayContaining([
                'node-editor/node-editor.types.ts',
                'node-editor/node-editor.layout.ts',
                'node-editor/node-editor.graph.ts',
                'node-editor/node-editor.validate.ts',
                'node-editor/node-editor.history.ts',
                'node-editor/node-editor.materialize.ts',
                'node-editor/node-editor.serialize.ts',
                'node-editor/node-editor.runtime.types.ts',
            ]),
        );
        expect(MODEL_SOURCES).not.toContain('node-editor/index.ts');
    });

    it.each(MODEL_SOURCES)('%s is plain TypeScript importing only the model, the DOM-free canvas modules and shared', (name) => {
        expect(modelImportProblems(name, read(name))).toEqual([]);
    });

    it('the rule refuses a value import of lit, the canvas element, an element file and DOM access', () => {
        const source = [
            `import type { TemplateResult } from 'lit';`,
            `import { html } from 'lit';`,
            `import type { CanvasEdge } from '../infinite-canvas.types.js';`,
            `import { GeInfiniteCanvas } from '../infinite-canvas.js';`,
            `import { portsOf } from './node-editor.layout.js';`,
            `import { isTouchDevice } from '../../shared/touch.js';`,
            `import { GeNodeEditor } from './node-editor.js';`,
            `/** Reads a JSON document. */`,
            `// or the window.`,
            `throw new Error('not in the document.');`,
            `const x = document.createElement('div');`,
        ].join('\n');
        // A model file cannot reach an element by leaving the folder and coming back either.
        expect(modelImportProblems('node-editor/node-editor.graph.ts', `import { GeInfiniteCanvas } from '../../infinite-canvas/infinite-canvas.js';`)).toEqual([
            '../../infinite-canvas/infinite-canvas.js: not a model file, a DOM-free canvas module or shared',
        ]);
        // Optional chaining and the other globals are DOM access too.
        for (const access of [`const dark = globalThis.window?.matchMedia('(x)');`, `requestAnimationFrame(tick);`, `const h = location.hash;`]) {
            expect(modelImportProblems('node-editor/node-editor.graph.ts', access)).toEqual(['touches the DOM']);
        }
        expect(modelImportProblems('node-editor/node-editor.graph.ts', source)).toEqual([
            'lit: a package',
            '../infinite-canvas.js: not a model file, a DOM-free canvas module or shared',
            './node-editor.js: not a model file, a DOM-free canvas module or shared',
            'touches the DOM',
        ]);
    });
});

describe('the canvas and the node editor', () => {
    it('finds the sources of both', () => {
        expect(CANVAS_SOURCES).toEqual(expect.arrayContaining(['infinite-canvas.ts', 'index.ts', 'define.ts']));
        expect(EDITOR_SOURCES).toContain('node-editor/index.ts');
    });

    it.each(CANVAS_SOURCES)('%s imports nothing of the node editor or of an addon', (name) => {
        for (const { specifier } of statementsOf(read(name))) expect(specifier).not.toMatch(/(^|\/)(node-editor|addons)\//);
    });

    it.each(EDITOR_SOURCES)('%s imports nothing of an addon', (name) => {
        for (const { specifier } of statementsOf(read(name))) expect(targetOf(name, specifier).startsWith('addons/')).toBe(false);
    });
});
