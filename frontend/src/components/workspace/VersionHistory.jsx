import { useEffect, useMemo, useState } from 'react';
import * as Y from 'yjs';
import { EditorContent, useEditor } from '@tiptap/react';
import Collaboration from '@tiptap/extension-collaboration';
import { AlertCircle, History, LoaderCircle, RotateCcw, X } from 'lucide-react';
import apiClient from '../../lib/api';
import { fullDateTime, timeAgo } from '../../lib/access';
import { documentExtensions } from '../../lib/editor/extensions';
import { removeOrphanHighlights } from '../../lib/editor/comments';

const decode = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Read-only view of one saved version. */
const VersionPreview = ({ state, onReady }) => {
  const vdoc = useMemo(() => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, decode(state));
    return doc;
  }, [state]);
  const editor = useEditor(
    {
      editable: false,
      extensions: [...documentExtensions(), Collaboration.configure({ document: vdoc })],
      editorProps: { attributes: { class: 'shared-editor-content', 'aria-label': 'Version preview' } },
    },
    [vdoc]
  );
  useEffect(() => {
    onReady(editor);
    return () => onReady(null);
  }, [editor, onReady]);
  useEffect(() => () => vdoc.destroy(), [vdoc]);
  return <EditorContent editor={editor} className="shared-editor" />;
};

const VersionHistory = ({ docId, editor, ydoc, readOnly, onClose, onRestored }) => {
  const [versions, setVersions] = useState(null);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null); // { id, state } once loaded
  const [loadingId, setLoadingId] = useState(null);
  const [preview, setPreview] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    apiClient
      .get(`/workspace/${docId}/versions`)
      .then((res) => setVersions(res.data))
      .catch((err) => {
        setVersions([]);
        setError(err.response?.data?.detail || 'Could not load the version history.');
      });
  }, [docId]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !restoring && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, restoring]);

  const open = async (version) => {
    setConfirming(false);
    setLoadingId(version.id);
    setError(null);
    try {
      const res = await apiClient.get(`/workspace/${docId}/versions/${version.id}`);
      setSelected({ ...version, state: res.data.state });
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not open this version.');
    } finally {
      setLoadingId(null);
    }
  };

  const restore = async () => {
    if (!preview || !selected) return;
    setRestoring(true);
    editor.commands.setContent(preview.getJSON()); // a normal edit: it syncs to everyone and can be undone
    removeOrphanHighlights(editor, ydoc);
    try {
      await apiClient.post(`/workspace/${docId}/versions/${selected.id}/restored`, { at: selected.at });
    } catch {
      // the content is restored either way; only the history label failed
    }
    onRestored(selected);
  };

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/30" onClick={() => !restoring && onClose()} aria-hidden="true" />
      <div
        role="dialog"
        aria-label="Version history"
        className="animate-slide-in fixed inset-y-0 right-0 z-50 flex w-full max-w-5xl flex-col border-l border-border bg-surface shadow-2xl"
      >
        <header className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <History size={18} className="text-muted-foreground" />
            <div>
              <h2 className="text-base font-semibold">Version history</h2>
              <p className="text-xs text-muted-foreground">Saved automatically while people edit, and each time the document is filed.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={restoring} className="btn-icon" aria-label="Close version history">
            <X size={18} />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <ol className="max-h-56 shrink-0 overflow-y-auto border-b border-border p-2 md:max-h-none md:w-72 md:border-b-0 md:border-r">
            {versions === null ? (
              <li className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                <LoaderCircle size={15} className="animate-spin" /> Loading versions…
              </li>
            ) : versions.length === 0 ? (
              <li className="p-4 text-sm text-muted-foreground">
                No saved versions yet. A version is saved after people have been editing, at most every 10 minutes, and
                when everyone leaves the document.
              </li>
            ) : (
              versions.map((v) => (
                <li key={v.id}>
                  <button
                    type="button"
                    onClick={() => open(v)}
                    className={`w-full rounded-xl px-3 py-2.5 text-left transition-colors ${
                      selected?.id === v.id ? 'bg-surface-hover' : 'hover:bg-surface-hover/60'
                    }`}
                  >
                    <span className="flex items-center gap-2 text-sm font-semibold" title={fullDateTime(v.at)}>
                      {fullDateTime(v.at)}
                      {loadingId === v.id && <LoaderCircle size={13} className="animate-spin" />}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {timeAgo(v.at)}
                      {v.editors.length > 0 && ` · ${v.editors.join(', ')}`}
                    </span>
                    {v.label && (
                      <span className="mt-1 inline-block rounded-full bg-surface-hover px-2 py-0.5 text-[11px] font-medium text-foreground">
                        {v.label}
                      </span>
                    )}
                  </button>
                </li>
              ))
            )}
          </ol>

          <section className="flex min-h-0 flex-1 flex-col bg-background">
            {error && (
              <div className="m-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400">
                <AlertCircle size={16} /> {error}
              </div>
            )}
            {selected ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-5 py-3">
                  <p className="text-sm">
                    Viewing the version from <span className="font-semibold">{fullDateTime(selected.at)}</span>
                  </p>
                  {!readOnly &&
                    (confirming ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">Replace the current content for everyone?</span>
                        <button type="button" onClick={() => setConfirming(false)} disabled={restoring} className="btn btn-secondary h-8 px-3 py-0 text-xs">
                          Cancel
                        </button>
                        <button type="button" onClick={restore} disabled={restoring || !preview} className="btn btn-primary h-8 px-3 py-0 text-xs">
                          {restoring ? <LoaderCircle size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                          Restore
                        </button>
                      </div>
                    ) : (
                      <button type="button" onClick={() => setConfirming(true)} disabled={!preview} className="btn btn-primary h-8 px-3 py-0 text-xs">
                        <RotateCcw size={14} /> Restore this version
                      </button>
                    ))}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-8">
                  <div className="doc-page mx-auto">
                    <VersionPreview key={selected.id} state={selected.state} onReady={setPreview} />
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground">
                Choose a version on the left to see it.
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
};

export default VersionHistory;
