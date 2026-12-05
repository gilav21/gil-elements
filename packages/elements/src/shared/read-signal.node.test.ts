import { describe, expect, it, vi } from 'vitest';
import { computed, signal, type ReadSignal } from './read-signal.js';

describe('signal', () => {
    it('reads what was set, and update() derives from the current value', () => {
        const count = signal(1);
        expect(count.get()).toBe(1);
        count.set(2);
        count.update((n) => n * 10);
        expect(count.get()).toBe(20);
    });

    it('tells each listener the new value after the change, never the current one on subscribe', () => {
        const name = signal('a');
        const seen: string[] = [];
        name.subscribe((value) => seen.push(`${value}:${name.get()}`));
        expect(seen).toEqual([]);
        name.set('b');
        expect(seen).toEqual(['b:b']);
    });

    it('ignores a write equal to the value (Object.is, so NaN equals NaN and -0 differs from 0)', () => {
        const value = signal<number>(Number.NaN);
        const listener = vi.fn();
        value.subscribe(listener);
        value.set(Number.NaN);
        expect(listener).not.toHaveBeenCalled();
        const zero = signal(0);
        zero.subscribe(listener);
        zero.set(-0);
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('takes a custom equality', () => {
        const point = signal({ x: 1 }, (a, b) => a.x === b.x);
        const listener = vi.fn();
        point.subscribe(listener);
        point.set({ x: 1 });
        expect(listener).not.toHaveBeenCalled();
        point.set({ x: 2 });
        expect(listener).toHaveBeenCalledWith({ x: 2 });
    });

    it('stops a listener on unsubscribe; a second unsubscribe is harmless and leaves the others', () => {
        const value = signal(0);
        const a = vi.fn();
        const b = vi.fn();
        const stopA = value.subscribe(a);
        value.subscribe(b);
        stopA();
        stopA();
        value.set(1);
        expect(a).not.toHaveBeenCalled();
        expect(b).toHaveBeenCalledWith(1);
    });

    it('counts one function subscribed twice as two subscriptions, released one at a time', () => {
        const value = signal(0);
        const listener = vi.fn();
        const first = value.subscribe(listener);
        value.subscribe(listener);
        value.set(1);
        expect(listener).toHaveBeenCalledTimes(2);
        first();
        value.set(2);
        expect(listener).toHaveBeenCalledTimes(3);
    });

    it('runs every listener when one throws, then rethrows the first error to the writer', () => {
        const value = signal(0);
        const after = vi.fn();
        value.subscribe(() => {
            throw new Error('first');
        });
        value.subscribe(() => {
            throw new Error('second');
        });
        value.subscribe(after);
        expect(() => value.set(1)).toThrow('first');
        expect(after).toHaveBeenCalledWith(1);
        expect(value.get()).toBe(1);
    });

    it('lets a listener unsubscribe itself or subscribe another while it runs, without skipping or re-running anyone', () => {
        const value = signal(0);
        const calls: string[] = [];
        const late = vi.fn();
        const stop = value.subscribe(() => {
            calls.push('self');
            stop();
            value.subscribe(late);
        });
        value.subscribe(() => calls.push('next'));
        value.set(1);
        expect(calls).toEqual(['self', 'next']);
        expect(late).not.toHaveBeenCalled();
        value.set(2);
        expect(calls).toEqual(['self', 'next', 'next']);
        expect(late).toHaveBeenCalledWith(2);
    });

    it('never leaves a listener holding an older value when a listener writes again', () => {
        const value = signal(0);
        const seen: number[] = [];
        value.subscribe((v) => {
            if (v === 1) value.set(2);
        });
        value.subscribe((v) => seen.push(v));
        value.set(1);
        expect(seen).toEqual([2]);
        expect(value.get()).toBe(2);
    });

    it('does not run a listener that an earlier listener released during the same change', () => {
        const value = signal(0);
        const later = vi.fn();
        let stopLater = (): void => {};
        value.subscribe(() => stopLater());
        stopLater = value.subscribe(later);
        value.set(1);
        expect(later).not.toHaveBeenCalled();
    });

    it('hands out a read-only view that reads and watches the same value', () => {
        const value = signal('a');
        const view = value.asReadonly();
        expect(view).toBe(value.asReadonly());
        expect('set' in view).toBe(false);
        const listener = vi.fn();
        view.subscribe(listener);
        value.set('b');
        expect(view.get()).toBe('b');
        expect(listener).toHaveBeenCalledWith('b');
    });
});

describe('computed', () => {
    it('derives from its sources', () => {
        const a = signal(2);
        const b = signal(3);
        const product = computed(() => a.get() * b.get(), [a, b]);
        expect(product.get()).toBe(6);
        a.set(4);
        expect(product.get()).toBe(12);
    });

    it('is lazy and memoised: nothing runs before a read, and a read with no source change does not run it again', () => {
        const source = signal(1);
        const derive = vi.fn(() => source.get() + 1);
        const derived = computed(derive, [source]);
        expect(derive).not.toHaveBeenCalled();
        derived.get();
        derived.get();
        expect(derive).toHaveBeenCalledTimes(1);
        source.set(5);
        source.set(6);
        expect(derived.get()).toBe(7);
        expect(derive).toHaveBeenCalledTimes(2);
    });

    it('reads a source through its read-only view too', () => {
        const source = signal(1);
        const derived = computed(() => source.get() * 2, [source.asReadonly()]);
        expect(derived.get()).toBe(2);
        source.set(2);
        expect(derived.get()).toBe(4);
    });

    it('notifies its listeners when a source change changes its value, and not when the value is equal', () => {
        const source = signal(1);
        const parity = computed(() => source.get() % 2, [source]);
        const listener = vi.fn();
        parity.subscribe(listener);
        source.set(3);
        expect(listener).not.toHaveBeenCalled();
        source.set(4);
        expect(listener).toHaveBeenCalledWith(0);
    });

    it('listens to its sources only while it has listeners of its own', () => {
        const source = signal(1);
        const original = source.subscribe;
        const released = vi.fn();
        const subscribe = vi.fn((listener: (value: number) => void) => {
            const stop = original(listener);
            return () => {
                released();
                stop();
            };
        });
        source.subscribe = subscribe;
        const derived = computed(() => source.get(), [source]);
        derived.get();
        expect(subscribe).not.toHaveBeenCalled();
        const stopA = derived.subscribe(() => {});
        const stopB = derived.subscribe(() => {});
        expect(subscribe).toHaveBeenCalledTimes(1);
        stopA();
        expect(released).not.toHaveBeenCalled();
        stopB();
        expect(released).toHaveBeenCalledTimes(1);
        // Released, it still reads the source on demand.
        source.set(2);
        expect(derived.get()).toBe(2);
    });

    it('chains: a computed of a computed follows the root', () => {
        const root = signal(1);
        const double = computed(() => root.get() * 2, [root]);
        const label = computed(() => `#${double.get()}`, [double]);
        const listener = vi.fn();
        label.subscribe(listener);
        expect(label.get()).toBe('#2');
        root.set(5);
        expect(listener).toHaveBeenCalledWith('#10');
        expect(label.get()).toBe('#10');
    });

    it('notifies in a diamond even when a sibling read it first', () => {
        const a = signal(1);
        const b = computed(() => a.get() * 2, [a]);
        const c = computed(() => a.get() + b.get(), [a, b]);
        c.subscribe(() => {});
        const seen: number[] = [];
        b.subscribe((v) => seen.push(v));
        a.set(2);
        expect(seen).toEqual([4]);
    });

    it('never leaves its listener holding an older value when a listener writes the source again', () => {
        const a = signal(0);
        const doubled = computed(() => a.get() * 2, [a]);
        const seen: number[] = [];
        doubled.subscribe((v) => {
            if (v === 2) a.set(5);
        });
        doubled.subscribe((v) => seen.push(v));
        a.set(1);
        expect(seen).toEqual([10]);
    });

    it('notifies when another listener of the source read it first', () => {
        const a = signal(1);
        const b = computed(() => a.get() * 2, [a]);
        a.subscribe(() => b.get());
        const seen: number[] = [];
        b.subscribe((v) => seen.push(v));
        a.set(2);
        expect(seen).toEqual([4]);
    });

    it('recomputes on every read when a source is not a signal of this module, rather than go stale', () => {
        let value = 1;
        const foreign: ReadSignal<number> = { get: () => value, subscribe: () => () => {} };
        const derived = computed(() => foreign.get() + 1, [foreign]);
        expect(derived.get()).toBe(2);
        value = 5;
        expect(derived.get()).toBe(6);
    });

    it('does not keep a value whose derivation threw', () => {
        const source = signal(1);
        const derived = computed(() => {
            if (source.get() < 0) throw new Error('negative');
            return source.get();
        }, [source]);
        expect(derived.get()).toBe(1);
        source.set(-1);
        expect(() => derived.get()).toThrow('negative');
        source.set(3);
        expect(derived.get()).toBe(3);
    });
});
