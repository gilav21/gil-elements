/**
 * A value you can read now and watch for changes: the stand-in for Angular's `signal` / `computed` where the node editor needs
 * them (the runtime's per-node status, outputs, inputs, state and error; `NodeContext`; the run-history store; the subgraph
 * navigator). The package depends on `lit` only, and Lit has no signals, so this is the smallest thing that does the job.
 *
 * Kept to what those callers use:
 * - `signal(initial)` is writable (`set`, `update`) and hands out a read-only view (`asReadonly`).
 * - `computed(derive, sources)` is derived from other signals. Its sources are named, not discovered by tracking reads, so
 *   there is no global "current consumer" and nothing to leak between two runtimes. It is lazy: a read recomputes only when
 *   a source has changed since the last read, and it listens to its sources only while it has listeners of its own.
 * - A write equal to the current value (`Object.is` unless an `equal` is given) changes nothing and notifies no one, as in
 *   Angular.
 *
 * Listeners run synchronously, in subscription order, after the value has changed. One that throws does not stop the
 * others: the first error is rethrown to the writer once they have all run. Lit elements watch with `subscribe` (from
 * `connectedCallback`, released in `disconnectedCallback`) and call `requestUpdate()`; there is no automatic re-render.
 */

/** A signal you can read and watch but not write. */
export interface ReadSignal<T> {
    /** The current value. */
    get(): T;
    /**
     * Calls `listener` with the new value after each change (not with the current one). Returns a function that stops it;
     * calling that twice is harmless.
     */
    subscribe(listener: (value: T) => void): () => void;
}

/** A signal you can also write. */
export interface WritableSignal<T> extends ReadSignal<T> {
    /** Replaces the value; an equal value changes nothing. */
    set(value: T): void;
    /** Replaces the value with `next(current)`. */
    update(next: (value: T) => T): void;
    /** The same signal without its setters, to hand out. */
    asReadonly(): ReadSignal<T>;
}

/** Whether two values of a signal count as the same; the default is `Object.is`. */
export type SignalEquality<T> = (a: T, b: T) => boolean;

/** How many times each signal has changed, for `computed` to see whether a source moved without listening to it. */
const versions = new WeakMap<ReadSignal<unknown>, () => number>();

/**
 * Runs every listener, then rethrows the first error any of them threw. Stops early once `superseded()`: a listener wrote the
 * signal again, and that newer notification has already reached every listener, so the rest must not get the older value.
 */
function notify<T>(listeners: ReadonlySet<(value: T) => void>, value: T, superseded: () => boolean): void {
    let failure: { error: unknown } | null = null;
    // A copy: a listener may subscribe or unsubscribe while this runs. One released by an earlier listener is skipped: its
    // unsubscribe has returned, so it must not run again.
    for (const listener of [...listeners]) {
        if (superseded()) break;
        if (!listeners.has(listener)) continue;
        try {
            listener(value);
        } catch (error) {
            failure ??= { error };
        }
    }
    if (failure) throw failure.error;
}

function listen<T>(listeners: Set<(value: T) => void>, listener: (value: T) => void, onFirst?: () => void, onLast?: () => void): () => void {
    // Wrapped, so subscribing one function twice gives two subscriptions that are released one at a time.
    const entry = (value: T): void => listener(value);
    if (listeners.size === 0) onFirst?.();
    listeners.add(entry);
    return () => {
        if (!listeners.delete(entry)) return;
        if (listeners.size === 0) onLast?.();
    };
}

/** A writable signal holding `initial`. */
export function signal<T>(initial: T, equal: SignalEquality<T> = Object.is): WritableSignal<T> {
    let value = initial;
    let version = 0;
    const listeners = new Set<(value: T) => void>();

    const readonly: ReadSignal<T> = {
        get: () => value,
        subscribe: (listener) => listen(listeners, listener),
    };
    const writable: WritableSignal<T> = {
        ...readonly,
        set(next: T): void {
            if (equal(value, next)) return;
            value = next;
            const at = ++version;
            notify(listeners, value, () => version !== at);
        },
        update(next: (value: T) => T): void {
            writable.set(next(value));
        },
        asReadonly: () => readonly,
    };
    versions.set(readonly, () => version);
    versions.set(writable, () => version);
    return writable;
}

/**
 * A signal derived from `sources` by `derive`. `derive` must read only those sources (and constants): a value it reads from
 * anywhere else is not watched.
 */
export function computed<T>(derive: () => T, sources: readonly ReadSignal<unknown>[], equal: SignalEquality<T> = Object.is): ReadSignal<T> {
    const listeners = new Set<(value: T) => void>();
    let value: T;
    let derived = false;
    let version = 0;
    // The sources' versions when `value` was last derived; a source that is not a signal of this module counts as changed.
    let seen: (number | undefined)[] = [];
    let stopSources: (() => void)[] = [];

    const sourceVersions = (): (number | undefined)[] => sources.map((source) => versions.get(source)?.());
    const refresh = (): void => {
        const now = sourceVersions();
        if (derived && now.every((v, i) => v !== undefined && v === seen[i])) return;
        const next = derive();
        seen = now;
        if (derived && equal(value, next)) return;
        value = next;
        derived = true;
        version++;
    };
    // The version the listeners last heard about. Not "the version before this refresh": a read from elsewhere (a sibling
    // computed, another listener of the same source) may already have refreshed past the change, and they must still hear it.
    let notified = 0;
    const onSourceChange = (): void => {
        refresh();
        if (version === notified) return;
        const at = (notified = version);
        notify(listeners, value, () => version !== at);
    };

    const result: ReadSignal<T> = {
        get(): T {
            refresh();
            return value;
        },
        subscribe: (listener) =>
            listen(
                listeners,
                listener,
                () => {
                    refresh();
                    notified = version;
                    stopSources = sources.map((source) => source.subscribe(onSourceChange));
                },
                () => {
                    for (const stop of stopSources) stop();
                    stopSources = [];
                },
            ),
    };
    versions.set(result, () => {
        refresh();
        return version;
    });
    return result;
}
