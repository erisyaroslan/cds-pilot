import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Sparkles, X } from 'lucide-react';
import { FEATURE_TONES } from '../lib/tones';

/** Pop-up notifications in the bottom-right corner. */
const Toaster = ({ toasts, onDismiss }) => {
  const navigate = useNavigate();

  return (
    <div
      className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3"
      role="region"
      aria-label="Notifications"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const isError = toast.kind === 'error';
        return (
          <div
            key={toast.id}
            role="status"
            className="animate-toast-in pointer-events-auto flex gap-3 rounded-2xl border border-border bg-surface p-4 shadow-xl ring-1 ring-black/5"
          >
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                isError
                  ? 'bg-red-100 text-red-600 dark:bg-red-950/50 dark:text-red-400'
                  : `${FEATURE_TONES.chat} tone-tile`
              }`}
            >
              {isError ? <AlertCircle size={17} /> : <Sparkles size={17} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{toast.title}</p>
              {toast.body && (
                <p className="mt-0.5 line-clamp-2 break-words text-xs leading-5 text-muted-foreground">{toast.body}</p>
              )}
              {toast.link && (
                <button
                  type="button"
                  onClick={() => {
                    onDismiss(toast.id);
                    navigate(toast.link);
                  }}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-foreground underline-offset-4 hover:underline"
                >
                  {toast.action || 'Open'} <ArrowRight size={13} />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="-m-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
              aria-label="Dismiss notification"
            >
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export default Toaster;
