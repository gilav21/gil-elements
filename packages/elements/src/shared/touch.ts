/**
 * Whether this pointer is an additional finger in a multi-touch gesture. Two fingers mean pan and zoom, so a stroke or drag the
 * first finger started is given up when a second arrives. `isPrimary` is `false` by default on a dispatched event, so only a
 * touch pointer is ever judged.
 */
export function isSecondaryTouch(event: PointerEvent): boolean {
    return event.pointerType === 'touch' && !event.isPrimary;
}

/**
 * What a long press inside a data table never starts a cell range on (Angular's mousedown list, plus the explicit opt-out). Shared by the
 * table's range part and the context-menu addon, which must predict which holds the range takes.
 */
export const TOUCH_CONTROLS = 'input, textarea, select, button, a, [data-table-keeps-focus], ge-checkbox, ge-input, ge-button';

/** How far (px) a finger may drift from where it went down and still count as holding still (a long press, a tap); further away it is a drag. */
export const TOUCH_SLOP_PX = 10;

/** Whether a drift of (`dx`, `dy`) px is within the touch slop. */
export function withinTouchSlop(dx: number, dy: number, slop = TOUCH_SLOP_PX): boolean {
    return Math.hypot(dx, dy) <= slop;
}

/** True when the primary pointer is coarse (a finger), where hover previews would only leave stale state behind. */
export function isTouchDevice(): boolean {
    return globalThis.window?.matchMedia?.('(pointer: coarse)').matches ?? false;
}

/**
 * Calls `callback` once the user has held one finger down for `duration` ms without moving more than 10px.
 * More than one finger means pan and zoom, so a second finger cancels a pending press and none starts while it is down.
 * `path` is where the finger landed, outermost last, read while the `touchstart` was still being dispatched: once it
 * is over, the event's own `target` and `composedPath()` no longer see inside shadow trees.
 *
 * @returns A function that removes every listener.
 */
export function onLongPress(element: HTMLElement, callback: (event: TouchEvent, path: readonly EventTarget[]) => void, duration = 500): () => void {
    let timer: ReturnType<typeof setTimeout> | null = null;
    // A copy, not the live `Touch`: only the point the finger started at matters.
    let start: { clientX: number; clientY: number } | null = null;

    const cancel = () => {
        if (timer) clearTimeout(timer);
        timer = null;
        start = null;
    };
    const onStart = (event: TouchEvent) => {
        // Clear first: `touchstart` fires again for every finger that joins, and a fresh timer over a pending one would leak it.
        cancel();
        if (event.touches.length !== 1) return;
        const touch = event.touches[0];
        if (!touch) return;
        start = { clientX: touch.clientX, clientY: touch.clientY };
        const path = event.composedPath();
        timer = setTimeout(() => {
            timer = null;
            callback(event, path);
        }, duration);
    };
    const onMove = (event: TouchEvent) => {
        if (!start || !timer) return;
        if (event.touches.length !== 1) {
            cancel();
            return;
        }
        const touch = event.touches[0];
        if (touch && !withinTouchSlop(touch.clientX - start.clientX, touch.clientY - start.clientY)) cancel();
    };

    element.addEventListener('touchstart', onStart, { passive: true });
    element.addEventListener('touchmove', onMove, { passive: true });
    element.addEventListener('touchend', cancel, { passive: true });
    element.addEventListener('touchcancel', cancel, { passive: true });
    return () => {
        cancel();
        element.removeEventListener('touchstart', onStart);
        element.removeEventListener('touchmove', onMove);
        element.removeEventListener('touchend', cancel);
        element.removeEventListener('touchcancel', cancel);
    };
}

/** How far (px) a finger may travel and still be tapping, for {@link onDoubleTap} (Angular's `TAP_SLOP_PX`). */
const TAP_SLOP_PX = 12;

