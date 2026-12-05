import { pickLocale } from '../shared/locale-lookup.js';

/**
 * Locale dictionary for `<ge-split-button>`. The English default matches the
 * previously hardcoded label, so consumers who set no locale see no change.
 */
export interface SplitButtonLocale {
    code: string;
    rtl?: boolean;
    /** Accessible name of the dropdown half when the consumer sets no `dropdownAriaLabel`. */
    moreOptions: string;
}

export const SPLIT_BUTTON_LOCALES: Record<string, SplitButtonLocale | undefined> & { en: SplitButtonLocale } = {
    en: { code: 'en', moreOptions: 'More options' },
    he: { code: 'he', rtl: true, moreOptions: 'אפשרויות נוספות' },
    ar: { code: 'ar', rtl: true, moreOptions: 'خيارات إضافية' },
    de: { code: 'de', moreOptions: 'Weitere Optionen' },
    fr: { code: 'fr', moreOptions: 'Plus d\'options' },
    es: { code: 'es', moreOptions: 'Más opciones' },
    ja: { code: 'ja', moreOptions: 'その他のオプション' },
    zh: { code: 'zh', moreOptions: '更多选项' },
    ru: { code: 'ru', moreOptions: 'Другие параметры' },
    pt: { code: 'pt', moreOptions: 'Mais opções' },
};

/** An object is filled from English; an id is looked up; anything else follows the page's `lang`, then English. */
export function resolveSplitButtonLocale(input?: string | SplitButtonLocale | null): SplitButtonLocale {
    return pickLocale(SPLIT_BUTTON_LOCALES, input);
}
