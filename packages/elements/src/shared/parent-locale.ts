/**
 * A hand-placed part (`ge-pagination-next` inside `ge-pagination`, `ge-breadcrumb-ellipsis` inside `ge-breadcrumb`) has no
 * locale of its own by default: it takes its parent's, the way Angular's parts inherit the parent's locale. The parent asks
 * its parts to render again when its `locale` changes.
 */

/** The `locale` of the nearest ancestor matching `selector` in the same tree, or `undefined`. */
export function parentLocale<T>(part: Element, selector: string): T | undefined {
    return (part.parentElement?.closest(selector) as (Element & { locale?: T }) | null | undefined)?.locale;
}

/** Asks every part matching `selector` under `host` to render again, after the host's `locale` changed. */
export function refreshParts(host: Element, selector: string): void {
    for (const part of host.querySelectorAll(selector)) (part as Element & { requestUpdate?: () => void }).requestUpdate?.();
}
