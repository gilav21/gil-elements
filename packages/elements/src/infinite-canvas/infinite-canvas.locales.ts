import type { LocaleMeta } from '../shared/calendar-locales.js';
import { pickLocale } from '../shared/locale-lookup.js';

/**
 * Locale dictionary for `<ge-infinite-canvas>`, copied from shadcn-angular's `INFINITE_CANVAS_LOCALES`. The English default
 * matches the strings Angular used to hardcode, so a page that sets no locale sees no change.
 */
export interface InfiniteCanvasLocale extends LocaleMeta {
    /** Accessible name of the canvas region when the page sets no `aria-label`. */
    canvas: string;
    /** `aria-roledescription` of the canvas region: what a screen reader calls the widget. */
    roleDescription: string;
}

export const INFINITE_CANVAS_LOCALES: Record<string, InfiniteCanvasLocale | undefined> & { en: InfiniteCanvasLocale } = {
    en: { code: 'en', canvas: 'Canvas', roleDescription: 'pannable and zoomable canvas' },
    he: { code: 'he', rtl: true, canvas: 'קנבס', roleDescription: 'קנבס עם הזזה וזום' },
    ar: { code: 'ar', rtl: true, canvas: 'لوحة الرسم', roleDescription: 'لوحة رسم قابلة للتحريك والتكبير' },
    de: { code: 'de', canvas: 'Arbeitsfläche', roleDescription: 'verschieb- und zoombare Arbeitsfläche' },
    fr: { code: 'fr', canvas: 'Canevas', roleDescription: 'canevas déplaçable et zoomable' },
    es: { code: 'es', canvas: 'Lienzo', roleDescription: 'lienzo desplazable y ampliable' },
    ja: { code: 'ja', canvas: 'キャンバス', roleDescription: 'パンとズームができるキャンバス' },
    zh: { code: 'zh', canvas: '画布', roleDescription: '可平移和缩放的画布' },
    ru: { code: 'ru', canvas: 'Холст', roleDescription: 'холст с прокруткой и масштабированием' },
    pt: { code: 'pt', canvas: 'Tela', roleDescription: 'tela com deslocamento e zoom' },
};

/**
 * The dictionary a `locale` setting means: a dictionary object (filled from English where it leaves keys out), an id, or else
 * the page's `lang`, then English. Angular falls back to `UI_LOCALE_ID`; the page `lang` is this library's stand-in for it.
 */
export function resolveInfiniteCanvasLocale(input: string | InfiniteCanvasLocale | null | undefined): InfiniteCanvasLocale {
    return pickLocale(INFINITE_CANVAS_LOCALES, input);
}
