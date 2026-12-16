import { useState } from 'react';
import { AlertCircle, Download, ExternalLink, LoaderCircle } from 'lucide-react';
import { canPreview, openDocument } from '../../lib/openDocument';
import FileBadge from './FileBadge';

/** Card with the file's name, details and an Open/Download button. */
const DocumentHeader = ({ docId, filename, badge, meta }) => {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState(null);
  const previewable = canPreview(filename);

  const handleOpen = async () => {
    setOpening(true);
    setError(null);
    try {
      await openDocument(docId, filename);
    } catch (err) {
      setError(err.message);
    } finally {
      setOpening(false);
    }
  };

  return (
    <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <FileBadge filename={filename} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="min-w-0 break-all text-lg font-semibold tracking-tight">{filename}</h2>
              {badge}
            </div>
            {meta && (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
                {meta}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpen}
          disabled={opening}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-medium shadow-sm transition-colors hover:bg-surface-hover disabled:opacity-60"
        >
          {opening ? (
            <LoaderCircle size={16} className="animate-spin" />
          ) : previewable ? (
            <ExternalLink size={16} />
          ) : (
            <Download size={16} />
          )}
          {previewable ? 'Open file' : 'Download file'}
        </button>
      </div>

      {error && (
        <p className="mt-4 flex items-center gap-2 text-sm text-red-600 dark:text-red-400">
          <AlertCircle size={15} /> {error}
        </p>
      )}
    </section>
  );
};

export const StatusBadge = ({ children, tone = 'success' }) => (
  <span
    className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
      tone === 'success'
        ? 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400'
        : 'bg-surface-hover text-muted-foreground'
    }`}
  >
    <span
      className={`h-1.5 w-1.5 rounded-full ${tone === 'success' ? 'bg-green-500' : 'bg-muted-foreground'}`}
    />
    {children}
  </span>
);

export default DocumentHeader;
