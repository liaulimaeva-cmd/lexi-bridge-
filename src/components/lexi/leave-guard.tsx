import type { ReactNode } from "react";
import { useBlocker } from "@tanstack/react-router";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/** Asks before the student leaves a screen where leaving would interrupt work in progress. */
export function LeaveGuard({ when, title, text, leaveLabel = "Leave", stayLabel = "Stay" }: {
  when: boolean; title: string; text: string; leaveLabel?: string; stayLabel?: string;
}) {
  const blocker = useBlocker({ shouldBlockFn: () => when, enableBeforeUnload: () => when, withResolver: true });
  return (
    <AlertDialog open={blocker.status === "blocked"}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => blocker.reset?.()}>{stayLabel}</AlertDialogCancel>
          <AlertDialogAction onClick={() => blocker.proceed?.()}>{leaveLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** A clear yes/no before an action that discards the student's work. */
export function ConfirmDialog({ open, title, text, confirmLabel, cancelLabel = "Cancel", onConfirm, onCancel, children }: {
  open: boolean; title: string; text: string; confirmLabel: string; cancelLabel?: string;
  onConfirm: () => void; onCancel: () => void; children?: ReactNode;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancel}>{cancelLabel}</AlertDialogCancel>
          {children}
          <AlertDialogAction onClick={onConfirm}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
