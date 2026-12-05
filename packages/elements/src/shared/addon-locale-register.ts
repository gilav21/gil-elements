import { withFallback } from './locale-lookup.js';

/**
 * Adds (or replaces) `dictionary` in an addon's locale table under `code`: lowercased, `_` as `-` (`pt_BR` is stored as `pt-br`).
 * What it leaves out is filled from the table's `en` (nested objects too), so every entry stays whole. `__proto__` is not an id:
 * ignored, with a warning. Nothing is notified: an addon reads its table when it next resolves its strings (an export, a render).
 */
export function registerAddonLocale<T extends object>(table: Record<string, T | undefined> & { en: T }, code: string, dictionary: Partial<T>): void {
    const id = code.toLowerCase().replaceAll('_', '-');
    if (code.toLowerCase() === '__proto__') {
        console.warn(`[ge-data-table] registerAddonLocale: '${code}' is not a usable language id and was ignored.`);
        return;
    }
    // A table whose entries are named (`code`) names an unnamed dictionary by its id, never as English.
    const named = 'code' in table.en && (dictionary as { code?: unknown }).code === undefined ? { ...dictionary, code: id } : dictionary;
    table[id] = withFallback(table.en, named as T);
}
