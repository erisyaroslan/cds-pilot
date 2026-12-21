import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Download, ExternalLink, FileSearch, Info, LoaderCircle, X } from 'lucide-react';
import FileBadge from '../documents/FileBadge';
import { fileExtension, fileTypeLabel } from '../../lib/fileType';
import { canPreview, loadDocumentPreview, openDocument } from '../../lib/openDocument';

const IMAGE_TYPES = ['png', 'jpg', 'jpeg'];

/** Side panel that shows a source document right next to the conversation. */
const SourceViewer = ({ source, onClose }) => {
  const { doc_id: docId, filename } = source;
  const previewable = canPreview(filename);

  // Result of the last load: { id, url } or { id, error }.
  const [loaded, setLoaded] = useState({ id: null });
  const [busy, setBusy] = useState(null); // 'open' | 'download'
  const [actionError, setActionError] = useState(null);
  const loading = previewable && loaded.id !== docId;

  useEffect(() => {
    if (!previewable) return undefined;
    let url = null;
    let cancelled = false;
    loadDocumentPreview(docId)
      .then((file) => {
        url = file.url;
        if (cancelled) URL.revokeObjectURL(url);
        else setLoaded({ id: docId, url });
      })
      .catch((err) => !cancelled && setLoaded({ id: docId, error: err.message }));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [docId, previewable]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const run = async (kind) => {
    setBusy(kind);
    setActionError(null);
    try {
      if (kind === 'download' && previewable && loaded.url) {
        const link = document.createElement('a');
        link.href = loaded.url;
        link.download = filename;
        link.click();
      } else {
        await openDocument(docId, filename);
      }
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(null);
    }
  };

  const ext = fileExtension(filename);

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[1px]" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Source document: ${filename}`}
        className="animate-slide-in fixed inset-y-0 right-0 z-50 flex w-full max-w-3xl flex-col border-l border-border bg-surface shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start gap-3 border-b border-border px-5 py-4">
          <FileBadge filename={filename} />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Source document</p>
            <h2 className="break-words text-sm font-semibold leading-5">{filename || 'Untitled document'}</h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {previewable && (
                <button type="button" onClick={() => run('open')} disabled={busy !== null} className="btn btn-secondary px-3 py-1.5 text-xs">
                  {busy === 'open' ? <LoaderCircle size={13} className="animate-spin" /> : <ExternalLink size={13} />}
                  Open in new tab
                </button>
              )}
              <button type="button" onClick={() => run(previewable ? 'download' : 'open')} disabled={busy !== null} className="btn btn-secondary px-3 py-1.5 text-xs">
                {busy && busy !== 'open' ? <LoaderCircle size={13} className="animate-spin" /> : <Download size={13} />}
                Download
              </button>
              <Link to={`/documents/${docId}`} className="btn btn-secondary px-3 py-1.5 text-xs">
                <Info size={13} /> Document details
              </Link>
            </div>
          </div>
          <button type="button" onClick={onClose} className="btn-icon shrink-0" aria-label="Close source document">
            <X size={18} />
          </button>
        </div>

        {actionError && (
          <p className="mx-5 mt-3 flex items-center gap-2 text-sm text-red-600 dark:text-red-400">
            <AlertCircle size={15} /> {actionError}
          </p>
        )}

        {/* The document itself */}
        <div className="relative min-h-0 flex-1 bg-background">
          {!previewable ? (
            <div className="flex h-full flex-col items-center justify-center px-8 text-center">
              <div className="tone-tile mb-4 flex h-12 w-12 items-center justify-center rounded-xl">
                <FileSearch size={22} />
              </div>
              <p className="text-sm font-semibold">{fileTypeLabel(filename)} files can’t be shown in the browser</p>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                Download it to open it in {ext === 'xlsx' ? 'Excel' : ext === 'docx' ? 'Word' : 'its app'}.
              </p>
              <button type="button" onClick={() => run('open')} disabled={busy !== null} className="btn btn-primary mt-5">
                {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Download size={16} />} Download file
              </button>
            </div>
          ) : loading ? (
            <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
              <LoaderCircle size={16} className="animate-spin" /> Loading document…
            </div>
          ) : loaded.error ? (
            <div className="flex h-full items-center justify-center gap-2 px-6 text-sm text-red-600 dark:text-red-400">
              <AlertCircle size={16} /> {loaded.error}
            </div>
          ) : IMAGE_TYPES.includes(ext) ? (
            <div className="flex h-full items-start justify-center overflow-auto p-4">
              <img src={loaded.url} alt={filename} className="max-w-full rounded-lg border border-border shadow-sm" />
            </div>
          ) : (
            <iframe src={loaded.url} title={filename} className="h-full w-full border-0 bg-white" />
          )}
        </div>
      </aside>
    </>
  );
};

export default SourceViewer;
