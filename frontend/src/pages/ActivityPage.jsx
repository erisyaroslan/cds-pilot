import { useEffect, useState } from 'react';
import { AlertCircle, History, LoaderCircle, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AppLayout from '../components/layout/AppLayout';
import PageHeader from '../components/layout/PageHeader';
import ActivityItem from '../components/activity/ActivityItem';
import { ACTIVITY_TYPES } from '../lib/activityTypes';
import apiClient from '../lib/api';

const PAGE = 40;

const FILTERS = [
  { id: 'all', label: 'All activity' },
  { id: 'uploads', label: 'Uploads' },
  { id: 'folders', label: 'Filing & folders' },
  { id: 'entities', label: 'Custom entities' },
  { id: 'workspace', label: 'Shared documents' },
  { id: 'bin', label: 'Deleted & restored' },
];

const dayLabel = (iso) => {
  const date = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today - new Date(date).setHours(0, 0, 0, 0)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};

const ActivityPage = () => {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [status, setStatus] = useState('loading'); // loading | ready | more | error
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('all');
  const [onlyMine, setOnlyMine] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .get('/activity', { params: { limit: PAGE } })
      .then((res) => {
        if (cancelled) return;
        setItems(res.data.items || []);
        setHasMore(Boolean(res.data.has_more));
        setStatus('ready');
        setError(null);
      })
      .catch(() => {
        if (cancelled) return;
        setStatus('error');
        setError('Unable to load department activity.');
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const refresh = () => {
    setStatus('loading');
    setReloadKey((k) => k + 1);
  };

  const loadMore = async () => {
    setStatus('more');
    try {
      const res = await apiClient.get('/activity', {
        params: { limit: PAGE, before: items[items.length - 1].at },
      });
      setItems((prev) => [...prev, ...(res.data.items || [])]);
      setHasMore(Boolean(res.data.has_more));
      setStatus('ready');
    } catch {
      setStatus('ready');
      setError('Unable to load more activity.');
    }
  };

  const visible = items.filter(
    (item) =>
      (filter === 'all' || ACTIVITY_TYPES[item.action]?.group === filter) && (!onlyMine || item.uid === user?.uid)
  );

  const days = [];
  visible.forEach((item) => {
    const label = dayLabel(item.at);
    const day = days.find((d) => d.label === label);
    if (day) day.items.push(item);
    else days.push({ label, items: [item] });
  });

  return (
    <AppLayout>
      <PageHeader
        title="Recent"
        back="/"
        description="Recent work done by people in your department: uploads, filing, folders and deletions."
        actions={
          <button
            type="button"
            onClick={refresh}
            disabled={status === 'loading'}
            className="btn btn-secondary px-3"
            title="Refresh"
            aria-label="Refresh"
          >
            <RefreshCw size={16} className={status === 'loading' ? 'animate-spin' : ''} />
          </button>
        }
      />

      {/* Filters */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter activity">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                filter === f.id
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border bg-surface text-muted-foreground hover:border-muted-foreground/40 hover:text-foreground'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={onlyMine}
            onChange={(e) => setOnlyMine(e.target.checked)}
            className="h-4 w-4 cursor-pointer rounded border-border accent-current"
          />
          Only my activity
        </label>
      </div>

      {error && status !== 'loading' && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {status === 'loading' ? (
        <section className="rounded-2xl border border-border bg-surface shadow-sm" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex animate-pulse items-center gap-3 border-b border-border px-6 py-4 last:border-0">
              <div className="h-9 w-9 rounded-full bg-surface-hover" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-2/3 rounded bg-surface-hover" />
                <div className="h-3 w-20 rounded bg-surface-hover" />
              </div>
            </div>
          ))}
        </section>
      ) : status === 'error' ? null : days.length === 0 ? (
        <section className="flex flex-col items-center rounded-2xl border border-border bg-surface px-6 py-16 text-center shadow-sm">
          <div className="tone-tile mb-4 flex h-12 w-12 items-center justify-center rounded-xl">
            <History size={22} />
          </div>
          <p className="text-sm font-semibold">{items.length ? 'Nothing matches these filters' : 'No activity yet'}</p>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            {items.length
              ? hasMore
                ? 'Try another filter, or load older activity below.'
                : 'Try another filter.'
              : 'Uploads, filing and other work by your department will appear here.'}
          </p>
        </section>
      ) : (
        <div className="space-y-6">
          {days.map((day) => (
            <section key={day.label} className="animate-fade-in">
              <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{day.label}</h2>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
                {day.items.map((item) => (
                  <ActivityItem key={item.id} item={item} user={user} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {hasMore && (status === 'ready' || status === 'more') && (
        <div className="mt-6 flex justify-center">
          <button type="button" onClick={loadMore} disabled={status === 'more'} className="btn btn-secondary">
            {status === 'more' && <LoaderCircle size={16} className="animate-spin" />}
            Load older activity
          </button>
        </div>
      )}
    </AppLayout>
  );
};

export default ActivityPage;
