import { pickLocale } from '../shared/locale-lookup.js';

/**
 * Locale dictionary for `<ge-time-picker>`, picked by the app's UI language
 * (the page's `lang`), not the `locale` input, which only formats. The English
 * default matches the previously hardcoded label.
 */
export interface TimePickerLocale {
    code: string;
    rtl?: boolean;
    /** Accessible name of the field group when the consumer sets no `ariaLabel`. */
    time: string;
}

export const TIME_PICKER_LOCALES: Record<string, TimePickerLocale | undefined> & { en: TimePickerLocale } = {
    en: { code: 'en', time: 'Time' },
    he: { code: 'he', rtl: true, time: 'שעה' },
    ar: { code: 'ar', rtl: true, time: 'الوقت' },
    de: { code: 'de', time: 'Uhrzeit' },
    fr: { code: 'fr', time: 'Heure' },
    es: { code: 'es', time: 'Hora' },
    ja: { code: 'ja', time: '時刻' },
    zh: { code: 'zh', time: '时间' },
    ru: { code: 'ru', time: 'Время' },
    pt: { code: 'pt', time: 'Hora' },
};

/** An object is filled from English; an id is looked up; anything else follows the page's `lang`, then English. */
export function resolveTimePickerLocale(input?: string | TimePickerLocale | null): TimePickerLocale {
    return pickLocale(TIME_PICKER_LOCALES, input);
}
