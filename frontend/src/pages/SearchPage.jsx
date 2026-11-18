
import { useState } from 'react';
import Sidebar from '../components/layout/Sidebar';
import Header from '../components/layout/Header';
import {
  Search,
  FileText,
  AlertCircle,
  X,
  LoaderCircle,
  Sparkles,
  SearchX,
} from 'lucide-react';
import apiClient from '../lib/api';

const SearchPage = () => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [hasSearched, setHasSearched] = useState(false);

  const handleSearch = async (e) => {
    e.preventDefault();

    if (!query.trim() || loading) return;

    setLoading(true);
    setError(null);
    setHasSearched(false);

    try {
      const res = await apiClient.get('/search', {
        params: { q: query.trim(), k: 10 },
      });

      setResults(res.data.results || []);
      setHasSearched(true);
    } catch (err) {
      const message =
        err.response?.data?.detail || 'Search failed. Please try again.';

      setError(message);
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  const handleQueryChange = (e) => {
    setQuery(e.target.value);
    setResults([]);
    setError(null);
    setHasSearched(false);
  };

  const clearSearch = () => {
    setQuery('');
    setResults([]);
    setError(null);
    setHasSearched(false);
  };

  const formatScore = (score) => {
    const value = Number(score);

    return Number.isFinite(value)
      ? `${(value * 100).toFixed(1)}%`
      : '—';
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Sidebar />

      <div className="ml-64 min-w-0">
        <Header />

        <main className="px-8 py-8">
          <div className="max-w-4xl mx-auto">

            {/* Page Heading */}
            <div className="mb-8">
              <div className="flex items-center gap-2 text-muted-foreground text-sm mb-3">
                <Search size={15} />
                <span>Document Discovery</span>
              </div>

              <h1 className="text-2xl font-semibold tracking-tight mb-2">
                Semantic Search
              </h1>

              <p className="text-sm text-muted-foreground">
                Find relevant documents using natural language instead of
                relying on exact keywords.
              </p>
            </div>

            {/* Search Section */}
            <div className="bg-surface border border-border rounded-2xl p-6 shadow-sm mb-8">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-9 h-9 rounded-xl bg-surface-hover flex items-center justify-center">
                  <Sparkles size={18} className="text-foreground" />
                </div>

                <div>
                  <h2 className="text-sm font-semibold">
                    What are you looking for?
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Describe the information you want to find
                  </p>
                </div>
              </div>

              <form onSubmit={handleSearch}>
                <div className="relative">
                  <Search
                    size={19}
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />

                  <input
                    type="text"
                    value={query}
                    onChange={handleQueryChange}
                    placeholder="e.g. Find documents related to internship policies..."
                    className="w-full h-14 pl-12 pr-36 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-foreground/10 focus:border-foreground/30 transition-all"
                  />

                  {query && (
                    <button
                      type="button"
                      onClick={clearSearch}
                      className="absolute right-[116px] top-1/2 -translate-y-1/2 p-2 rounded-lg text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                      aria-label="Clear search"
                    >
                      <X size={16} />
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={loading || !query.trim()}
                    className="btn-gradient absolute right-2 top-1/2 -translate-y-1/2 h-10 px-5 rounded-lg text-sm font-medium flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {loading ? (
                      <>
                        <LoaderCircle size={16} className="animate-spin" />
                        Searching
                      </>
                    ) : (
                      <>
                        <Search size={16} />
                        Search
                      </>
                    )}
                  </button>
                </div>
              </form>

              <p className="text-xs text-muted-foreground mt-3">
                Search understands the meaning and context of your query,
                helping you discover relevant document content.
              </p>
            </div>

            {/* Error Message */}
            {error && (
              <div className="mb-6 p-4 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/20 flex items-start gap-3">
                <AlertCircle
                  size={19}
                  className="text-red-600 dark:text-red-400 shrink-0 mt-0.5"
                />
                <div>
                  <p className="text-sm font-medium text-red-700 dark:text-red-400">
                    Search unsuccessful
                  </p>
                  <p className="text-sm text-red-600 dark:text-red-400 mt-1">
                    {error}
                  </p>
                </div>
              </div>
            )}

            {/* Loading State */}
            {loading && (
              <div className="bg-surface border border-border rounded-xl p-12 text-center">
                <LoaderCircle
                  size={28}
                  className="animate-spin mx-auto mb-4 text-muted-foreground"
                />
                <h3 className="text-sm font-semibold mb-1">
                  Searching your documents
                </h3>
                <p className="text-sm text-muted-foreground">
                  Finding documents related to your query...
                </p>
              </div>
            )}

            {/* Search Results */}
            {!loading && hasSearched && results.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-base font-semibold">
                      Search Results
                    </h2>
                    <p className="text-sm text-muted-foreground mt-1">
                      {results.length} relevant document
                      {results.length !== 1 ? 's' : ''} found
                    </p>
                  </div>

                  <span className="text-xs text-muted-foreground border border-border rounded-full px-3 py-1.5">
                    Semantic Search
                  </span>
                </div>

                <div className="space-y-4">
                  {results.map((result, index) => (
                    <div
                      key={`${result.doc_id}-${index}`}
                      className="group bg-surface border border-border rounded-xl p-5 hover:border-foreground/20 hover:shadow-md transition-all"
                    >
                      <div className="flex items-start gap-4">
                        <div className="w-11 h-11 rounded-xl bg-surface-hover flex items-center justify-center shrink-0">
                          <FileText
                            size={20}
                            className="text-muted-foreground"
                          />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-4 mb-2">
                            <h3 className="text-sm font-semibold text-foreground break-words">
                              {result.filename || 'Untitled document'}
                            </h3>

                            <span className="text-xs font-medium text-muted-foreground bg-surface-hover px-2.5 py-1 rounded-md shrink-0">
                              {formatScore(result.score)}
                            </span>
                          </div>

                          <p className="text-xs text-muted-foreground mb-3">
                            Relevance score
                          </p>

                          <div className="bg-background border border-border rounded-lg p-4">
                            <p className="text-sm text-muted-foreground leading-relaxed line-clamp-4 whitespace-pre-wrap">
                              {result.snippet || 'No preview available.'}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* No Results */}
            {!loading &&
              hasSearched &&
              results.length === 0 &&
              !error && (
                <div className="bg-surface border border-border rounded-xl py-14 px-6 text-center">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-surface-hover flex items-center justify-center mb-4">
                    <SearchX
                      size={25}
                      className="text-muted-foreground"
                    />
                  </div>

                  <h3 className="text-base font-semibold mb-2">
                    No matching documents found
                  </h3>

                  <p className="text-sm text-muted-foreground max-w-md mx-auto">
                    We couldn't find documents related to your search.
                    Try describing the information differently or using
                    different keywords.
                  </p>
                </div>
              )}

            {/* Initial State */}
            {!loading && !hasSearched && !error && (
              <div className="bg-surface border border-border rounded-xl py-14 px-6 text-center">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-surface-hover flex items-center justify-center mb-4">
                  <Search
                    size={25}
                    className="text-muted-foreground"
                  />
                </div>

                <h3 className="text-base font-semibold mb-2">
                  Discover Your Documents
                </h3>

                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  Enter a question or describe the information you're
                  looking for. Your documents will be searched based on
                  their content and meaning.
                </p>
              </div>
            )}

          </div>
        </main>
      </div>
    </div>
  );
};

export default SearchPage;
