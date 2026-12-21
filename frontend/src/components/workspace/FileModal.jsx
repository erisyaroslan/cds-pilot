import { useEffect, useState } from 'react';
import { FolderInput, FolderOpen, FolderPlus, LoaderCircle } from 'lucide-react';
import Modal from '../Modal';
import CreateFolderForm from '../documents/CreateFolderForm';
import apiClient from '../../lib/api';
import { cleanHTML } from '../../lib/editor/extensions';
import { collectSuggestions } from '../../lib/editor/suggesting';
import { contentHash } from '../../lib/workspace';

/** Save the shared document into Documents (or update its filed copy). */
const FileModal = ({ docId, editor, filed, currentFolder, onFiled, onClose }) => {
  const [folders, setFolders] = useState(null);
  const [folder, setFolder] = useState(currentFolder || '');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [pending] = useState(() => collectSuggestions(editor.state.doc).length);

  useEffect(() => {
    apiClient
      .get('/folders')
      .then((res) => setFolders(res.data || []))
      .catch(() => setFolders([]));
  }, []);

  const handleFile = async () => {
    setBusy(true);
    setError(null);
    const html = cleanHTML(editor);
    try {
      const res = await apiClient.post(
        `/workspace/${docId}/file`,
        { html, folder: folder || null, content_hash: contentHash(html) },
        { timeout: 0 }
      );
      onFiled(res.data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not file the document. Please try again.');
      setBusy(false);
    }
  };

  return (
    <Modal
      title={filed ? 'Update filed copy' : 'File into Documents'}
      description={
        filed
          ? 'Replace the filed copy with the latest version. Search and the AI assistant will use the new content.'
          : 'Save this document as a Word file in Documents, so it can be searched and used by the AI assistant. You can keep editing here afterwards.'
      }
      onClose={() => !busy && onClose()}
    >
      {creatingFolder ? (
        <CreateFolderForm
          submitLabel="Create and select"
          onCancel={() => setCreatingFolder(false)}
          onCreated={(created) => {
            setFolders((list) => [...(list || []), created]);
            setFolder(created.name);
            setCreatingFolder(false);
          }}
        />
      ) : (
        <>
          {pending > 0 && (
            <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
              {pending === 1 ? '1 suggestion is' : `${pending} suggestions are`} still waiting for review. The filed copy
              leaves them out until they are accepted.
            </p>
          )}
          <p className="mb-2 text-sm font-medium">Folder</p>
          {folders === null ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <LoaderCircle size={15} className="animate-spin" /> Loading folders…
            </div>
          ) : (
            <div className="max-h-64 space-y-1 overflow-y-auto" role="radiogroup" aria-label="Folder">
              {[{ name: '' }, ...folders].map((f) => (
                <label
                  key={f.name || '__none'}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors ${
                    folder === f.name ? 'border-foreground/40 bg-surface-hover' : 'border-border hover:bg-surface-hover/60'
                  }`}
                >
                  <input type="radio" name="folder" checked={folder === f.name} onChange={() => setFolder(f.name)} />
                  <FolderOpen size={15} className="text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{f.name || 'No folder (unfiled)'}</span>
                </label>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => setCreatingFolder(true)}
            className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <FolderPlus size={15} /> Create a new folder
          </button>

          {error && <p className="mt-4 text-sm text-red-600 dark:text-red-400">{error}</p>}
          {busy && (
            <p className="mt-4 text-sm text-muted-foreground">Reading the document and extracting entities. This can take a little while…</p>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={onClose} disabled={busy} className="btn btn-secondary">
              Cancel
            </button>
            <button type="button" onClick={handleFile} disabled={busy || folders === null} className="btn btn-primary">
              {busy ? <LoaderCircle size={15} className="animate-spin" /> : <FolderInput size={15} />}
              {filed ? 'Update filed copy' : 'File document'}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
};

export default FileModal;
