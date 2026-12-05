import { pickLocale } from '../shared/locale-lookup.js';

/**
 * Locale dictionary for `<ge-breadcrumb>`.
 *
 * - `breadcrumb` is the `aria-label` on the outer `<nav>` element.
 * - `more` is the screen-reader text inside the ellipsis component
 *   (`<ge-breadcrumb-ellipsis>`), announced to indicate collapsed
 *   intermediate items.
 */
export interface BreadcrumbLocale {
    code: string;
    rtl?: boolean;
    breadcrumb: string;
    more: string;
}

export const BREADCRUMB_LOCALES: Record<string, BreadcrumbLocale | undefined> & { en: BreadcrumbLocale } = {
    en: { code: 'en', breadcrumb: 'breadcrumb', more: 'More' },
    he: { code: 'he', rtl: true, breadcrumb: 'נתיב ניווט', more: 'עוד' },
    ar: { code: 'ar', rtl: true, breadcrumb: 'مسار التنقل', more: 'المزيد' },
    de: { code: 'de', breadcrumb: 'Navigationspfad', more: 'Mehr' },
    fr: { code: 'fr', breadcrumb: 'fil d\'Ariane', more: 'Plus' },
    es: { code: 'es', breadcrumb: 'ruta de navegación', more: 'Más' },
    ja: { code: 'ja', breadcrumb: 'パンくずリスト', more: 'もっと見る' },
    zh: { code: 'zh', breadcrumb: '面包屑导航', more: '更多' },
    ru: { code: 'ru', breadcrumb: 'хлебные крошки', more: 'Ещё' },
    pt: { code: 'pt', breadcrumb: 'caminho de navegação', more: 'Mais' },
};

/** An object is filled from English; an id is looked up; anything else follows the page's `lang`, then English. */
export function resolveBreadcrumbLocale(input?: string | BreadcrumbLocale | null): BreadcrumbLocale {
    return pickLocale(BREADCRUMB_LOCALES, input);
}
