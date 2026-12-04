import { pickLocale, type CompleteLocale } from '../shared/locale-lookup.js';

/** Locale dictionary for `<ge-bar-race-chart>`'s playback controls and accessible name.
 * Keys added after the first release are optional, so a dictionary written before them still type-checks;
 * the resolver fills them from English.
 */
export interface BarRaceChartLocale {
    code: string;
    rtl?: boolean;
    play: string;
    pause: string;
    reset: string;
    timeline: string;
    /**
     * The chart's accessible name for `count` bars in the current frame; the
     * consumer's `title`, when set, goes before it. A function so each
     * language can pluralize.
     */
    summary?: (count: number) => string;
    /** The current frame's name, shown and announced, when `frameLabels` gives none for it. */
    frame?: (position: number) => string;
}

/** A BarRaceChartLocale with every key: what the resolver returns and the built-in table holds. */
export type ResolvedBarRaceChartLocale = CompleteLocale<BarRaceChartLocale>;

// Only `en` needs every key: the resolver fills any other entry (one a consumer adds included) from it.
export const BAR_RACE_CHART_LOCALES: Record<string, BarRaceChartLocale | undefined> & { en: ResolvedBarRaceChartLocale } = {
    en: {
        code: 'en', play: 'Play', pause: 'Pause', reset: 'Reset', timeline: 'Timeline frame',
        summary: (n) => `Bar race chart with ${n} data point${n === 1 ? '' : 's'}.`,
        frame: (n) => `Frame ${n}`,
    },
    he: {
        code: 'he', rtl: true, play: 'הפעל', pause: 'השהה', reset: 'איפוס', timeline: 'מסגרת ציר זמן',
        summary: (n) => `תרשים מרוץ עמודות, מספר נקודות נתונים: ${n}.`,
        frame: (n) => `מסגרת ${n}`,
    },
    ar: {
        code: 'ar', rtl: true, play: 'تشغيل', pause: 'إيقاف مؤقت', reset: 'إعادة تعيين', timeline: 'إطار الجدول الزمني',
        summary: (n) => `مخطط سباق الأعمدة، عدد نقاط البيانات: ${n}.`,
        frame: (n) => `الإطار ${n}`,
    },
    de: {
        code: 'de', play: 'Abspielen', pause: 'Pause', reset: 'Zurücksetzen', timeline: 'Zeitachsen-Frame',
        summary: (n) => `Balkenrennen-Diagramm mit ${n} Datenpunkt${n === 1 ? '' : 'en'}.`,
        frame: (n) => `Frame ${n}`,
    },
    fr: {
        code: 'fr', play: 'Lecture', pause: 'Pause', reset: 'Réinitialiser', timeline: 'Image de la chronologie',
        summary: (n) => `Course de barres avec ${n} point${n > 1 ? 's' : ''} de données.`,
        frame: (n) => `Image ${n}`,
    },
    es: {
        code: 'es', play: 'Reproducir', pause: 'Pausar', reset: 'Restablecer', timeline: 'Fotograma de la línea de tiempo',
        summary: (n) => `Carrera de barras con ${n} punto${n === 1 ? '' : 's'} de datos.`,
        frame: (n) => `Fotograma ${n}`,
    },
    ja: {
        code: 'ja', play: '再生', pause: '一時停止', reset: 'リセット', timeline: 'タイムラインフレーム',
        summary: (n) => `バーレースチャート、データポイント ${n} 件。`,
        frame: (n) => `フレーム ${n}`,
    },
    zh: {
        code: 'zh', play: '播放', pause: '暂停', reset: '重置', timeline: '时间轴帧',
        summary: (n) => `条形竞赛图，共 ${n} 个数据点。`,
        frame: (n) => `第 ${n} 帧`,
    },
    ru: {
        code: 'ru', play: 'Воспроизвести', pause: 'Пауза', reset: 'Сбросить', timeline: 'Кадр временной шкалы',
        summary: (n) => `Гонка столбцов, точек данных: ${n}.`,
        frame: (n) => `Кадр ${n}`,
    },
    pt: {
        code: 'pt', play: 'Reproduzir', pause: 'Pausar', reset: 'Redefinir', timeline: 'Quadro da linha do tempo',
        summary: (n) => `Corrida de barras com ${n} ponto${n === 1 ? '' : 's'} de dados.`,
        frame: (n) => `Quadro ${n}`,
    },
};

/** An object is filled from English; an id is looked up; anything else follows the page's `lang`, then English. */
export function resolveBarRaceLocale(input?: string | BarRaceChartLocale | null): ResolvedBarRaceChartLocale {
    return pickLocale<ResolvedBarRaceChartLocale>(BAR_RACE_CHART_LOCALES as Record<string, ResolvedBarRaceChartLocale | undefined> & { en: ResolvedBarRaceChartLocale }, input as string | ResolvedBarRaceChartLocale | null | undefined);
}
