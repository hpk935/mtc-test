'use client';

import { useRef, useState } from 'react';
import { CircleCheck, History, Loader2, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { DraftStatus, LeavePageDialogProps } from '@/hooks/use-form-draft';
import { todayIso } from '@/lib/dates';
import { formatDateTime, formatTime } from '@/lib/utils';

/** Asks before an in-app link leaves a form with unsaved changes. */
export function LeavePageDialog({
  open,
  draftSaved,
  onStay,
  onSaveAndExit,
  onLeaveWithoutSaving,
}: LeavePageDialogProps) {
  const stayRef = useRef<HTMLButtonElement>(null);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onStay()}>
      <DialogContent
        showCloseButton={false}
        // Wide enough for its three buttons in a row.
        className="sm:max-w-md"
        // Enter or Space right away keeps the user on the form.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          stayRef.current?.focus();
        }}>
        <DialogHeader>
          <DialogTitle>Save before leaving?</DialogTitle>
          {draftSaved ? (
            <DialogDescription>
              Save and exit keeps a draft in this browser to finish later.
            </DialogDescription>
          ) : (
            <DialogDescription className="text-destructive">
              This browser couldn&apos;t save a draft. If you leave, your
              changes are lost.
            </DialogDescription>
          )}
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="destructive"
            className="sm:mr-auto"
            onClick={onLeaveWithoutSaving}>
            Leave without saving
          </Button>
          <Button
            type="button"
            variant="outline"
            ref={stayRef}
            onClick={onStay}>
            Keep editing
          </Button>
          {draftSaved && (
            <Button type="button" onClick={onSaveAndExit}>
              Save and exit
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function savedAtLabel(savedAt: number): string {
  return todayIso(new Date(savedAt)) === todayIso()
    ? formatTime(savedAt)
    : formatDateTime(savedAt);
}

/** One line saying whether the form's changes are safe in a draft. */
export function DraftStatusLine({ status }: { status: DraftStatus }) {
  switch (status.state) {
    case 'no-changes':
      return (
        <span className="text-muted-foreground flex items-center gap-1.5 text-sm">
          <CircleCheck className="size-4 shrink-0" />
          No unsaved changes
        </span>
      );
    case 'saving':
      return (
        <span className="text-muted-foreground flex items-center gap-1.5 text-sm">
          <Loader2 className="size-4 shrink-0 animate-spin" />
          Saving draft…
        </span>
      );
    case 'saved':
      return (
        <span
          className="text-muted-foreground flex items-center gap-1.5 text-sm"
          title="Kept in this browser until you save the form">
          <CircleCheck className="size-4 shrink-0 text-emerald-600 dark:text-emerald-500" />
          Draft saved in this browser · {savedAtLabel(status.savedAt)}
        </span>
      );
    case 'failed':
      return (
        <span className="text-destructive flex items-center gap-1.5 text-sm font-medium">
          <TriangleAlert className="size-4 shrink-0" />
          Couldn&apos;t save a draft. Save before you leave.
        </span>
      );
  }
}

/**
 * A form's Cancel / Save row with its draft status, pinned to the bottom of
 * the screen while the form scrolls, so both are always in view.
 */
export function FormActionBar({
  status,
  children,
}: {
  status: DraftStatus;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-background/95 supports-backdrop-filter:bg-background/80 sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-4 py-3 supports-backdrop-filter:backdrop-blur">
      <div data-slot="draft-status" aria-live="polite">
        <DraftStatusLine status={status} />
      </div>
      <div className="ml-auto flex gap-3">{children}</div>
    </div>
  );
}

/** Says the form opened on a draft of unsaved changes, and offers to drop it. */
export function DraftRestoredNotice({
  savedAt,
  onDiscard,
}: {
  savedAt: number;
  onDiscard: () => void;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <div
      role="status"
      className="bg-muted/50 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm">
      <div className="flex items-center gap-2">
        <History className="text-muted-foreground size-4 shrink-0" />
        <span>
          Restored your unsaved changes from {formatDateTime(savedAt)}.
          They&apos;re not saved until you save the form.
        </span>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setConfirmOpen(true)}>
        Discard changes
      </Button>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Discard unsaved changes?</DialogTitle>
            <DialogDescription>
              The form goes back to how it was before these changes. This
              can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmOpen(false)}>
              Keep changes
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setConfirmOpen(false);
                onDiscard();
              }}>
              Discard changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
