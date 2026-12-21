import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronRight, History, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import apiClient from '../../lib/api';
import ActivityItem from './ActivityItem';

/**
 * Small icon button (like SharePoint's activity button). Clicking it opens a
 * pane on the right listing the department's recent work; "View all" goes to
 * the full page.
 */
const RecentButton = () => {
  const { user } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(null); // null while loading

  // Close when navigating to another page.
  const [path, setPath] = useState(location.pathname);
  if (path !== location.pathname) {
    setPath(location.pathname);
    setOpen(false);
  }

  // Close on Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    setItems(null);
    apiClient
      .get('/activity', { params: { limit: 15 } })
      .then((res) => setItems(res.data.items || []))
      .catch(() => setItems([]));
  };

  return (
    <>
      <button
        type="button"
        onClick={toggle}
        className={`btn btn-secondary ${open ? 'bg-surface-hover' : ''}`}
        aria-label="Recent activity"
        aria-expanded={open}
        title="Recent activity"
      >
        <History size={16} />
        <span className="hidden sm:inline">Recent</span>
      </button>

      {open && (
        <>
        <div className="fixed inset-0 z-40 bg-black/20" onClick={() => setOpen(false)} aria-hidden="true" />
        <aside
          role="dialog"
          aria-label="Recent activity"
          className="animate-slide-in fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-border bg-surface shadow-2xl"
        >
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div>
              <h2 className="text-base font-semibold">Recent</h2>
              <p className="text-xs text-muted-foreground">Recent work by your team</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="btn-icon" aria-label="Close">
              <X size={16} />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {items === null ? (
              <ul className="divide-y divide-border" aria-busy="true">
                {[0, 1, 2, 3].map((i) => (
                  <li key={i} className="flex animate-pulse items-center gap-3 px-5 py-3.5">
                    <div className="h-9 w-9 rounded-full bg-surface-hover" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-4/5 rounded bg-surface-hover" />
                      <div className="h-2.5 w-16 rounded bg-surface-hover" />
                    </div>
                  </li>
                ))}
              </ul>
            ) : items.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-muted-foreground">
                No activity yet. Uploads, filing and other work by your department will appear here.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {items.map((item) => (
                  <ActivityItem key={item.id} item={item} user={user} compact />
                ))}
              </ul>
            )}
          </div>

          <Link
            to="/activity"
            className="flex items-center justify-center gap-1 border-t border-border px-5 py-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            View all activity <ChevronRight size={15} />
          </Link>
        </aside>
        </>
      )}
    </>
  );
};

export default RecentButton;