/** How far apart (px) two taps may land and still be one double tap: aimed at a thing, not a pixel, but not anywhere on screen. */
const DOUBLE_TAP_RADIUS_PX = 40;

/**
 * Calls `callback` when two taps land within `maxDelay` ms and 40px of each other, neither of them a drag (a finger that
 * travelled more than 12px) and neither of them part of a multi-touch gesture. The second tap's `touchend` is
 * `preventDefault`ed, so the browser does not zoom or click on it. A third tap needs a fresh pair.
 *
 * Time alone is not enough: on a phone two attempts to drag a node a moment apart would read as a double tap. And every finger
 * counts: a two-finger tap (pan and zoom) is not a tap, even when its last finger lifts alone and still. Angular checks the
 * finger count only on the lift, so after a two-finger tap a single tap near where the last finger lifted fired the callback.
 *
 * @returns A function that removes every listener.
 */
export function onDoubleTap(element: HTMLElement, callback: (event: TouchEvent) => void, maxDelay = 300): () => void {
    let startX = 0;
    let startY = 0;
    // Whether this gesture stopped being one still finger: it travelled, or a second finger joined.
    let spoiled = false;
    let lastTap = 0;
    let lastX = 0;
    let lastY = 0;

    const onStart = (event: TouchEvent): void => {
        if (event.touches.length > 1) {
            spoiled = true;
            return;
        }
        const touch = event.touches[0];
        if (!touch) return;
        startX = touch.clientX;
        startY = touch.clientY;
        spoiled = false;
    };
    const onMove = (event: TouchEvent): void => {
        const touch = event.touches[0];
        if (touch && Math.hypot(touch.clientX - startX, touch.clientY - startY) > TAP_SLOP_PX) spoiled = true;
    };
    const onEnd = (event: TouchEvent): void => {
        // `touches` on a `touchend` counts the fingers still down: above zero, a finger lifted out of a multi-touch gesture.
        // Not a tap, so not half of a double tap, and it ends any pending first half too.
        if (spoiled || event.touches.length > 0) {
            lastTap = 0;
            return;
        }
        const touch = event.changedTouches?.[0];
        const x = touch?.clientX ?? startX;
        const y = touch?.clientY ?? startY;
        const now = Date.now();
        if (now - lastTap < maxDelay && Math.hypot(x - lastX, y - lastY) <= DOUBLE_TAP_RADIUS_PX) {
            event.preventDefault();
            lastTap = 0;
            callback(event);
            return;
        }
        lastTap = now;
        lastX = x;
        lastY = y;
    };

    // A gesture the browser or the system took over is no tap, and the pending first half of a pair does not survive it
    // (Angular does not listen, so a tap before a cancelled gesture paired with one after it).
    const onCancel = (): void => {
        spoiled = true;
        lastTap = 0;
    };

    element.addEventListener('touchstart', onStart, { passive: true });
    element.addEventListener('touchmove', onMove, { passive: true });
    element.addEventListener('touchend', onEnd);
    element.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
        element.removeEventListener('touchstart', onStart);
        element.removeEventListener('touchmove', onMove);
        element.removeEventListener('touchend', onEnd);
        element.removeEventListener('touchcancel', onCancel);
    };
}

/** One context gesture, however it was made. */
export interface ContextGesture {
    readonly target: Element;
    readonly clientX: number;
    readonly clientY: number;
    /** The `contextmenu` event, or the long-press's `touchstart`. */
    readonly source: MouseEvent | TouchEvent;
    /** Where it landed, innermost first, through every shadow root. Read at the time of the gesture, so it survives a long-press timer. */
    readonly path: readonly EventTarget[];
    /**
     * Whether a finger made it: a long-press, or the `contextmenu` a browser
     * raises for one. A right-click and the keyboard key are not.
     */
    readonly viaTouch: boolean;
}

