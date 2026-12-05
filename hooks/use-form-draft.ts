'use client';

import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { toast } from 'sonner';
import type { ZodType } from 'zod';
import { useAppRouter } from '@/hooks/use-app-router';
import {
    createDraftStore,
    type DraftStorage,
    type DraftStore,
} from '@/lib/form-draft';
import { clickLeavesPage } from '@/lib/leave-guard';
import { clickedLink } from '@/lib/navigation-progress';
import { formatDateTime } from '@/lib/utils';

// The server render can't see the browser's storage.
const noStorage: DraftStorage = {
    getItem: () => null,
    setItem() {},
    removeItem() {},
};

function browserStorage(): DraftStorage {
    try {
        return window.localStorage;
    } catch {
        // No `window` (server render), or storage blocked by the browser.
        return noStorage;
    }
}

export interface FormDraft<V> {
    store: DraftStore<V>;
    /** The draft found when the form opened, if any. */
    restored: { values: V; savedAt: number } | null;
    /** Throw the draft away; the form goes back to `restored === null`. */
    discard: () => void;
}

/**
 * The draft of a form's unsaved values kept in this browser, and the one
 * restored when the form opened.
 *
 * Render the form itself keyed on whether a draft was restored, starting from
 * `restored.values` when there is one, so restoring and discarding remount it
 * with the right values.
 */
export function useFormDraft<V>({
    key,
    base,
    schema,
}: {
    /** Which form: e.g. `order:new`, `order:10023`. */
    key: string;
    /** The saved record the form starts from; '' for a new record. */
    base: string;
    schema: ZodType<V>;
}): FormDraft<V> {
    const store = useMemo(
        () =>
            createDraftStore({ storage: browserStorage(), key, base, schema }),
        [key, base, schema],
    );
    const [restored, setRestored] = useState<FormDraft<V>['restored']>(null);
    const [outdatedAt, setOutdatedAt] = useState<number | null>(null);

    // After hydration (the server rendered the saved values), but before the
    // browser paints them, so the form opens straight onto the draft.
    useLayoutEffect(() => {
        const draft = store.load();
        /* eslint-disable react-hooks/set-state-in-effect -- browser storage is only readable after hydration */
        if (draft.status === 'restored') {
            setRestored({ values: draft.values, savedAt: draft.savedAt });
        } else if (draft.status === 'outdated') {
            setOutdatedAt(draft.savedAt);
        }
        /* eslint-enable react-hooks/set-state-in-effect */
    }, [store]);

    // Not from the layout effect: on page load that runs before the app's
    // <Toaster> starts listening, and the toast would be lost.
    useEffect(() => {
        if (outdatedAt === null) return;
        toast.warning(
            `Unsaved changes from ${formatDateTime(outdatedAt)} weren't restored: this was changed and saved since.`,
        );
    }, [outdatedAt]);

    const discard = useCallback(() => {
        store.clear();
        setRestored(null);
    }, [store]);

    return { store, restored, discard };
}

export interface LeavePageDialogProps {
    open: boolean;
    /** Whether the draft is safely stored, so leaving can keep it. */
    draftSaved: boolean;
    onStay: () => void;
    /** Leave, keeping the draft to finish later. */
    onSaveAndExit: () => void;
    /** Leave, discarding the draft. */
    onLeaveWithoutSaving: () => void;
}

/** Where a form's unsaved changes stand, for its status line. */
export type DraftStatus =
    | { state: 'no-changes' }
    /** Changes made that aren't in the draft yet. */
    | { state: 'saving' }
    | { state: 'saved'; savedAt: number }
    /** The browser refused to store the draft (storage full or blocked). */
    | { state: 'failed' };

/** How long typing has to pause before the draft is written. */
const AUTOSAVE_DELAY_MS = 600;

/**
 * Keeps a form's unsaved changes safe while it's being filled in:
 * - autosaves them to the draft once typing pauses (and drops the draft once
 *   they're undone), reporting in `draftStatus` whether the latest changes
 *   are in it yet;
 * - warns before the page is left with them: the browser's own prompt when
 *   the tab is closed or reloaded, and the returned dialog for in-app links.
 *
 * Call `markSaved` once the form is saved, before navigating away, and
 * `discardDraft` (not the draft's own `discard`) to throw the changes away.
 */
