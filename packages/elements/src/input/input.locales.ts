import { pickLocale } from '../shared/locale-lookup.js';

/**
 * Locale dictionary for `<ge-input>`. The English default matches the
 * previously hardcoded label, so consumers who set no locale see no change.
 */
export interface InputLocale {
    code: string;
    rtl?: boolean;
    /** `aria-label` of the clear button shown when `clearable` is set and the field has a value. */
    clear: string;
}

export const INPUT_LOCALES: Record<string, InputLocale | undefined> & { en: InputLocale } = {
    en: { code: 'en', clear: 'Clear' },
    he: { code: 'he', rtl: true, clear: 'נקה' },
    ar: { code: 'ar', rtl: true, clear: 'مسح' },
    de: { code: 'de', clear: 'Leeren' },
    fr: { code: 'fr', clear: 'Effacer' },
    es: { code: 'es', clear: 'Borrar' },
    ja: { code: 'ja', clear: 'クリア' },
    zh: { code: 'zh', clear: '清除' },
    ru: { code: 'ru', clear: 'Очистить' },
    pt: { code: 'pt', clear: 'Limpar' },
};

/** An object is filled from English; an id is looked up; anything else follows the page's `lang`, then English. */
export function resolveInputLocale(input?: string | InputLocale | null): InputLocale {
    return pickLocale(INPUT_LOCALES, input);
}
