import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveAddonLocale } from './addon-locale.js';
import { registerAddonLocale } from './addon-locale-register.js';

interface Labels {
    code?: string;
    save: string;
    cancel: string;
    nested: { a: string; b: string };
}

const en: Labels = { code: 'en', save: 'Save', cancel: 'Cancel', nested: { a: 'A', b: 'B' } };
const table = (): Record<string, Labels | undefined> & { en: Labels } => ({ en });

afterEach(() => vi.restoreAllMocks());

describe('registerAddonLocale', () => {
    it('stores the dictionary under the lowercase id with `-`, found by the host code and its prefixes', () => {
        const t = table();
        registerAddonLocale(t, 'pt_BR', { code: 'pt-br', save: 'Salvar', cancel: 'Cancelar', nested: { a: 'Á', b: 'B́' } });
        expect(Object.keys(t)).toEqual(['en', 'pt-br']);
        expect(resolveAddonLocale(t, { resolvedLocale: { code: 'pt-BR' } }).save).toBe('Salvar');
        expect(resolveAddonLocale(t, { resolvedLocale: { code: 'pt' } }).save).toBe('Save'); // a prefix of the id is not the id
    });

    it('fills what the dictionary leaves out from English, nested too, and names an unnamed one by its id', () => {
        const t = table();
        registerAddonLocale(t, 'de', { save: 'Speichern', nested: { a: 'Ä' } as Labels['nested'] });
        expect(t['de']).toEqual({ code: 'de', save: 'Speichern', cancel: 'Cancel', nested: { a: 'Ä', b: 'B' } });
    });

    it('does not invent a code for a table whose entries carry none', () => {
        const t: Record<string, { ok: string } | undefined> & { en: { ok: string } } = { en: { ok: 'OK' } };
        registerAddonLocale(t, 'he', {});
        expect(t['he']).toEqual({ ok: 'OK' });
    });

    it('replaces a language registered before', () => {
        const t = table();
        registerAddonLocale(t, 'fr', { save: 'Enregistrer' });
        registerAddonLocale(t, 'FR', { cancel: 'Annuler' });
        expect(t['fr']?.save).toBe('Save');
        expect(t['fr']?.cancel).toBe('Annuler');
    });

    it('refuses `__proto__` with a warning and leaves the table as it was', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const t = table();
        registerAddonLocale(t, '__PROTO__', { save: 'x' });
        expect(Object.getPrototypeOf(t)).toBe(Object.prototype);
        expect(Object.keys(t)).toEqual(['en']);
        expect(warn).toHaveBeenCalledTimes(1);
    });
});
