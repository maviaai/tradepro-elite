import { useEffect, useId, useRef, useState, type FormEvent } from "react";

export function NameDialog({
  open,
  title,
  label,
  initial = "",
  confirmLabel = "Save",
  onCancel,
  onSubmit,
}: {
  open: boolean;
  title: string;
  label: string;
  initial?: string;
  confirmLabel?: string;
  onCancel: () => void;
  onSubmit: (value: string) => void;
}) {
  const titleId = useId();
  const fieldId = useId();
  const [value, setValue] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  useEffect(() => {
    if (!open) return;
    setValue(initial);
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") cancelRef.current();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, initial]);

  if (!open) return null;

  function submit(event: FormEvent) {
    event.preventDefault();
    const next = value.trim();
    if (!next) return;
    onSubmit(next);
  }

  return (
    <div
      className="overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <form role="dialog" aria-modal="true" aria-labelledby={titleId} className="name-dialog" onSubmit={submit}>
        <h2 id={titleId} className="text-2xl">
          {title}
        </h2>
        <label htmlFor={fieldId} className="mt-4 block text-sm text-muted">
          {label}
          <input
            ref={inputRef}
            id={fieldId}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            className="field mt-1"
          />
        </label>
        <div className="mt-4 flex gap-2">
          <button type="button" className="btn flex-1 border border-line-strong" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary flex-1">
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
