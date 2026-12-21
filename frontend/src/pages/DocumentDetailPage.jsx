import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, Calendar, Eye, Folder, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AppLayout from '../components/layout/AppLayout';
import PageHeader from '../components/layout/PageHeader';
import DocumentHeader, { StatusBadge } from '../components/documents/DocumentHeader';
import DocumentInsights from '../components/documents/DocumentInsights';
import DocumentActivity from '../components/documents/DocumentActivity';
import apiClient from '../lib/api';
import formatDate from '../lib/formatDate';
import { fullDateTime, timeAgo } from '../lib/access';

const Skeleton = () => (
  <div className="space-y-6" aria-busy="true" aria-label="Loading document">
    <div className="flex animate-pulse items-center gap-4 rounded-2xl border border-border bg-surface p-6">
      <div className="h-14 w-12 rounded-lg bg-surface-hover" />
      <div className="flex-1 space-y-2.5">
        <div className="h-4 w-72 max-w-full rounded bg-surface-hover" />
        <div className="h-3 w-48 rounded bg-surface-hover" />
      </div>
    </div>
    <div className="animate-pulse rounded-2xl border border-border bg-surface">
      <div className="flex gap-6 border-b border-border px-6 py-4">
        {[120, 130, 160].map((w) => (
          <div key={w} className="h-4 rounded bg-surface-hover" style={{ width: w }} />
        ))}
      </div>
      <div className="space-y-5 p-6">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex gap-6">
            <div className="h-4 w-36 rounded bg-surface-hover" />
            <div className="h-6 flex-1 rounded bg-surface-hover/70" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

const DocumentDetailPage = () => {
  const { docId } = useParams();
  const { user } = useAuth();
  // Result of loading the current docId: { id, doc } or { id, error }.
  const [loaded, setLoaded] = useState({ id: null });
  const loading = loaded.id !== docId;
  const doc = loading ? null : loaded.doc;
  const error = loading ? null : loaded.error;

  useEffect(() => {
    let cancelled = false;
    apiClient
      .get(`/documents/${docId}`)
      .then((res) => !cancelled && setLoaded({ id: docId, doc: res.data }))
      .catch((err) => {
        if (!cancelled) {
          setLoaded({
            id: docId,
            error: err.response?.data?.detail || 'Unable to load this document.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [docId]);

  // Your own visit is always the newest entry, so highlight the last other person.
  const lastOther = doc?.recent_access?.find((entry) => entry.uid !== user?.uid);

  const setFolder = (folder) =>
    setLoaded((prev) => ({ ...prev, doc: { ...prev.doc, folder } }));

  return (
    <AppLayout>
      <PageHeader
        breadcrumbs={[{ label: 'Documents', to: '/documents' }, { label: doc?.filename || 'Document' }]}
        back="/documents"
        title="Document details"
        description="Entities extracted when this document was uploaded, and where it is filed."
      />

            {loading ? (
              <Skeleton />
            ) : error ? (
              <div className="animate-fade-in flex flex-col items-center rounded-2xl border border-border bg-surface px-6 py-14 text-center">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400">
                  <AlertCircle size={20} />
                </div>
                <p className="text-sm font-medium">{error}</p>
                <Link
                  to="/documents"
                  className="mt-5 rounded-xl border border-border px-4 py-2 text-sm font-medium hover:bg-surface-hover"
                >
                  Back to Documents
                </Link>
              </div>
            ) : (
              <div className="animate-fade-in space-y-6">
                <DocumentHeader
                  docId={doc.doc_id}
                  filename={doc.filename}
                  badge={
                    doc.folder ? (
                      <StatusBadge>Filed</StatusBadge>
                    ) : (
                      <StatusBadge tone="neutral">Unfiled</StatusBadge>
                    )
                  }
                  meta={
                    <>
                      <span className="inline-flex items-center gap-1.5">
                        <User size={13} /> {doc.uploaded_by_name || '—'}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar size={13} /> {formatDate(doc.uploaded_at)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Folder size={13} /> {doc.folder || 'Not filed yet'}
                      </span>
                      <span className="inline-flex items-center gap-1.5" title={lastOther ? fullDateTime(lastOther.at) : undefined}>
                        <Eye size={13} />
                        {lastOther ? `Last viewed by ${lastOther.name} · ${timeAgo(lastOther.at)}` : 'No one else has viewed it yet'}
                      </span>
                    </>
                  }
                />

                <DocumentInsights
                  key={doc.doc_id}
                  docId={doc.doc_id}
                  entities={doc.entities}
                  customRequested={doc.custom_requested}
                  custom={doc.custom}
                  folder={doc.folder}
                  canEdit={doc.can_edit}
                  onFiled={setFolder}
                />

                <DocumentActivity entries={doc.recent_access || []} user={user} />
              </div>
            )}
    </AppLayout>
  );
};

export default DocumentDetailPage;