export function useUnsavedChanges<V>({
    draft,
    values,
    unsaved,
}: {
    draft: FormDraft<V>;
    /** What to keep as the draft: the form's current values. Keep it
     * referentially stable between edits. */
    values: V;
    /** Whether `values` hold changes that saving would store. */
    unsaved: boolean;
}): {
    markSaved: () => void;
    discardDraft: () => void;
    leaveDialog: LeavePageDialogProps;
    draftStatus: DraftStatus;
} {
    const { store, restored, discard } = draft;
    const router = useAppRouter();
    // The form was saved, or the user chose to leave it: stop autosaving and
    // warning while the page goes.
    const leaving = useRef(false);
    const warn = useRef(unsaved);
    const [leavingTo, setLeavingTo] = useState<string | null>(null);

    const json = useMemo(() => JSON.stringify(values), [values]);
    // The last draft written: which values, when, and whether the browser
    // stored it. A form opened on a draft starts with it already stored.
    const [written, setWritten] = useState<{
        json: string;
        at: number;
        ok: boolean;
    } | null>(() =>
        restored === null ? null : { json, at: restored.savedAt, ok: true },
    );

    // Changes wait for a pause in typing before they're written.
    const pending = useRef<{ values: V; json: string } | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    // The values stored, or waiting to be.
    const latest = useRef(json);

    const flush = useCallback(() => {
        clearTimeout(timer.current);
        const draft = pending.current;
        if (draft === null) return;
        pending.current = null;
        const at = Date.now();
        setWritten({ json: draft.json, at, ok: store.save(draft.values, at) });
    }, [store]);

    const dropPending = useCallback(() => {
        clearTimeout(timer.current);
        pending.current = null;
    }, []);

    useEffect(() => {
        warn.current = unsaved;
        if (leaving.current || json === latest.current) return;
        latest.current = json;
        if (unsaved) {
            pending.current = { values, json };
            clearTimeout(timer.current);
            timer.current = setTimeout(flush, AUTOSAVE_DELAY_MS);
            return;
        }
        dropPending();
        store.clear();
        // eslint-disable-next-line react-hooks/set-state-in-effect -- reports the draft just dropped from browser storage
        setWritten(null);
    }, [store, values, json, unsaved, flush, dropPending]);

    // Leaving the form (a link, Back) unmounts it: keep the last changes.
    // Not once they're saved or thrown away.
    useEffect(
        () => () => {
            if (leaving.current) dropPending();
            else flush();
        },
        [flush, dropPending],
    );

    useEffect(() => {
        const shouldWarn = () => warn.current && !leaving.current;

        function onBeforeUnload(event: BeforeUnloadEvent) {
            flush();
            if (!shouldWarn()) return;
            event.preventDefault();
            // Older browsers show the prompt only when this is set.
            event.returnValue = '';
        }

        // Mobile browsers can close a tab in the background without warning.
        function onVisibilityChange() {
            if (document.visibilityState === 'hidden') flush();
        }

        // Window, capture phase: before the app's own click listeners on the
        // document (next/link, the loading indicator) see the click.
        function onClick(event: MouseEvent) {
            if (!shouldWarn()) return;
            const link = clickedLink(event);
            if (!link || !clickLeavesPage(event, link, window.location.href)) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            // So the dialog knows whether the draft holds the latest changes.
            flush();
            setLeavingTo(link.href);
        }

        window.addEventListener('beforeunload', onBeforeUnload);
        document.addEventListener('visibilitychange', onVisibilityChange);
        window.addEventListener('click', onClick, true);
        return () => {
            window.removeEventListener('beforeunload', onBeforeUnload);
            document.removeEventListener(
                'visibilitychange',
                onVisibilityChange,
            );
            window.removeEventListener('click', onClick, true);
        };
    }, [flush]);

    const markSaved = useCallback(() => {
        leaving.current = true;
        dropPending();
        store.clear();
    }, [store, dropPending]);

    // The form starts over (remounts) without the changes.
    const discardDraft = useCallback(() => {
        leaving.current = true;
        dropPending();
        discard();
    }, [discard, dropPending]);

    // A kept draft is restored when the form is next opened.
    function leave({ keepDraft }: { keepDraft: boolean }) {
        if (leavingTo === null) return;
        if (keepDraft) {
            flush();
        } else {
            dropPending();
            store.clear();
        }
        leaving.current = true;
        setLeavingTo(null);
        const url = new URL(leavingTo);
        router.push(`${url.pathname}${url.search}${url.hash}`);
    }

    const draftStatus: DraftStatus = !unsaved
        ? { state: 'no-changes' }
        : written === null || written.json !== json
          ? { state: 'saving' }
          : written.ok
            ? { state: 'saved', savedAt: written.at }
            : { state: 'failed' };

    return {
        markSaved,
        discardDraft,
        draftStatus,
        leaveDialog: {
            open: leavingTo !== null,
            draftSaved: draftStatus.state !== 'failed',
            onStay: () => setLeavingTo(null),
            onSaveAndExit: () => leave({ keepDraft: true }),
            onLeaveWithoutSaving: () => leave({ keepDraft: false }),
        },
    };
}
