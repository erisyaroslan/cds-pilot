import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

const BASE =
  'w-full rounded-xl border bg-surface py-3 pl-4 pr-12 text-sm text-foreground outline-none transition-all placeholder:text-muted-foreground focus:ring-2';

/** Password field with a button to show or hide what is typed. */
const PasswordInput = ({ invalid = false, className = '', ...props }) => {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        aria-invalid={invalid || undefined}
        className={`${BASE} ${
          invalid
            ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15 dark:border-red-500/60'
            : 'border-border focus:border-primary focus:ring-primary/10'
        } ${className}`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-1.5 my-auto flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        title={visible ? 'Hide' : 'Show'}
      >
        {visible ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  );
};

export default PasswordInput;