/**
 * Whether a `contextmenu` event is a finger's. A browser that types it says so.
 * One that does not (a plain `MouseEvent`: Firefox, older Chromium) cannot, and
 * is taken for a finger's only when a finger was on this element a moment ago -
 * a right-click with no touch before it is a mouse's.
 */
function isTouchContextMenu(event: MouseEvent, touchedRecently: boolean): boolean {
    // jsdom before 22 (jest 29's) has no PointerEvent at all.
    const typed = typeof PointerEvent !== 'undefined' && event instanceof PointerEvent;
    return typed ? event.pointerType === 'touch' : touchedRecently;
}

/**
 * Where a mouse event or a touch event happened, in viewport coordinates. For
 * reading the `event` a context-menu directive hands back, which is the
 * `contextmenu` of a right-click or the `touchstart` of a long-press.
 */
export function pointOf(event: MouseEvent | TouchEvent): { readonly x: number; readonly y: number } {
    const source = 'touches' in event ? (event.touches[0] ?? event.changedTouches[0]) : event;
    return { x: source?.clientX ?? 0, y: source?.clientY ?? 0 };
}

/**
 * Calls `handler` once per context gesture on `element`: a right-click, the
 * keyboard context-menu key, or a one-finger long-press. Return `true` when you
 * acted on it — the gesture is then claimed: the native menu is suppressed,
 * ancestor `onContextGesture` handlers for the same gesture are skipped, and the
 * `contextmenu` a platform raises after a long-press (Android) is swallowed.
 * @returns cleanup
 */
export function onContextGesture(
    element: HTMLElement,
    handler: (gesture: ContextGesture) => boolean,
    duration = 500,
): () => void {
    const touch = trackContextTouch();

    const onPress = (event: TouchEvent, path: readonly EventTarget[]): void => {
        if (touch.dragged || claimedGestures.has(event)) return;
        const finger = event.touches[0] ?? event.changedTouches[0];
        if (!finger) return;
        // What a listener on `element` would have seen as `event.target`: the first node in its own tree scope.
        const scope = element.getRootNode();
        const target = path.find((node): node is Element => node instanceof Element && node.getRootNode() === scope) ?? element;
        // The browser's own hold timer can beat ours: its contextmenu already answered this press.
        if (isRecentSameGesture(lastClaimedContext, target)) return;
        if (!handler({ target, clientX: finger.clientX, clientY: finger.clientY, source: event, path, viaTouch: true })) return;
        claimedGestures.add(event);
        lastClaimedPress = { at: Date.now(), target };
        lastHold = { at: performance.now(), target };
        swallowReleaseClick(target);
    };

    const onContextMenu = (event: MouseEvent): void => {
        if (claimedGestures.has(event)) return;
        const viaTouch = isTouchContextMenu(event, touch.touchedRecently);
        // A mouse right-click is never the echo of a finger, whatever the finger did a moment ago.
        if (viaTouch && (touch.panGuess || isRecentSameGesture(lastClaimedPress, event.target as Node | null))) {
            claim(event);
            return;
        }
        const target = event.target as Element;
        if (!handler({ target, clientX: event.clientX, clientY: event.clientY, source: event, path: event.composedPath(), viaTouch })) return;
        claim(event);
        if (viaTouch) lastClaimedContext = { at: Date.now(), target };
    };

    const stopLongPress = onLongPress(element, onPress, duration);
    element.addEventListener('touchstart', touch.onStart, { passive: true });
    element.addEventListener('touchmove', touch.onMove, { passive: true });
    element.addEventListener('dragstart', touch.onDragStart);
    element.addEventListener('contextmenu', onContextMenu);

    return () => {
        stopLongPress();
        element.removeEventListener('touchstart', touch.onStart);
        element.removeEventListener('touchmove', touch.onMove);
        element.removeEventListener('dragstart', touch.onDragStart);
        element.removeEventListener('contextmenu', onContextMenu);
    };
}

