/**
 * The multiplier script-driven animations apply to their durations and delays: the same `--motion` token the
 * stylesheets multiply CSS durations by (`0` none, `1` default, `1.5` expressive).
 *
 * `0` whenever the OS asks for reduced motion (`prefers-reduced-motion: reduce`); otherwise the computed `--motion`
 * on the root element, or `1` when the token is unset. Only the root's value is read: a `--motion` set on a subtree
 * scales that subtree's CSS but not its scripts. The OS setting wins over a set token, so a page whose own stylesheet
 * sets `--motion` without `tokens.css`'s reduced-motion rule still honours the OS.
 *
 * `1` where `window` does not exist (SSR), so callers animate as normal. Reading it forces a style lookup: read it
 * once per animation or gesture, not per frame.
 */
export function motionScale(): number {
    const win = globalThis.window;
    if (!win) return 1;
    if (win.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return 0;
    const root = win.document?.documentElement;
    if (!root || typeof win.getComputedStyle !== 'function') return 1;
    // An unset token reads as '' and parses to NaN.
    const token = Number.parseFloat(win.getComputedStyle(root).getPropertyValue('--motion'));
    return Number.isFinite(token) ? Math.max(0, token) : 1;
}

/**
 * True where motion should be suppressed: the OS asks for reduced motion, or `--motion` on the root is `0`. Frame
 * loops and timers read this because a CSS duration scaled by `--motion` cannot reach them; they stop at `0` and keep
 * their own speed otherwise. False where `window` does not exist (SSR).
 */
export function prefersReducedMotion(): boolean {
    return motionScale() === 0;
}

/** A CSS time of `ms` milliseconds scaled by the `--motion` token each element inherits, like every library duration. */
export function motionTime(ms: number): string {
    return `calc(${ms}ms * var(--motion, 1))`;
}
