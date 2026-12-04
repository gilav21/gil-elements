import { pickLocale } from '../shared/locale-lookup.js';

/**
 * Locale dictionary for `<ge-duration-input>`, picked by the app's UI language
 * (the page's `lang`), not the `locale` input, which only formats. The English
 * default matches the previously hardcoded label.
 */
export interface DurationInputLocale {
    code: string;
    rtl?: boolean;
    /** Accessible name of the field when the consumer sets no `ariaLabel`. */
    duration: string;
}

export const DURATION_INPUT_LOCALES: Record<string, DurationInputLocale | undefined> & { en: DurationInputLocale } = {
    en: { code: 'en', duration: 'Duration' },
    he: { code: 'he', rtl: true, duration: 'משך' },
    ar: { code: 'ar', rtl: true, duration: 'المدة' },
    de: { code: 'de', duration: 'Dauer' },
    fr: { code: 'fr', duration: 'Durée' },
    es: { code: 'es', duration: 'Duración' },
    ja: { code: 'ja', duration: '期間' },
    zh: { code: 'zh', duration: '时长' },
    ru: { code: 'ru', duration: 'Длительность' },
    pt: { code: 'pt', duration: 'Duração' },
};

/** An object is filled from English; an id is looked up; anything else follows the page's `lang`, then English. */
export function resolveDurationInputLocale(input?: string | DurationInputLocale | null): DurationInputLocale {
    return pickLocale(DURATION_INPUT_LOCALES, input);
}