/**
 * What `onContextGesture` needs to know about the finger beyond the hold itself:
 * whether this touch has become a pan (so a browser `contextmenu` that follows is
 * its own long-press guess, not a menu request) and whether the browser took the
 * target for a drag.
 */
function trackContextTouch(): {
    readonly onStart: (event: TouchEvent) => void;
    readonly onMove: (event: TouchEvent) => void;
    readonly onDragStart: () => void;
    readonly panGuess: boolean;
    readonly touchedRecently: boolean;
    readonly dragged: boolean;
} {
    let origin: { readonly x: number; readonly y: number } | null = null;
    let travelled = false;
    let lastTouchAt = 0;
    let dragged = false;

    return {
        onStart: (event: TouchEvent): void => {
            lastTouchAt = Date.now();
            const finger = event.touches[0];
            if (event.touches.length !== 1 || !finger) {
                // A second finger is pan and zoom: the gesture is spent until every finger is up.
                travelled = true;
                origin = null;
                return;
            }
            origin = { x: finger.clientX, y: finger.clientY };
            travelled = false;
            dragged = false;
        },
        onMove: (event: TouchEvent): void => {
            lastTouchAt = Date.now();
            const finger = event.touches[0];
            const multiTouch = event.touches.length !== 1 || !finger;
            const strayed = !!finger && !!origin && !withinTouchSlop(finger.clientX - origin.x, finger.clientY - origin.y);
            if (multiTouch || strayed) travelled = true;
        },
        // A draggable target may be picked up by the browser instead; that hold is a drag, not a press.
        onDragStart: (): void => {
            dragged = true;
        },
        get panGuess() {
            return travelled && Date.now() - lastTouchAt < SAME_GESTURE_MS;
        },
        get touchedRecently() {
            return lastTouchAt > 0 && Date.now() - lastTouchAt < SAME_GESTURE_MS;
        },
        get dragged() {
            return dragged;
        },
    };
}

/**
 * How long after a claimed long-press a `contextmenu` is taken to be the same
 * gesture, and how long after a pan a browser `contextmenu` is taken to be its
 * own long-press guess.
 *
 * Android raises `contextmenu` for a held finger as well; iOS does not. Without
 * a window the menu opens twice on one platform and not at all on the other.
 */
const SAME_GESTURE_MS = 700;

/** Gestures an inner target already answered; ancestors skip them. */
const claimedGestures = new WeakSet<Event>();

interface ClaimedAt {
    readonly at: number;
    readonly target: Node;
}

/** The last long-press a handler claimed, so the platform's echo of it can be recognised. */
let lastClaimedPress: ClaimedAt | null = null;

/** The last native contextmenu a handler claimed, so a long-press timer that fires after it is not a second gesture. */
let lastClaimedContext: ClaimedAt | null = null;

/** The last long press a handler claimed, on the `performance.now()` clock (see `lastClaimedHold`). */
let lastHold: { readonly at: number; readonly target: Element } | null = null;

/**
 * The last long press an `onContextGesture` handler claimed: when its hold fired (`performance.now()`) and the element it was on. A pointer
 * tracker reads it at the lift: a touch press during which a hold was claimed is that gesture's, never a tap (whether or not its menu took
 * the focus yet).
 */
export function lastClaimedHold(): { readonly at: number; readonly target: Element } | null {
    return lastHold;
}

/** Whether something landing on `hit` just now is the gesture `claimed` already answered. */
function isRecentSameGesture(claimed: ClaimedAt | null, hit: Node | null): boolean {
    if (!claimed || Date.now() - claimed.at >= SAME_GESTURE_MS) return false;
    return isRelated(claimed.target, hit);
}

/** Whether `hit` is `held`, inside it, or around it: the hit test of one finger lands on any of them. */
function isRelated(held: Node, hit: Node | null): boolean {
    return !hit || held.contains(hit) || hit.contains(held);
}

/** How long after the finger lifts the click of a claimed long-press can still arrive. */
const RELEASE_CLICK_WINDOW_MS = 400;

