/**
 * The i18n gate's detector, as pure functions over source text so it can be tested without reading the tree. It mirrors
 * shadcn-angular's `check:i18n` (`packages/cli/scripts/check-i18n-lib.ts`) for Lit sources.
 *
 * The rule it enforces: every accessible name, description, role description, value text, tooltip or `sr-only` text an
 * element renders by default comes from a locale dictionary the consumer can override, never an English literal in the
 * source. A literal there is announced in English to a Hebrew or Japanese screen-reader user whatever the locale.
 *
 * Shapes it reads:
 * - a static naming attribute in a template, `aria-label="Close"`, with any `${…}` taken out, so the words around a
 *   bound value count (`aria-label="Remove ${chip}"`);
 * - a naming attribute bound to an expression with a string literal in it, `aria-label=${x ?? 'Close'}`, and the same
 *   through `setAttribute('aria-roledescription', 'slide')`;
 * - the text of an element whose class list holds `sr-only`;
 * - a constructor default for a naming member, `this.closeLabel = 'Close'` (a member named `…label`, `…Label`,
 *   `…Description`, `…Text` or `alt`), or of `placeholder`, which names a field that has no label;
 * - a literal fallback after one, `this.ariaLabel ?? 'Rating'`, `img.altText || 'image'`, `getAttribute('aria-label') ?? 'Search'`.
 *
 * Known limits, each a literal the gate cannot tell from a key without following code it does not parse: a literal handed
 * to a helper that renders it (`getChartSummary('Bar chart', n)`), and one built in a member whose name says nothing about
 * labels and reaches an attribute through a variable.
 *
 * Text counts as a literal when it holds a letter (`\p{L}`), so punctuation joining bound values (`${a}: ${b}`) passes.
 */

/** One literal found in a source file. */
export interface I18nViolation {
    /** Path of the file, relative to `packages/elements/src`, with forward slashes. */
    readonly file: string;
    /** 1-based line of the literal. */
    readonly line: number;
    /** The literal text that should come from a locale dictionary. */
    readonly text: string;
    /** Where it sits: the attribute, `sr-only`, `default` or `fallback`. */
    readonly where: string;
}

/** A documented exception or a gap still open. */
export interface I18nAllowance {
    readonly file: string;
    readonly text: string;
    /** Why this literal has no dictionary entry. Required, so every entry is explained. */
    readonly reason: string;
}

/** Attributes whose value is an accessible name, description, role description, value text or tooltip. */
export const NAMING_ATTRIBUTES = ['aria-label', 'aria-description', 'aria-roledescription', 'aria-valuetext', 'alt', 'title', 'data-hint'] as const;

