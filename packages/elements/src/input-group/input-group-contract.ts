/** What a `ge-input-group` and the fields inside it agree on, kept apart so a field can join a group without bundling it. */
export const INPUT_GROUP_REGISTER = 'ge-input-group-register';

export type InputGroupVariant = 'outline' | 'underline' | 'ghost';

/** A control that takes its disabled state (and, for `ge-input`, its frame) from the group. */
export interface InputGroupControl extends HTMLElement {
    requestUpdate(): void;
}

/** A field that can look for its group again, for when it connected before the group was defined. */
export interface InputGroupJoiner extends HTMLElement {
    joinInputGroup?(): void;
}

export interface InputGroupHost extends HTMLElement {
    readonly disabled: boolean;
    readonly variant: InputGroupVariant;
    register(control: InputGroupControl): void;
    unregister(control: InputGroupControl): void;
}
