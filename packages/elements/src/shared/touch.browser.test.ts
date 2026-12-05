import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onDoubleTap } from './touch.js';

type TouchCallback = (event: TouchEvent) => void;
type Point = { clientX: number; clientY: number };

/**
 * The code under test reads only `touches` / `changedTouches` (their length and `clientX` / `clientY`), so a plain event
 * carrying those arrays exercises it faithfully, as in the Angular spec; `new TouchEvent` would need `Touch` objects.
 */
function touchEvent(type: string, points: Point[] = [], changed: Point[] = []): TouchEvent {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', { value: points, configurable: true });
    // A `touchend` reports the finger that left in `changedTouches`; `touches` then holds only the fingers still down.
    Object.defineProperty(event, 'changedTouches', { value: changed, configurable: true });
    return event as TouchEvent;
}

/** One finger down at a point, then up at (optionally) another. */
function tap(element: HTMLElement, from: Point, to: Point = from): void {
    element.dispatchEvent(touchEvent('touchstart', [from], [from]));
    if (to !== from) element.dispatchEvent(touchEvent('touchmove', [to], [to]));
    element.dispatchEvent(touchEvent('touchend', [], [to]));
}

/** Two fingers down together and lifted one after the other, neither of them moving. */
function twoFingerTap(element: HTMLElement): void {
    element.dispatchEvent(touchEvent('touchstart', [{ clientX: 10, clientY: 10 }], [{ clientX: 10, clientY: 10 }]));
    element.dispatchEvent(
        touchEvent(
            'touchstart',
            [
                { clientX: 10, clientY: 10 },
                { clientX: 90, clientY: 90 },
            ],
            [{ clientX: 90, clientY: 90 }],
        ),
    );
    element.dispatchEvent(touchEvent('touchend', [{ clientX: 10, clientY: 10 }], [{ clientX: 90, clientY: 90 }]));
    element.dispatchEvent(touchEvent('touchend', [], [{ clientX: 10, clientY: 10 }]));
}

// Angular `lib/touch.spec.ts`, `describe('onDoubleTap')`: the same eight cases, then the multi-touch fix.
describe('onDoubleTap', () => {
    let element: HTMLElement;
    let callback: ReturnType<typeof vi.fn<TouchCallback>>;
    let dispose: () => void;

    beforeEach(() => {
        vi.useFakeTimers();
        element = document.createElement('div');
        document.body.appendChild(element);
        callback = vi.fn<TouchCallback>();
        dispose = onDoubleTap(element, callback, 300);
    });

    afterEach(() => {
        dispose();
        element.remove();
        vi.useRealTimers();
    });

    it('fires on a second tap inside the window, and suppresses the default', () => {
        element.dispatchEvent(touchEvent('touchend'));
        vi.advanceTimersByTime(100);

        const second = touchEvent('touchend');
        element.dispatchEvent(second);

        expect(callback).toHaveBeenCalledTimes(1);
        expect(callback).toHaveBeenCalledWith(second);
        expect(second.defaultPrevented).toBe(true);
    });

    it('does not fire when the taps are too far apart', () => {
        element.dispatchEvent(touchEvent('touchend'));
        vi.advanceTimersByTime(400);
        element.dispatchEvent(touchEvent('touchend'));

        expect(callback).not.toHaveBeenCalled();
    });

    it('needs a fresh pair after firing, so a third tap does not re-fire', () => {
        element.dispatchEvent(touchEvent('touchend'));
        vi.advanceTimersByTime(100);
        element.dispatchEvent(touchEvent('touchend'));
        expect(callback).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(100);
        element.dispatchEvent(touchEvent('touchend'));

        expect(callback).toHaveBeenCalledTimes(1);
    });

    it('detaches on cleanup', () => {
        dispose();

        element.dispatchEvent(touchEvent('touchend'));
        vi.advanceTimersByTime(100);
        element.dispatchEvent(touchEvent('touchend'));

        expect(callback).not.toHaveBeenCalled();
    });

    // From a phone: two attempts to drag a node, a moment apart, must not read as a double tap.
    it('does not fire for two taps in different places', () => {
        tap(element, { clientX: 20, clientY: 20 });
        vi.advanceTimersByTime(100);
        tap(element, { clientX: 300, clientY: 400 });

        expect(callback).not.toHaveBeenCalled();
    });

    it('still fires for two taps in the same place', () => {
        tap(element, { clientX: 50, clientY: 50 });
        vi.advanceTimersByTime(100);
        tap(element, { clientX: 53, clientY: 48 });

        expect(callback).toHaveBeenCalledTimes(1);
    });

    it('does not count a drag as a tap', () => {
        tap(element, { clientX: 20, clientY: 20 }, { clientX: 120, clientY: 20 });
        vi.advanceTimersByTime(100);
        tap(element, { clientX: 20, clientY: 20 }, { clientX: 120, clientY: 20 });

        expect(callback).not.toHaveBeenCalled();
    });

    it('does not count a two-finger tap, however still the fingers were', () => {
        twoFingerTap(element);
        vi.advanceTimersByTime(100);
        twoFingerTap(element);

        expect(callback).not.toHaveBeenCalled();
    });

    it('does not count a finger lifting out of a two-finger gesture', () => {
        element.dispatchEvent(touchEvent('touchstart', [{ clientX: 10, clientY: 10 }]));
        element.dispatchEvent(touchEvent('touchend', [{ clientX: 90, clientY: 90 }], [{ clientX: 10, clientY: 10 }]));
        vi.advanceTimersByTime(100);
        tap(element, { clientX: 10, clientY: 10 });

        expect(callback).not.toHaveBeenCalled();
    });

    // Deviation: Angular takes the last finger of a two-finger tap for a tap, so a single tap right after fires.
    it('does not pair a two-finger tap with the single tap that follows it', () => {
        twoFingerTap(element);
        vi.advanceTimersByTime(100);
        tap(element, { clientX: 12, clientY: 12 });

        expect(callback).not.toHaveBeenCalled();

        // The single tap starts a fresh pair.
        vi.advanceTimersByTime(100);
        tap(element, { clientX: 14, clientY: 10 });
        expect(callback).toHaveBeenCalledTimes(1);
    });

    // Deviation: Angular ignores `touchcancel`, so a tap before a cancelled gesture paired with the tap after it.
    it('does not pair taps across a cancelled gesture', () => {
        tap(element, { clientX: 30, clientY: 30 });
        vi.advanceTimersByTime(50);
        element.dispatchEvent(touchEvent('touchstart', [{ clientX: 30, clientY: 30 }]));
        element.dispatchEvent(touchEvent('touchcancel', [], [{ clientX: 30, clientY: 30 }]));
        vi.advanceTimersByTime(50);
        tap(element, { clientX: 31, clientY: 30 });

        expect(callback).not.toHaveBeenCalled();
    });

    it('a drag that came back to where it started is still a drag', () => {
        element.dispatchEvent(touchEvent('touchstart', [{ clientX: 50, clientY: 50 }]));
        element.dispatchEvent(touchEvent('touchmove', [{ clientX: 80, clientY: 50 }]));
        element.dispatchEvent(touchEvent('touchmove', [{ clientX: 50, clientY: 50 }]));
        element.dispatchEvent(touchEvent('touchend', [], [{ clientX: 50, clientY: 50 }]));
        vi.advanceTimersByTime(100);
        tap(element, { clientX: 50, clientY: 50 });

        expect(callback).not.toHaveBeenCalled();
    });
});
