import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  ChevronRight,
  Download,
  ExternalLink,
  FilePlus2,
  Files,
  Folder,
  FolderOpen,
  LoaderCircle,
  MessageSquare,
  Search,
  Upload,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AppLayout from '../components/layout/AppLayout';
import PageHeader from '../components/layout/PageHeader';
import StatCard from '../components/StatCard';
import FileBadge from '../components/documents/FileBadge';
import apiClient from '../lib/api';
import formatDate from '../lib/formatDate';
import { canPreview, openDocument } from '../lib/openDocument';
import { FEATURE_TONES } from '../lib/tones';

const timeOf = (value) => {
  if (!value) return 0;
  if (typeof value === 'object') {
    const seconds = value._seconds ?? value.seconds;
    return seconds ? seconds * 1000 : 0;
  }
  const date = new Date(typeof value === 'number' && value < 1e12 ? value * 1000 : value);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
};

const QUICK_ACTIONS = [
  { icon: Upload, label: 'Upload a document', description: 'Extract entities and file it', path: '/upload', tone: FEATURE_TONES.upload },
  { icon: Files, label: 'Browse documents', description: 'Folders and all files', path: '/documents', tone: FEATURE_TONES.documents },
  { icon: Search, label: 'Semantic search', description: 'Find content by meaning', path: '/search', tone: FEATURE_TONES.search },
  { icon: MessageSquare, label: 'Ask the AI assistant', description: 'Questions about your documents', path: '/chat', tone: FEATURE_TONES.chat },
];

const Dashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [documents, setDocuments] = useState([]);
  const [folderCount, setFolderCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [openingId, setOpeningId] = useState(null);

  useEffect(() => {
    Promise.all([apiClient.get('/documents'), apiClient.get('/folders')])
      .then(([docsRes, foldersRes]) => {
        const docs = Array.isArray(docsRes.data) ? docsRes.data : [];
        setDocuments([...docs].sort((a, b) => timeOf(b.uploaded_at) - timeOf(a.uploaded_at)));
        setFolderCount(Array.isArray(foldersRes.data) ? foldersRes.data.length : 0);
      })
      .catch(() => setError('Unable to load your workspace. Please refresh the page.'))
      .finally(() => setLoading(false));
  }, []);

  const handleOpen = async (doc) => {
    setOpeningId(doc.doc_id);
    setError(null);
    try {
      await openDocument(doc.doc_id, doc.filename);
    } catch (err) {
      setError(err.message);
    } finally {
      setOpeningId(null);
    }
  };

  const firstName = user?.name?.split(' ')[0] || 'there';
  const unfiled = documents.filter((d) => !d.folder).length;
  const mine = documents.filter((d) => d.uploaded_by === user?.uid).length;
  const recent = documents.slice(0, 6);

  return (
    <AppLayout>
      <PageHeader
        title={`Welcome back, ${firstName}`}
        description="Here is an overview of your department's document workspace."
        actions={
          <>
            <Link to="/chat" className="btn btn-secondary">
              <MessageSquare size={16} />
              Ask AI
            </Link>
            <Link to="/upload" className="btn btn-primary">
              <Upload size={16} />
              Upload document
            </Link>
          </>
        }
      />

      {error && (
        <div className="animate-fade-in mb-6 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400">
          <AlertCircle size={18} className="shrink-0" />
          {error}
        </div>
      )}

      {/* Figures */}
      <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard icon={Files} label="Total documents" value={documents.length} tone={FEATURE_TONES.documents} loading={loading} />
        <StatCard icon={Folder} label="Folders" value={folderCount} tone={FEATURE_TONES.folders} loading={loading} />
        <StatCard icon={FilePlus2} label="Unfiled documents" value={unfiled} tone={FEATURE_TONES.unfiled} loading={loading} />
        <StatCard icon={UserRound} label="Uploaded by you" value={mine} tone={FEATURE_TONES.upload} loading={loading} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent documents */}
        <section className="self-start overflow-hidden rounded-2xl border border-border bg-surface shadow-sm lg:col-span-2">
          <div className="flex items-center justify-between gap-4 border-b border-border px-6 py-4">
            <div>
              <h2 className="text-base font-semibold">Recent documents</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Latest uploads in your department</p>
            </div>
            <Link
              to="/documents"
              className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              View all <ChevronRight size={15} />
            </Link>
          </div>

          {loading ? (
            <ul className="divide-y divide-border" aria-busy="true">
              {[0, 1, 2, 3].map((i) => (
                <li key={i} className="flex animate-pulse items-center gap-4 px-6 py-4">
                  <div className="h-10 w-9 rounded-lg bg-surface-hover" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-2/3 rounded bg-surface-hover" />
                    <div className="h-3 w-1/3 rounded bg-surface-hover" />
                  </div>
                </li>
              ))}
            </ul>
          ) : recent.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <div className={`${FEATURE_TONES.upload} tone-tile mb-4 flex h-12 w-12 items-center justify-center rounded-xl`}>
                <FilePlus2 size={22} />
              </div>
              <p className="text-sm font-semibold">No documents yet</p>
              <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                Upload your first document to start extracting information.
              </p>
              <Link to="/upload" className="btn btn-primary mt-5">
                <Upload size={16} /> Upload document
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {recent.map((doc) => (
                <li
                  key={doc.doc_id}
                  onClick={() => navigate(`/documents/${doc.doc_id}`)}
                  className="group flex cursor-pointer items-center gap-4 px-6 py-3.5 transition-colors hover:bg-surface-hover/50"
                >
                  <FileBadge filename={doc.filename} />
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/documents/${doc.doc_id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="block truncate text-sm font-medium group-hover:underline"
                    >
                      {doc.filename || 'Untitled document'}
                    </Link>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                      <FolderOpen size={12} className="shrink-0" />
                      {doc.folder || 'Unfiled'}
                      <span aria-hidden="true">·</span>
                      {doc.uploaded_by_name || '—'}
                      <span aria-hidden="true">·</span>
                      {formatDate(doc.uploaded_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpen(doc);
                    }}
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
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Side column */}
        <div className="space-y-6">
          <section className="rounded-2xl border border-border bg-surface p-2 shadow-sm">
            <h2 className="px-4 pb-2 pt-3 text-base font-semibold">Quick access</h2>
            <ul>
              {QUICK_ACTIONS.map(({ icon: Icon, label, description, path, tone }) => (
                <li key={path}>
                  <Link
                    to={path}
                    className="group flex items-center gap-3 rounded-xl px-4 py-3 transition-colors hover:bg-surface-hover/60"
                  >
                    <span className={`${tone} tone-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-lg`}>
                      <Icon size={17} strokeWidth={1.9} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{label}</span>
                      <span className="block truncate text-xs text-muted-foreground">{description}</span>
                    </span>
                    <ArrowRight
                      size={15}
                      className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          {!loading && unfiled > 0 && (
            <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <div className="flex items-start gap-3">
                <span className={`${FEATURE_TONES.unfiled} tone-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-lg`}>
                  <FolderOpen size={17} />
                </span>
                <div>
                  <p className="text-sm font-semibold">
                    {unfiled} document{unfiled !== 1 ? 's' : ''} need{unfiled === 1 ? 's' : ''} filing
                  </p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    Open a document and use its Folder Recommendation tab to file it.
                  </p>
                </div>
              </div>
              <Link to="/documents?view=unfiled" className="btn btn-secondary mt-4 w-full">
                Review unfiled documents
              </Link>
            </section>
          )}
        </div>
      </div>
    </AppLayout>
  );
};

export default Dashboard;