/** Undoes the release-click guard of the previous claimed long-press, if it is still waiting. */
let cancelReleaseClickGuard: (() => void) | null = null;

/**
 * Keeps the click that follows the release of a claimed long-press from reaching
 * anything: it would close the menu the hold just opened (every outside-click
 * dismissal sees it) or activate the element that was held. iOS raises it, and so
 * does Chromium's touch emulation; Android Chrome does not, and then the listener
 * simply expires.
 *
 * Armed by the release, not by the hold, so a hold that never reports its end
 * cannot leave a listener behind that eats an unrelated click; a newer hold
 * replaces an older guard, so at most one is ever waiting; and it takes only a
 * click that lands on the held element (or inside it, or around it), so a quick
 * tap on a menu item - where no release click follows, as on Android - is never
 * mistaken for it. It sits on `window` in the capture phase, ahead of the
 * document-level listeners the menus use, and takes exactly one click.
 */
function swallowReleaseClick(held: Node): void {
    const win = globalThis.window;
    if (!win) return;
    cancelReleaseClickGuard?.();

    let timer: ReturnType<typeof setTimeout> | undefined;
    const swallow = (event: Event): void => {
        if (!isRelated(held, event.target as Node | null)) return;
        event.stopImmediatePropagation();
        event.preventDefault();
        cancel();
    };
    const onRelease = (): void => {
        win.removeEventListener('touchend', onRelease, true);
        win.removeEventListener('touchcancel', onRelease, true);
        win.addEventListener('click', swallow, true);
        timer = setTimeout(cancel, RELEASE_CLICK_WINDOW_MS);
    };
    function cancel(): void {
        clearTimeout(timer);
        win.removeEventListener('touchend', onRelease, true);
        win.removeEventListener('touchcancel', onRelease, true);
        win.removeEventListener('click', swallow, true);
        if (cancelReleaseClickGuard === cancel) cancelReleaseClickGuard = null;
    }
    cancelReleaseClickGuard = cancel;
    win.addEventListener('touchend', onRelease, true);
    win.addEventListener('touchcancel', onRelease, true);
}

/** Takes the event from the browser and from every other `onContextGesture` handler. */
function claim(event: Event): void {
    claimedGestures.add(event);
    event.preventDefault();
    event.stopPropagation();
}

/**
 * Follows a drag that started elsewhere: calls `onMove` with the pointer position until the button or finger is
 * released, then once `onEnd`. Like shadcn-angular's helper it keeps following the first touch through a pinch.
 *
 * @returns A function that removes every listener.
 */
export function onPointerDrag(
    onMove: (clientX: number, clientY: number, event: MouseEvent | TouchEvent) => void,
    onEnd: (event: MouseEvent | TouchEvent) => void,
): () => void {
    const handleMouseMove = (e: MouseEvent) => onMove(e.clientX, e.clientY, e);
    const handleTouchMove = (e: TouchEvent) => {
        const touch = e.touches[0];
        if (touch) onMove(touch.clientX, touch.clientY, e);
    };
    const handleEnd = (e: MouseEvent | TouchEvent) => {
        cleanup();
        onEnd(e);
    };
    const cleanup = () => {
        globalThis.removeEventListener('mousemove', handleMouseMove);
        globalThis.removeEventListener('mouseup', handleEnd);
        globalThis.removeEventListener('touchmove', handleTouchMove);
        globalThis.removeEventListener('touchend', handleEnd);
        globalThis.removeEventListener('touchcancel', handleEnd);
    };
    globalThis.addEventListener('mousemove', handleMouseMove);
    globalThis.addEventListener('mouseup', handleEnd);
    globalThis.addEventListener('touchmove', handleTouchMove, { passive: false });
    globalThis.addEventListener('touchend', handleEnd);
    globalThis.addEventListener('touchcancel', handleEnd);
    return cleanup;
}
