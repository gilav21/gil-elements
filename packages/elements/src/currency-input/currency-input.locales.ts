import { pickLocale } from '../shared/locale-lookup.js';

/**
 * Locale dictionary for `<ge-currency-input>`, picked by the app's UI language
 * (the page's `lang`), not the `locale` input, which only formats. The English
 * default matches the previously hardcoded label.
 */
export interface CurrencyInputLocale {
    code: string;
    rtl?: boolean;
    /** Accessible name of the field when the consumer sets no `ariaLabel`. */
    amount: string;
}

export const CURRENCY_INPUT_LOCALES: Record<string, CurrencyInputLocale | undefined> & { en: CurrencyInputLocale } = {
    en: { code: 'en', amount: 'Amount' },
    he: { code: 'he', rtl: true, amount: 'סכום' },
    ar: { code: 'ar', rtl: true, amount: 'المبلغ' },
    de: { code: 'de', amount: 'Betrag' },
    fr: { code: 'fr', amount: 'Montant' },
    es: { code: 'es', amount: 'Importe' },
    ja: { code: 'ja', amount: '金額' },
    zh: { code: 'zh', amount: '金额' },
    ru: { code: 'ru', amount: 'Сумма' },
    pt: { code: 'pt', amount: 'Valor' },
};

/** An object is filled from English; an id is looked up; anything else follows the page's `lang`, then English. */
export function resolveCurrencyInputLocale(input?: string | CurrencyInputLocale | null): CurrencyInputLocale {
    return pickLocale(CURRENCY_INPUT_LOCALES, input);
}
