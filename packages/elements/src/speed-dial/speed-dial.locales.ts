import { pickLocale } from '../shared/locale-lookup.js';

/**
 * Locale dictionary for `<ge-speed-dial-trigger>`. The English default matches
 * the previously hardcoded label, so consumers who set no locale see no change.
 */
export interface SpeedDialLocale {
    code: string;
    rtl?: boolean;
    /** Accessible name of the trigger when the consumer sets no `ariaLabel`. */
    toggleSpeedDial: string;
}

export const SPEED_DIAL_LOCALES: Record<string, SpeedDialLocale | undefined> & { en: SpeedDialLocale } = {
    en: { code: 'en', toggleSpeedDial: 'Toggle speed dial' },
    he: { code: 'he', rtl: true, toggleSpeedDial: 'פתיחה או סגירה של תפריט הפעולות המהירות' },
    ar: { code: 'ar', rtl: true, toggleSpeedDial: 'إظهار قائمة الإجراءات السريعة أو إخفاؤها' },
    de: { code: 'de', toggleSpeedDial: 'Schnellaktionen ein-/ausblenden' },
    fr: { code: 'fr', toggleSpeedDial: 'Afficher ou masquer les actions rapides' },
    es: { code: 'es', toggleSpeedDial: 'Mostrar u ocultar acciones rápidas' },
    ja: { code: 'ja', toggleSpeedDial: 'スピードダイヤルを切り替え' },
    zh: { code: 'zh', toggleSpeedDial: '切换快捷操作' },
    ru: { code: 'ru', toggleSpeedDial: 'Показать или скрыть быстрые действия' },
    pt: { code: 'pt', toggleSpeedDial: 'Mostrar ou ocultar ações rápidas' },
};

/** An object is filled from English; an id is looked up; anything else follows the page's `lang`, then English. */
export function resolveSpeedDialLocale(input?: string | SpeedDialLocale | null): SpeedDialLocale {
    return pickLocale(SPEED_DIAL_LOCALES, input);
}
