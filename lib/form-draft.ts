/**
 * Drafts of a form's unsaved values, kept in the browser so closing the tab
 * (or the browser) doesn't lose them. Nothing here reaches the database: the
 * form still has to be saved.
 */
import { z, type ZodType } from 'zod';

/** The parts of Web Storage a draft uses. `window.localStorage` fits. */
export interface DraftStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

export type LoadedDraft<V> =
    | { status: 'none' }
    | { status: 'restored'; values: V; savedAt: number }
    /** Edits to a record that has been changed (saved) since. Not restored,
     * so they can't overwrite the newer changes. */
    | { status: 'outdated'; savedAt: number };

export interface DraftStore<V> {
    load(): LoadedDraft<V>;
    /** Whether the draft was stored: the browser can refuse (full, blocked). */
    save(values: V, savedAt: number): boolean;
    clear(): void;
}

export function createDraftStore<V>({
    storage,
    key,
    base,
    schema,
}: {
    storage: DraftStorage;
    /** Which form: e.g. `order:new`, `order:10023`. */
    key: string;
    /**
     * The saved record the form started from, e.g. a snapshot of the order
     * being edited. A draft made from a different version isn't restored.
     * New-record forms have nothing saved yet: pass ''.
     */
    base: string;
    /** The form's values. A stored draft that doesn't match isn't restored. */
    schema: ZodType<V>;
}): DraftStore<V> {
    const storageKey = `form-draft:${key}`;
    const storedDraft = z.object({
        base: z.string(),
        savedAt: z.number(),
        values: schema,
    });

    // Autosave is a safety net: a full or blocked storage must never get in
    // the way of filling in the form.
    function attempt<T>(fn: () => T, fallback: T): T {
        try {
            return fn();
        } catch {
            return fallback;
        }
    }

    function clear() {
        attempt(() => storage.removeItem(storageKey), undefined);
    }

    return {
        load() {
            const raw = attempt(() => storage.getItem(storageKey), null);
            if (raw === null) return { status: 'none' };

            // Corrupt, or saved by an older version of the form.
            const parsed = storedDraft.safeParse(
                attempt(() => JSON.parse(raw) as unknown, undefined),
            );
            if (!parsed.success) {
                clear();
                return { status: 'none' };
            }

            const draft = parsed.data;
            if (draft.base !== base) {
                clear();
                return { status: 'outdated', savedAt: draft.savedAt };
            }
            return {
                status: 'restored',
                values: draft.values,
                savedAt: draft.savedAt,
            };
        },
        save(values, savedAt) {
            const draft = { base, savedAt, values };
            return attempt(() => {
                storage.setItem(storageKey, JSON.stringify(draft));
                return true;
            }, false);
        },
        clear,
    };
}
