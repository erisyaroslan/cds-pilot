import { ArrowLeft } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * Arrow button that returns to the previous page. When there is no earlier
 * page in this tab (the link was opened directly), it goes to `fallback`.
 */
const BackButton = ({ fallback = '/', label = 'Go back' }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const hasHistory = location.key !== 'default';

  return (
    <button
      type="button"
      onClick={() => (hasHistory ? navigate(-1) : navigate(fallback))}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-muted-foreground shadow-sm transition-colors hover:bg-surface-hover hover:text-foreground"
      aria-label={label}
      title={label}
    >
      <ArrowLeft size={17} />
    </button>
  );
};

export default BackButton;
