import { pickLocale } from '../shared/locale-lookup.js';

/**
 * Locale dictionary for `<ge-chip-list>`. The English default matches the
 * previously hardcoded label, so consumers who set no locale see no change.
 */
export interface ChipListLocale {
    code: string;
    rtl?: boolean;
    /** `aria-label` of a chip's remove button. Interpolates `{item}` with the chip text. */
    removeItem: string;
}

export const CHIP_LIST_LOCALES: Record<string, ChipListLocale | undefined> & { en: ChipListLocale } = {
    en: { code: 'en', removeItem: 'Remove {item}' },
    he: { code: 'he', rtl: true, removeItem: 'הסר את {item}' },
    ar: { code: 'ar', rtl: true, removeItem: 'إزالة {item}' },
    de: { code: 'de', removeItem: '{item} entfernen' },
    fr: { code: 'fr', removeItem: 'Supprimer {item}' },
    es: { code: 'es', removeItem: 'Quitar {item}' },
    ja: { code: 'ja', removeItem: '{item} を削除' },
    zh: { code: 'zh', removeItem: '移除 {item}' },
    ru: { code: 'ru', removeItem: 'Удалить {item}' },
    pt: { code: 'pt', removeItem: 'Remover {item}' },
};

/** An object is filled from English; an id is looked up; anything else follows the page's `lang`, then English. */
export function resolveChipListLocale(input?: string | ChipListLocale | null): ChipListLocale {
    return pickLocale(CHIP_LIST_LOCALES, input);
}
