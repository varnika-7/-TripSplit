import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';

export function ConfirmDialog({ title, description, busy, onDismiss, children, fallbackFocus }: {
  title: string;
  description: ReactNode;
  busy: boolean;
  onDismiss: () => void;
  children: ReactNode;
  fallbackFocus?: RefObject<HTMLElement>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    const fallback = fallbackFocus?.current;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected && !trigger.matches(':disabled')) trigger.focus();
      else if (fallback?.isConnected) fallback.focus();
    };
  }, [fallbackFocus]);

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} aria-describedby={descriptionId}
      className="m-auto max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-md border border-hairline bg-paper p-5 text-olive shadow-paper backdrop:bg-olive/55"
      onCancel={(event) => { event.preventDefault(); if (!busy) onDismiss(); }}>
      <h2 id={titleId} className="font-display text-xl">{title}</h2>
      <p id={descriptionId} className="mt-2 text-sm">{description}</p>
      {children}
    </dialog>
  );
}
