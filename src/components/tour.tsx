import { useState } from "react";

const STEPS = [
  { title: "The board", body: "Published quotes live on the board. Search jumps to a symbol." },
  { title: "The chart", body: "Open Chart for candles, drawings, and the paper ticket." },
  { title: "Your account", body: "Profile holds security. Preferences holds language, type size, and this tour." },
  { title: "Help", body: "Help explains the desk and takes a support ticket. No email is sent." },
];

export function DeskTour({ onDone }: { onDone: (finished: boolean) => void }) {
  const [step, setStep] = useState(0);
  const current = STEPS[step]!;
  return (
    <div className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-md rounded-lg border border-gold/40 bg-surface p-4 shadow-xl">
      <p className="text-xs text-faint">Tour {step + 1} of {STEPS.length}</p>
      <h2 className="mt-1 text-lg">{current.title}</h2>
      <p className="mt-1 text-sm text-muted">{current.body}</p>
      <div className="mt-3 flex gap-2">
        {step > 0 && <button type="button" className="h-10 rounded-full border border-line px-3 text-sm" onClick={() => setStep((value) => value - 1)}>Back</button>}
        {step < STEPS.length - 1 && <button type="button" className="h-10 rounded-full bg-gold px-3 text-sm text-bg" onClick={() => setStep((value) => value + 1)}>Next</button>}
        {step === STEPS.length - 1 && <button type="button" className="h-10 rounded-full bg-gold px-3 text-sm text-bg" onClick={() => onDone(true)}>Done</button>}
        <button type="button" className="h-10 px-2 text-sm text-muted" onClick={() => onDone(false)}>Skip</button>
      </div>
    </div>
  );
}