const LETTER = /\p{L}/u;
const ATTRIBUTE_NAMES = NAMING_ATTRIBUTES.join('|');
/** A naming attribute in a template: the name, then a quoted value or a bound expression. */
const TEMPLATE_ATTRIBUTE = new RegExp(String.raw`(?<![\w.:?@-])(${ATTRIBUTE_NAMES})=(?:"([^"]*)"|'([^']*)'|(\$\{))`, 'g');
const SET_ATTRIBUTE = new RegExp(String.raw`setAttribute\(\s*['"](${ATTRIBUTE_NAMES})['"]\s*,`, 'g');
/** An element whose class list holds `sr-only`: its tag name, up to the end of the class attribute. */
const SR_ONLY = /<([a-z][\w-]*)\b[^<>]*?\sclass="[^"]*\bsr-only\b[^"]*"/g;
const VOID_ELEMENT = /^(?:area|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i;
const NAME = String.raw`\w*(?:[lL]abel|Description|Text)|alt\w*`;
/** A constructor default of a naming member, or of `placeholder` (a field's name when it has no label). */
const NAME_DEFAULT = new RegExp(String.raw`\bthis\.(${NAME}|placeholder)\s*=\s*(['"\x60])`, 'g');
/** A `??` or `||` whose left side reads a naming member or attribute, up to the literal after it. */
const NAME_FALLBACK = new RegExp(String.raw`(?:\.(?:${NAME}|placeholder)\b|getAttribute\(\s*['"](?:${ATTRIBUTE_NAMES})['"]\s*\))[^;\n]*?(?:\?\?|\|\|)\s*(?=['"\x60])`, 'g');

const lineAt = (source: string, index: number): number => source.slice(0, index).split('\n').length;

/** `text` without its `${…}` substitutions, nested braces and strings included. */
export function withoutSubstitutions(text: string): string {
    let out = '';
    for (let i = 0; i < text.length; i++) {
        if (text[i] === '$' && text[i + 1] === '{') {
            i = readExpression(text, i + 2) - 1;
            continue;
        }
        out += text[i];
    }
    return out;
}

/**
 * Where the expression starting at `start` (just after `${`) ends: the index after its closing `}`. Strings, template
 * literals and their substitutions are skipped as a whole, so a `}` inside one does not end it.
 */
export function readExpression(source: string, start: number): number {
    let depth = 1;
    let i = start;
    while (i < source.length) {
        const c = source[i]!;
        if (c === "'" || c === '"') i = skipQuoted(source, i);
        else if (c === '`') i = skipTemplate(source, i);
        else {
            if (c === '{') depth++;
            else if (c === '}' && --depth === 0) return i + 1;
            i++;
        }
    }
    return source.length;
}

function skipQuoted(source: string, start: number): number {
    const quote = source[start];
    let i = start + 1;
    while (i < source.length && source[i] !== quote) i += source[i] === '\\' ? 2 : 1;
    return i + 1;
}

function skipTemplate(source: string, start: number): number {
    let i = start + 1;
    while (i < source.length && source[i] !== '`') {
        if (source[i] === '\\') i += 2;
        else if (source[i] === '$' && source[i + 1] === '{') i = readExpression(source, i + 2);
        else i++;
    }
    return i + 1;
}

/** A literal that names something rather than saying it: an attribute read, or an operand of a comparison. */
function isKey(expression: string, start: number, end: number): boolean {
    const before = expression.slice(0, start).trimEnd();
    const after = expression.slice(end).trimStart();
    return /(?:[gs]etAttribute|hasAttribute)\(\s*$/.test(before) || /[=!]==?$/.test(before) || /^[=!]==?/.test(after);
}

/**
 * The string literals an expression holds at its own level that could be shown or announced: not a nested `html` template
 * (markup, read on its own), not an attribute name passed to `getAttribute`, not an operand of `===` or `!==`.
 */
export function stringLiterals(expression: string): string[] {
    const found: string[] = [];
    let i = 0;
    while (i < expression.length) {
        const c = expression[i]!;
        if (c === "'" || c === '"') {
            const end = skipQuoted(expression, i);
            if (!isKey(expression, i, end)) found.push(expression.slice(i + 1, end - 1));
            i = end;
        } else if (c === '`') {
            const end = skipTemplate(expression, i);
            const tagged = /(?:html|svg|css)\s*$/.test(expression.slice(0, i));
            if (!tagged) found.push(withoutSubstitutions(expression.slice(i + 1, end - 1)));
            i = end;
        } else i++;
    }
    return found;
}

const isLanguage = (text: string): boolean => LETTER.test(text);

/** The literal accessible names in one source file. `file` is only copied into the results. */
export function findLiteralNames(source: string, file: string): I18nViolation[] {
    const found: I18nViolation[] = [];
    const add = (index: number, text: string, where: string) => {
        const trimmed = text.trim();
        if (isLanguage(trimmed)) found.push({ file, line: lineAt(source, index), text: trimmed, where });
    };

    for (const match of source.matchAll(TEMPLATE_ATTRIBUTE)) {
        const [, name, double, single, bound] = match;
        if (bound) {
            const start = match.index + match[0].length;
            for (const literal of stringLiterals(source.slice(start, readExpression(source, start) - 1))) add(match.index, literal, name!);
        } else add(match.index, withoutSubstitutions(double ?? single ?? ''), name!);
    }

    for (const match of source.matchAll(SET_ATTRIBUTE)) {
        const start = match.index + match[0].length;
        const end = closingParen(source, start);
        for (const literal of stringLiterals(source.slice(start, end))) add(match.index, literal, match[1]!);
    }

    for (const match of source.matchAll(SR_ONLY)) {
        const tagEnd = startTagEnd(source, match.index + match[0].length);
        if (VOID_ELEMENT.test(match[1]!) || source[tagEnd - 2] === '/') continue;
        const end = source.indexOf('<', tagEnd);
        add(match.index, withoutSubstitutions(source.slice(tagEnd, end < 0 ? tagEnd : end)), 'sr-only');
    }

    for (const match of source.matchAll(NAME_DEFAULT)) {
        const start = match.index + match[0].length - 1;
        const end = match[2] === '`' ? skipTemplate(source, start) : skipQuoted(source, start);
        const literal = source.slice(start + 1, end - 1);
        add(match.index, match[2] === '`' ? withoutSubstitutions(literal) : literal, `default of ${match[1]}`);
    }

    for (const match of source.matchAll(NAME_FALLBACK)) {
        const start = match.index + match[0].length;
        const end = source[start] === '`' ? skipTemplate(source, start) : skipQuoted(source, start);
        add(match.index, withoutSubstitutions(source.slice(start + 1, end - 1)), 'fallback');
    }

    return dedupe(found);
}

/** The index after the `>` that ends a start tag, reading from inside it: a `>` in a quoted value or a `${…}` does not. */
function startTagEnd(source: string, start: number): number {
    let i = start;
    while (i < source.length && source[i] !== '>') {
        if (source[i] === '"' || source[i] === "'") i = skipQuoted(source, i);
        else if (source[i] === '$' && source[i + 1] === '{') i = readExpression(source, i + 2);
        else i++;
    }
    return i + 1;
}

/** The index of the `)` closing a call whose arguments start at `start`. */
function closingParen(source: string, start: number): number {
    let depth = 1;
    let i = start;
    while (i < source.length) {
        const c = source[i]!;
        if (c === "'" || c === '"') i = skipQuoted(source, i);
        else if (c === '`') i = skipTemplate(source, i);
        else {
            if (c === '(') depth++;
            else if (c === ')' && --depth === 0) return i;
            i++;
        }
    }
    return source.length;
}

function dedupe(violations: I18nViolation[]): I18nViolation[] {
    const seen = new Set<string>();
    return violations.filter((v) => {
        const key = `${v.line}\u0000${v.text}\u0000${v.where}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

/** `violations` without the ones an allowance covers (same file, same text). */
export function withoutAllowed(violations: readonly I18nViolation[], allowed: readonly I18nAllowance[]): I18nViolation[] {
    return violations.filter((v) => !allowed.some((a) => a.file === v.file && a.text === v.text));
}

/** Files the gate reads: element sources, not tests, fixtures, type declarations or the dictionaries themselves. */
export function isScannedSource(file: string): boolean {
    if (!file.endsWith('.ts') || file.endsWith('.d.ts')) return false;
    if (/\.(?:browser|node)\.test\.ts$|-fixtures\.ts$|(?:^|\/)test-utils\.ts$/.test(file)) return false;
    if (/(?:\.locales|-locales?)\.ts$|(?:^|\/)locales\//.test(file)) return false;
    return file !== 'shared/i18n-literals.ts';
}
