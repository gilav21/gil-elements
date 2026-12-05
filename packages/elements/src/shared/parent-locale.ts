/**
 * A hand-placed part (`ge-pagination-next` inside `ge-pagination`, `ge-breadcrumb-ellipsis` inside `ge-breadcrumb`) has no
 * locale of its own by default: it takes its parent's, the way Angular's parts inherit the parent's locale. The parent asks
 * its parts to render again when its `locale` changes.
 *
 * Parent and parts find each other by a group name their classes carry, not by tag name, so a set registered under another
 * prefix (`defineElement(name, ctor, 'x')`) works the same.
 */

/** Static key a parent class sets to the group whose parts read its `locale`. */
export const LOCALE_HOST = Symbol('localeHost');
/** Static key a part class sets to the group whose parent `locale` it reads. */
export const LOCALE_PART = Symbol('localePart');

type Grouped = { [LOCALE_HOST]?: string; [LOCALE_PART]?: string };
const groupOf = (el: Element, key: typeof LOCALE_HOST | typeof LOCALE_PART): string | undefined => (el.constructor as Grouped)[key];

/** The `locale` of the nearest ancestor in the same tree whose class hosts `group`, or `undefined`. */
export function parentLocale<T>(part: Element, group: string): T | undefined {
    for (let el = part.parentElement; el; el = el.parentElement) if (groupOf(el, LOCALE_HOST) === group) return (el as Element & { locale?: T }).locale;
    return undefined;
}

/** Asks every part of `group` under `host` to render again, after the host's `locale` changed. */
export function refreshParts(host: Element, group: string): void {
    for (const el of host.querySelectorAll('*')) if (groupOf(el, LOCALE_PART) === group) (el as Element & { requestUpdate?: () => void }).requestUpdate?.();
}
