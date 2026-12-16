import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Download,
  ExternalLink,
  LoaderCircle,
  MessageSquare,
  Search,
  SearchX,
  X,
} from 'lucide-react';
import AppLayout from '../components/layout/AppLayout';
import PageHeader from '../components/layout/PageHeader';
import FileBadge from '../components/documents/FileBadge';
import apiClient from '../lib/api';
import { canPreview, openDocument } from '../lib/openDocument';
import { FEATURE_TONES } from '../lib/tones';

const EXAMPLES = [
  'Invoices with payment due dates',
  'Purchase orders for laboratory supplies',
  'Shipping and delivery details',
  'Contracts that mention termination',
];

const percent = (score) => {
  const value = Number(score);
  return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value * 100))) : null;
};

const SearchPage = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') || '').trim();

  const [draft, setDraft] = useState(q);
  const [draftFor, setDraftFor] = useState(q);
  // Results of the last finished search: { q, results } or { q, error }.
  const [found, setFound] = useState({ q: '' });
  const [openingId, setOpeningId] = useState(null);
  const [openError, setOpenError] = useState(null);

  // Keep the input in step when the query changes from outside (top bar, back button).
  if (draftFor !== q) {
    setDraftFor(q);
    setDraft(q);
  }

  useEffect(() => {
    if (!q) return;
    let cancelled = false;
    apiClient
      .get('/search', { params: { q, k: 10 } })
      .then((res) => !cancelled && setFound({ q, results: res.data.results || [] }))
      .catch((err) => {
        if (!cancelled) setFound({ q, error: err.response?.data?.detail || 'Search failed. Please try again.' });
      });
    return () => {
      cancelled = true;
    };
  }, [q]);

  const loading = Boolean(q) && found.q !== q;
  const results = !loading && found.q === q ? found.results || [] : [];
  const error = !loading && found.q === q ? found.error : null;

  const runSearch = (text) => {
    const next = text.trim();
    if (next) setParams({ q: next });
  };

  const handleOpen = async (result) => {
    setOpeningId(result.doc_id);
    setOpenError(null);
    try {
      await openDocument(result.doc_id, result.filename);
    } catch (err) {
      setOpenError(err.message);
    } finally {
      setOpeningId(null);
    }
  };

  return (
    <AppLayout>
      <PageHeader
        title="Semantic search"
        description="Describe what you are looking for in plain language. Results match meaning, not just exact words."
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runSearch(draft);
        }}
        className="mb-8"
        role="search"
      >
        <div className="relative rounded-2xl border border-border bg-surface p-2 shadow-sm transition-shadow focus-within:shadow-md">
          <Search size={19} className="absolute left-6 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="e.g. invoices due in March from cloud providers"
            aria-label="Search query"
            className="h-12 w-full rounded-xl bg-transparent pl-12 pr-36 text-[15px] outline-none placeholder:text-muted-foreground/80"
          />
          {draft && (
            <button
              type="button"
              onClick={() => {
                setDraft('');
                setParams({});
              }}
              className="btn-icon absolute right-32 top-1/2 -translate-y-1/2"
              aria-label="Clear search"
            >
              <X size={16} />
            </button>
          )}
          <button
            type="submit"
            disabled={!draft.trim() || loading}
            className="btn btn-primary absolute right-3.5 top-1/2 -translate-y-1/2"
          >
            {loading ? <LoaderCircle size={16} className="animate-spin" /> : <Search size={16} />}
            Search
          </button>
        </div>
      </form>

      {(error || openError) && (
        <div className="animate-fade-in mb-6 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400">
          <AlertCircle size={18} className="shrink-0" />
          {error || openError}
        </div>
      )}

      {!q ? (
        <div className="rounded-2xl border border-border bg-surface px-6 py-12 text-center shadow-sm">
          <div className={`${FEATURE_TONES.search} tone-tile mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl`}>
            <Search size={22} />
          </div>
          <p className="text-sm font-semibold">Search inside every document in your department</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Try one of these to get started:</p>
          <div className="mx-auto mt-5 flex max-w-2xl flex-wrap justify-center gap-2">
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => runSearch(example)}
                className="rounded-full border border-border bg-background px-3.5 py-1.5 text-sm transition-colors hover:border-muted-foreground/50 hover:bg-surface-hover"
              >
                {example}
              </button>
            ))}
          </div>
        </div>
      ) : loading ? (
        <ul className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <li key={i} className="animate-pulse rounded-2xl border border-border bg-surface p-5">
              <div className="flex gap-4">
                <div className="h-10 w-9 rounded-lg bg-surface-hover" />
                <div className="flex-1 space-y-2.5">
                  <div className="h-3.5 w-1/3 rounded bg-surface-hover" />
                  <div className="h-3 w-full rounded bg-surface-hover/70" />
                  <div className="h-3 w-4/5 rounded bg-surface-hover/70" />
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : results.length === 0 && !error ? (
        <div className="rounded-2xl border border-border bg-surface px-6 py-12 text-center shadow-sm">
          <div className={`${FEATURE_TONES.search} tone-tile mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl`}>
            <SearchX size={22} />
          </div>
          <p className="text-sm font-semibold">No matches for “{q}”</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            Try describing the information differently, or ask the AI assistant.
          </p>
          <Link to="/chat" className="btn btn-secondary mt-5">
            <MessageSquare size={16} /> Ask the AI assistant
          </Link>
        </div>
      ) : (
        results.length > 0 && (
          <section className="animate-fade-in">
            <p className="mb-3 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">{results.length}</span> result
              {results.length !== 1 ? 's' : ''} for “{q}”
            </p>
            <ul className="space-y-3">
              {results.map((result, index) => {
                const score = percent(result.score);
                return (
                  <li
                    key={`${result.doc_id}-${index}`}
                    onClick={() => navigate(`/documents/${result.doc_id}`)}
                    className="group cursor-pointer rounded-2xl border border-border bg-surface p-5 shadow-sm transition-all hover:border-muted-foreground/40 hover:shadow-md"
                  >
                    <div className="flex items-start gap-4">
                      <FileBadge filename={result.filename} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-4">
                          <Link
                            to={`/documents/${result.doc_id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="min-w-0 break-words text-sm font-semibold group-hover:underline"
                          >
                            {result.filename || 'Untitled document'}
                          </Link>
                          <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            {score != null && (
                              <span className="mr-2 flex items-center gap-2 text-xs text-muted-foreground" title="Relevance">
                                <span className="hidden h-1 w-16 overflow-hidden rounded-full bg-surface-hover sm:block">
                                  <span className="block h-full rounded-full bg-primary" style={{ width: `${score}%` }} />
                                </span>
                                <span className="font-medium tabular-nums">{score}% match</span>
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpen(result)}
                              disabled={openingId === result.doc_id}
                              className="btn-icon"
                              title={canPreview(result.filename) ? 'Open file' : 'Download file'}
                              aria-label={`Open ${result.filename}`}
                            >
                              {openingId === result.doc_id ? (
                                <LoaderCircle size={16} className="animate-spin" />
                              ) : canPreview(result.filename) ? (
                                <ExternalLink size={16} />
                              ) : (
                                <Download size={16} />
                              )}
                            </button>
                          </div>
                        </div>
                        <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
                          {result.snippet || 'No preview available.'}
                        </p>
                        <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground">
                          View document details <ArrowRight size={13} />
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )
      )}
    </AppLayout>
  );
};

export default SearchPage;
