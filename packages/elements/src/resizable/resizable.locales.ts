import { pickLocale } from '../shared/locale-lookup.js';

/**
 * Locale dictionary for `<ge-resizable-handle>`. The English default matches
 * the previously hardcoded label, so consumers who set no locale see no change.
 */
export interface ResizableLocale {
    code: string;
    rtl?: boolean;
    /** Accessible name of a handle when the consumer sets no `ariaLabel`. */
    resizeHandle: string;
}

export const RESIZABLE_LOCALES: Record<string, ResizableLocale | undefined> & { en: ResizableLocale } = {
    en: { code: 'en', resizeHandle: 'Resize Handle' },
    he: { code: 'he', rtl: true, resizeHandle: 'ידית שינוי גודל' },
    ar: { code: 'ar', rtl: true, resizeHandle: 'مقبض تغيير الحجم' },
    de: { code: 'de', resizeHandle: 'Größenänderungsgriff' },
    fr: { code: 'fr', resizeHandle: 'Poignée de redimensionnement' },
    es: { code: 'es', resizeHandle: 'Control de redimensionamiento' },
    ja: { code: 'ja', resizeHandle: 'サイズ変更ハンドル' },
    zh: { code: 'zh', resizeHandle: '调整大小手柄' },
    ru: { code: 'ru', resizeHandle: 'Маркер изменения размера' },
    pt: { code: 'pt', resizeHandle: 'Alça de redimensionamento' },
};

/** An object is filled from English; an id is looked up; anything else follows the page's `lang`, then English. */
export function resolveResizableLocale(input?: string | ResizableLocale | null): ResizableLocale {
    return pickLocale(RESIZABLE_LOCALES, input);
}
