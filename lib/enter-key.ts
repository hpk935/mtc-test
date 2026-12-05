/**
 * The Enter key in the order and purchase order forms. In the line items,
 * Enter moves through the fields the way Tab does and adds a line from the
 * last one. Nowhere does it submit: the order is created only by clicking
 * its button.
 */
import type {
    KeyboardEvent as ReactKeyboardEvent,
    MouseEvent as ReactMouseEvent,
} from 'react';

/** The parts of a keydown event that decide what Enter does. */
export interface KeyInfo {
    key: string;
    shiftKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    metaKey: boolean;
    isComposing: boolean;
    /** Auto-repeat from a held-down key. */
    repeat: boolean;
    defaultPrevented: boolean;
}

/** The parts of an element that decide whether it takes typed entry. */
export interface ElementInfo {
    tagName: string;
    type?: string;
}

/**
 * What an Enter keydown should do:
 * - 'next-field': move on to the next field, the way Tab does.
 * - 'block': nothing; just don't let it submit the form.
 * - 'none': leave it to the element.
 */
export type EnterAction = 'next-field' | 'block' | 'none';

export function enterKeyAction(key: KeyInfo, target: ElementInfo): EnterAction {
    if (key.key !== 'Enter') return 'none';
    // Already handled (e.g. the product box picking a product), or confirming
    // IME input rather than finishing the field.
    if (key.defaultPrevented || key.isComposing) return 'none';
    if (!isTextBox(target)) return 'none';
    // Ctrl/Cmd+Enter is a common "submit" shortcut; it must not create the
    // order, and isn't a plain "next field" either.
    if (key.shiftKey || key.ctrlKey || key.altKey || key.metaKey) {
        return 'block';
    }
    // A held-down Enter would race through the lines, adding empty ones.
    if (key.repeat) return 'block';
    return 'next-field';
}

/** The parts of an element that decide whether Enter stops at it. */
export interface FieldInfo extends ElementInfo {
    tabIndex: number;
    disabled?: boolean;
}

/**
 * Whether Enter, moving on through a group of fields, stops at this element:
 * a text box Tab would also stop at. Buttons and links are skipped, so Enter
 * never lands on (and then presses) Create, Cancel or Add Line Item.
 */
export function isField(el: FieldInfo): boolean {
    return isTextBox(el) && !el.disabled && el.tabIndex >= 0;
}

/**
 * Whether the keyboard, not a pointer, made this click: Enter/Space on the
 * button, or Enter in a field submitting the form through its button. A
 * click's `detail` is its click count, which is 0 for those.
 */
export function isKeyboardClick(click: { detail: number }): boolean {
    return click.detail === 0;
}

// <input> types that are buttons (or never focused), not places to type.
const BUTTON_INPUT_TYPES = new Set([
    'button',
    'submit',
    'reset',
    'image',
    'hidden',
]);

// An <input> you type into. Enter in one is what submits a form; Enter in a
// <textarea> starts a new line instead.
function isTextBox(el: ElementInfo): boolean {
    return el.tagName === 'INPUT' && !BUTTON_INPUT_TYPES.has(el.type ?? '');
}

// --- Event handlers ---

function keyInfo(e: ReactKeyboardEvent): KeyInfo {
    return {
        key: e.key,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
        isComposing: e.nativeEvent.isComposing,
        repeat: e.repeat,
        defaultPrevented: e.defaultPrevented,
    };
}

// The element the key was pressed in, if it's inside the element handling
// the event. React bubbles events out of portals, which aren't.
function keyTarget(e: ReactKeyboardEvent<HTMLElement>): HTMLElement | null {
    const target = e.target as HTMLElement;
    return e.currentTarget.contains(target) ? target : null;
}

/**
 * keydown handler for a form: Enter in a text box doesn't submit it.
 *
 * `ignoreKeyboardClick` on the submit button would also catch this (the
 * browser submits by clicking the button), but stopping Enter here doesn't
 * rely on browsers reporting that click as `detail === 0`.
 */
export function preventEnterSubmit(e: ReactKeyboardEvent<HTMLElement>) {
    const target = keyTarget(e);
    if (target && enterKeyAction(keyInfo(e), target) !== 'none') {
        e.preventDefault();
    }
}

/**
 * keydown handler for a group of fields (the line items): Enter in a text box
 * moves on to the group's next field, the way Tab does. From the last field,
 * `atEnd` runs instead (add a line).
 */
export function moveToNextFieldOnEnter(
    e: ReactKeyboardEvent<HTMLElement>,
    atEnd: () => void,
) {
    const target = keyTarget(e);
    if (!target) return;
    const action = enterKeyAction(keyInfo(e), target);
    if (action === 'none') return;
    e.preventDefault();
    if (action === 'block') return;

    const fields = Array.from(
        e.currentTarget.querySelectorAll<HTMLInputElement>('input'),
    ).filter(isField);
    const index = fields.indexOf(target as HTMLInputElement);
    if (index === -1) return;
    const next = fields[index + 1];
    if (next) next.focus();
    else atEnd();
}

/**
 * click handler for a submit button that only a pointer may press: Enter or
 * Space on the button does nothing.
 */
export function ignoreKeyboardClick(e: ReactMouseEvent) {
    if (isKeyboardClick(e)) e.preventDefault();
}
