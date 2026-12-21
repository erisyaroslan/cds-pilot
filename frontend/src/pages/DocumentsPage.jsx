import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Download,
  ExternalLink,
  FileText,
  Files,
  Folder,
  FolderOpen,
  FolderPlus,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AppLayout from '../components/layout/AppLayout';
import PageHeader from '../components/layout/PageHeader';
import FileBadge from '../components/documents/FileBadge';
import CreateFolderForm from '../components/documents/CreateFolderForm';
import RecycleBin from '../components/documents/RecycleBin';
import Modal from '../components/Modal';
import apiClient from '../lib/api';
import formatDate from '../lib/formatDate';
import { ACTION_LABELS, fullDateTime, timeAgo, viewerName } from '../lib/access';
import { fileTypeLabel } from '../lib/fileType';
import { canPreview, openDocument } from '../lib/openDocument';
import { FEATURE_TONES } from '../lib/tones';

const ALL = 'all';
const UNFILED = 'unfiled';
const BIN = 'bin';
const RETENTION_DAYS = 30;

const FolderNavItem = ({ active, icon: Icon, tone, label, count, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-current={active ? 'true' : undefined}
    className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-2.5 py-2 text-left text-sm transition-colors lg:w-full lg:shrink ${
      active
        ? 'bg-surface-hover font-semibold text-foreground'
        : 'text-muted-foreground hover:bg-surface-hover/60 hover:text-foreground'
    }`}
  >
    <span className={`${tone} tone-tile flex h-7 w-7 shrink-0 items-center justify-center rounded-lg`}>
      <Icon size={14} />
    </span>
    <span className="min-w-0 truncate lg:flex-1">{label}</span>
    {count != null && <span className="text-xs tabular-nums text-muted-foreground">{count}</span>}
  </button>
);

const DocumentsPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') || ALL;

  const [folders, setFolders] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('');
  const [openingId, setOpeningId] = useState(null);
  const [deleting, setDeleting] = useState(null); // document waiting for confirmation
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [bin, setBin] = useState({ items: [], retention_days: RETENTION_DAYS });
  const [binBusyId, setBinBusyId] = useState(null);
  const [purging, setPurging] = useState(null); // recycle-bin document waiting for "delete forever"
  const [notice, setNotice] = useState(null); // { text, undo?: doc }

  const applyData = useCallback(([foldersRes, docsRes, binRes]) => {
    setFolders(Array.isArray(foldersRes.data) ? foldersRes.data : []);
    setDocuments(Array.isArray(docsRes.data) ? docsRes.data : []);
    if (binRes?.data?.items) setBin(binRes.data);
  }, []);

  const fetchAll = () =>
    Promise.all([
      apiClient.get('/folders'),
      apiClient.get('/documents'),
      apiClient.get('/recycle-bin').catch(() => null), // the bin must not block the main list
    ]);

  useEffect(() => {
    fetchAll()
      .then(applyData)
      .catch(() => setError('Unable to load documents. Please try again.'))
      .finally(() => setLoading(false));
  }, [applyData]);

  const refresh = () => {
    setLoading(true);
    setError(null);
    fetchAll()
      .then(applyData)
      .catch(() => setError('Unable to load documents. Please try again.'))
      .finally(() => setLoading(false));
  };

  const selectView = (next) => {
    setFilter('');
    setParams(next === ALL ? {} : { view: next });
  };

  const handleOpen = async (doc) => {
    setOpeningId(doc.doc_id);
    setError(null);
    try {
      await openDocument(doc.doc_id, doc.filename);
      // The server has recorded this access; show it without reloading.
      const access = {
        uid: user?.uid,
        name: user?.name,
        action: canPreview(doc.filename) ? 'opened' : 'downloaded',
        at: new Date().toISOString(),
      };
      setDocuments((prev) => prev.map((d) => (d.doc_id === doc.doc_id ? { ...d, last_access: access } : d)));
    } catch (err) {
      setError(err.message);
    } finally {
      setOpeningId(null);
    }
  };

  const reloadBin = () =>
    apiClient
      .get('/recycle-bin')
      .then((res) => setBin(res.data))
      .catch(() => {});

  const confirmDelete = async () => {
    const doc = deleting;
    setDeletingBusy(true);
    try {
      await apiClient.delete(`/documents/${doc.doc_id}`);
      setDocuments((prev) => prev.filter((d) => d.doc_id !== doc.doc_id));
      setNotice({ text: `"${doc.filename}" was moved to the recycle bin.`, undo: doc });
      reloadBin();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to delete this document.');
    } finally {
      setDeleting(null);
      setDeletingBusy(false);
    }
  };

  const restore = async (doc) => {
    setBinBusyId(doc.doc_id);
    setError(null);
    try {
      const res = await apiClient.post(`/recycle-bin/${doc.doc_id}/restore`);
      const folder = res.data.folder;
      setNotice({
        text: `"${doc.filename}" was restored${folder ? ` to ${folder}` : doc.folder ? ' as unfiled (its folder no longer exists)' : ''}.`,
      });
      const [docsRes] = await Promise.all([apiClient.get('/documents'), reloadBin()]);
      setDocuments(Array.isArray(docsRes.data) ? docsRes.data : []);
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to restore this document.');
    } finally {
      setBinBusyId(null);
    }
  };

  const confirmPurge = async () => {
    const doc = purging;
    setBinBusyId(doc.doc_id);
    try {
      await apiClient.delete(`/recycle-bin/${doc.doc_id}`);
      setBin((prev) => ({ ...prev, items: prev.items.filter((d) => d.doc_id !== doc.doc_id) }));
      setNotice({ text: `"${doc.filename}" was permanently deleted.` });
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to delete this document.');
    } finally {
      setPurging(null);
      setBinBusyId(null);
    }
  };

  const countIn = (name) => documents.filter((d) => d.folder === name).length;
  const unfiledCount = documents.filter((d) => !d.folder).length;

  const inView =
    view === ALL
      ? documents
      : view === UNFILED
        ? documents.filter((d) => !d.folder)
        : documents.filter((d) => d.folder === view);
  const term = filter.trim().toLowerCase();
  const visible = inView.filter((d) => (d.filename || '').toLowerCase().includes(term));

  const viewTitle =
    view === ALL ? 'All documents' : view === UNFILED ? 'Unfiled documents' : view === BIN ? 'Recycle bin' : view;
  const retention = bin.retention_days || RETENTION_DAYS;
  const activeFolder = folders.find((f) => f.name === view);

  return (
    <AppLayout>
      <PageHeader
        title="Documents"
        description="Browse, open and organise your department's documents."
        actions={
          <>
            <button
              type="button"
              onClick={refresh}
              disabled={loading}
              className="btn btn-secondary px-3"
              title="Refresh"
              aria-label="Refresh"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
            <button type="button" onClick={() => setCreatingFolder(true)} className="btn btn-secondary">
              <FolderPlus size={16} />
              New folder
            </button>
            <Link to="/upload" className="btn btn-primary">
              <Upload size={16} />
              Upload document
            </Link>
          </>
        }
      />

      {notice && (
        <div className="animate-fade-in mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-4 text-sm shadow-sm">
          <span className="tone-tile flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
            {notice.undo ? <Trash2 size={15} /> : <RotateCcw size={15} />}
          </span>
          <p className="min-w-0 flex-1">{notice.text}</p>
          {notice.undo && (
            <>
              <button
                type="button"
                onClick={() => {
                  restore(notice.undo);
                }}
                disabled={binBusyId === notice.undo.doc_id}
                className="btn btn-secondary px-3 py-1.5 text-xs"
              >
                {binBusyId === notice.undo.doc_id ? <LoaderCircle size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                Undo
              </button>
              {view !== BIN && (
                <button type="button" onClick={() => selectView(BIN)} className="text-xs font-medium underline-offset-4 hover:underline">
                  View recycle bin
                </button>
              )}
            </>
          )}
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss" className="text-muted-foreground hover:text-foreground">
            <X size={16} />
          </button>
        </div>
      )}

      {error && (
        <div className="animate-fade-in mb-6 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400">
          <AlertCircle size={18} className="shrink-0" />
          <p className="flex-1">{error}</p>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss" className="opacity-70 hover:opacity-100">
            <X size={16} />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_1fr]">
        {/* Folder navigation */}
        <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <nav
            aria-label="Folders"
            className="flex gap-1 overflow-x-auto rounded-2xl border border-border bg-surface p-2 shadow-sm lg:flex-col lg:overflow-visible"
          >
            <FolderNavItem
              active={view === ALL}
              icon={Files}
              tone={FEATURE_TONES.documents}
              label="All documents"
              count={loading ? null : documents.length}
              onClick={() => selectView(ALL)}
            />
            <FolderNavItem
              active={view === UNFILED}
              icon={FolderOpen}
              tone={FEATURE_TONES.unfiled}
              label="Unfiled"
              count={loading ? null : unfiledCount}
              onClick={() => selectView(UNFILED)}
            />

            <p className="hidden px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground lg:block">
              Folders
            </p>
            {folders.map((folder) => (
              <FolderNavItem
                key={folder.name}
                active={view === folder.name}
                icon={Folder}
                tone={FEATURE_TONES.folders}
                label={folder.name}
                count={loading ? null : countIn(folder.name)}
                onClick={() => selectView(folder.name)}
              />
            ))}
            {!loading && folders.length === 0 && (
              <p className="hidden px-3 py-2 text-xs text-muted-foreground lg:block">No folders yet.</p>
            )}

            <button
              type="button"
              onClick={() => setCreatingFolder(true)}
              className="flex shrink-0 items-center gap-3 rounded-xl px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-surface-hover/60 hover:text-foreground lg:mt-1"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-dashed border-border">
                <FolderPlus size={14} />
              </span>
              New folder
            </button>

            <div className="hidden border-t border-border lg:my-2 lg:block" />
            <FolderNavItem
              active={view === BIN}
              icon={Trash2}
              tone="tone-slate"
              label="Recycle bin"
              count={loading || bin.items.length === 0 ? null : bin.items.length}
              onClick={() => selectView(BIN)}
            />
          </nav>
        </aside>

        {/* Document list */}
        <section className="min-w-0 overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
          <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold">{viewTitle}</h2>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {view === BIN
                  ? `Deleted documents are kept for ${retention} days, then removed permanently.`
                  : activeFolder?.description ||
                    (view === UNFILED
                      ? 'Not yet filed into a folder'
                      : `${inView.length} document${inView.length !== 1 ? 's' : ''}`)}
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter by name…"
                aria-label="Filter documents by name"
                className="h-9 w-full rounded-lg border border-border bg-background pl-9 pr-8 text-sm outline-none transition-all placeholder:text-muted-foreground/80 focus:border-muted-foreground/60 focus:ring-4 focus:ring-primary/5"
              />
              {filter && (
                <button
                  type="button"
                  onClick={() => setFilter('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Clear filter"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <ul className="divide-y divide-border" aria-busy="true">
              {[0, 1, 2, 3, 4].map((i) => (
                <li key={i} className="flex animate-pulse items-center gap-4 px-5 py-4">
                  <div className="h-10 w-9 rounded-lg bg-surface-hover" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-1/2 rounded bg-surface-hover" />
                    <div className="h-3 w-1/4 rounded bg-surface-hover" />
                  </div>
                </li>
              ))}
            </ul>
          ) : view === BIN ? (
            <RecycleBin
              items={bin.items}
              filter={filter}
              retentionDays={retention}
              busyId={binBusyId}
              onRestore={restore}
              onDeleteForever={setPurging}
            />
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-16 text-center">
              <div className={`${term ? FEATURE_TONES.search : FEATURE_TONES.documents} tone-tile mb-4 flex h-12 w-12 items-center justify-center rounded-xl`}>
                {term ? <Search size={22} /> : <FileText size={22} />}
              </div>
              <p className="text-sm font-semibold">
                {term ? 'No matching documents' : view === UNFILED ? 'Everything is filed' : 'No documents here yet'}
              </p>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                {term
                  ? 'Try a different name, or use Semantic Search to search inside documents.'
                  : view === UNFILED
                    ? 'Every document has been filed into a folder.'
                    : view === ALL
                      ? 'Upload a document to get started.'
                      : 'File a document into this folder from its Folder Recommendation tab.'}
              </p>
              {!term && view === ALL && (
                <Link to="/upload" className="btn btn-primary mt-5">
                  <Upload size={16} /> Upload document
                </Link>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px]">
                <thead>
                  <tr className="border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <th className="px-5 py-3">Name</th>
                    <th className="px-5 py-3">Uploaded by</th>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Last viewed</th>
                    <th className="px-5 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visible.map((doc) => {
                    const ownDoc = doc.uploaded_by === user?.uid;
                    return (
                      <tr
                        key={doc.doc_id}
                        onClick={() => navigate(`/documents/${doc.doc_id}`)}
                        className="group cursor-pointer transition-colors hover:bg-surface-hover/50"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex min-w-0 items-center gap-3">
                            <FileBadge filename={doc.filename} />
                            <div className="min-w-0">
                              <Link
                                to={`/documents/${doc.doc_id}`}
                                onClick={(e) => e.stopPropagation()}
                                className="block max-w-[320px] truncate text-sm font-medium group-hover:underline"
                              >
                                {doc.filename || 'Untitled document'}
                              </Link>
                              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                                <span className="font-medium">{fileTypeLabel(doc.filename)}</span>
                                <span aria-hidden="true">·</span>
                                {doc.folder || 'Unfiled'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-sm text-muted-foreground">{doc.uploaded_by_name || '—'}</td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-sm text-muted-foreground">{formatDate(doc.uploaded_at)}</td>
                        <td className="px-5 py-3.5">
                          {doc.last_access ? (
                            <div
                              className="min-w-0"
                              title={`${ACTION_LABELS[doc.last_access.action] || 'Accessed'} · ${fullDateTime(doc.last_access.at)}`}
                            >
                              <p className="max-w-[160px] truncate text-sm">{viewerName(doc.last_access, user)}</p>
                              <p className="text-xs text-muted-foreground">{timeAgo(doc.last_access.at)}</p>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground/80">Not viewed yet</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleOpen(doc)}
                            disabled={openingId === doc.doc_id}
                            className="btn-icon"
                            title={canPreview(doc.filename) ? 'Open file' : 'Download file'}
                            aria-label={`Open ${doc.filename}`}
                          >
                            {openingId === doc.doc_id ? (
                              <LoaderCircle size={16} className="animate-spin" />
                            ) : canPreview(doc.filename) ? (
                              <ExternalLink size={16} />
                            ) : (
                              <Download size={16} />
                            )}
                          </button>
                          {ownDoc && (
                            <button
                              type="button"
                              onClick={() => setDeleting(doc)}
                              className="btn-icon hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                              title="Delete"
                              aria-label={`Delete ${doc.filename}`}
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {creatingFolder && (
        <Modal
          title="New folder"
          description="Folders are shared with everyone in your department."
          onClose={() => setCreatingFolder(false)}
        >
          <CreateFolderForm
            onCancel={() => setCreatingFolder(false)}
            onCreated={(folder) => {
              setFolders((prev) => [...prev, folder].sort((a, b) => a.name.localeCompare(b.name)));
              setCreatingFolder(false);
            }}
          />
        </Modal>
      )}

      {deleting && (
        <Modal
          title="Move to recycle bin?"
          description={`"${deleting.filename}" will be moved to the recycle bin. You can restore it within ${retention} days; after that it is deleted permanently.`}
          onClose={() => !deletingBusy && setDeleting(null)}
        >
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setDeleting(null)} disabled={deletingBusy} className="btn btn-secondary">
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmDelete}
              disabled={deletingBusy}
              className="btn bg-red-600 font-semibold text-white shadow-sm hover:bg-red-700"
            >
              {deletingBusy ? <LoaderCircle size={16} className="animate-spin" /> : <Trash2 size={16} />}
              Move to recycle bin
            </button>
          </div>
        </Modal>
      )}

      {purging && (
        <Modal
          title="Delete forever?"
          description={`"${purging.filename}" and its extracted information will be permanently removed. This cannot be undone.`}
          onClose={() => binBusyId !== purging.doc_id && setPurging(null)}
        >
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setPurging(null)} disabled={binBusyId === purging.doc_id} className="btn btn-secondary">
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmPurge}
              disabled={binBusyId === purging.doc_id}
              className="btn bg-red-600 font-semibold text-white shadow-sm hover:bg-red-700"
            >
              {binBusyId === purging.doc_id ? <LoaderCircle size={16} className="animate-spin" /> : <Trash2 size={16} />}
              Delete forever
            </button>
          </div>
        </Modal>
      )}
    </AppLayout>
  );
};

export default DocumentsPage;
