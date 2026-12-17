// A board's background is a palette colour or a gradient of two (backend/boards.py BACKGROUNDS).
import { COLORS } from './ui';

export const GRADIENTS = ['sunset', 'ocean', 'meadow', 'dusk'] as const;

// Keep saves in tap order even across panel closes. Only the latest tap reports a failure.
export function saveQueue() {
  let saving = Promise.resolve();
  return (write: () => Promise<void>) => {
    const done = saving.then(write);
    const settled = done.catch(() => undefined);
    saving = settled;
    return done.catch((e) => {
      if (saving === settled) throw e;
    });
  };
}

export function backgroundClass(bg: string | undefined): string {
  if (!bg) return '';
  return (GRADIENTS as readonly string[]).includes(bg) ? `bc-bg-${bg}` : `bc-c-${bg} bc-bg-fill`;
}

export function BackgroundPanel({
  value,
  onPick,
  onClose,
}: {
  value: string;
  onPick: (bg: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Background"
        onClick={(e) => e.stopPropagation()}
        className="w-full rounded-t-2xl bg-bc-canvas p-5 text-bc-ink shadow-xl sm:max-w-md sm:rounded-2xl"
      >
        <div className="flex items-center">
          <h2 className="text-xl font-bold">Background</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="ml-auto text-2xl leading-none text-bc-subtle"
          >
            &times;
          </button>
        </div>
        <div className="mt-4 grid grid-cols-5 gap-2" role="radiogroup" aria-label="Background">
          {[...COLORS, ...GRADIENTS].map((bg) => (
            <button
              key={bg || 'none'}
              type="button"
              role="radio"
              aria-checked={value === bg}
              aria-label={bg || 'None'}
              title={bg || 'None'}
              onClick={() => onPick(bg)}
              className={`${backgroundClass(bg) || 'bg-bc-wash'} h-12 rounded-lg border-2 ${value === bg ? 'border-bc-ink' : 'border-transparent'}`}
            >
              {!bg && 'None'}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
