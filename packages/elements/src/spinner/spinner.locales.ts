import { pickLocale } from '../shared/locale-lookup.js';

/**
 * Locale dictionary for `<ge-spinner>`. The English default matches the
 * previously hardcoded label, so consumers who set no locale see no change.
 */
export interface SpinnerLocale {
    code: string;
    rtl?: boolean;
    /** Accessible name of the spinner when the consumer sets no `label`. */
    loading: string;
}

export const SPINNER_LOCALES: Record<string, SpinnerLocale | undefined> & { en: SpinnerLocale } = {
    en: { code: 'en', loading: 'Loading' },
    he: { code: 'he', rtl: true, loading: 'טוען' },
    ar: { code: 'ar', rtl: true, loading: 'جارٍ التحميل' },
    de: { code: 'de', loading: 'Wird geladen' },
    fr: { code: 'fr', loading: 'Chargement' },
    es: { code: 'es', loading: 'Cargando' },
    ja: { code: 'ja', loading: '読み込み中' },
    zh: { code: 'zh', loading: '加载中' },
    ru: { code: 'ru', loading: 'Загрузка' },
    pt: { code: 'pt', loading: 'Carregando' },
};

/** An object is filled from English; an id is looked up; anything else follows the page's `lang`, then English. */
export function resolveSpinnerLocale(input?: string | SpinnerLocale | null): SpinnerLocale {
    return pickLocale(SPINNER_LOCALES, input);
}
