
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Sidebar from '../components/layout/Sidebar';
import Header from '../components/layout/Header';
import {
  FileText,
  Folder,
  Building2,
  Search,
  MessageSquare,
  Upload,
  ArrowUpRight,
  Files,
  Sparkles,
  Clock3,
  FilePlus2,
  ChevronRight,
  LoaderCircle,
  FolderOpen,
} from 'lucide-react';
import apiClient from '../lib/api';

const formatDate = (value) => {
  if (!value) return '—';

  let date;

  if (typeof value === 'string') {
    date = new Date(value);
  } else if (typeof value === 'number') {
    date = new Date(value < 1e12 ? value * 1000 : value);
  } else if (typeof value === 'object') {
    const seconds = value._seconds ?? value.seconds;

    if (typeof seconds === 'number') {
      date = new Date(seconds * 1000);
    }
  }

  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString(undefined, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
    : '—';
};

const Dashboard = () => {
  const { user } = useAuth();

  const [stats, setStats] = useState({
    documents: 0,
    folders: 0,
  });

  const [recentDocs, setRecentDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const [docsRes, foldersRes] = await Promise.all([
          apiClient.get('/documents'),
          apiClient.get('/folders'),
        ]);

        const documents = Array.isArray(docsRes.data)
          ? docsRes.data
          : [];

        const folders = Array.isArray(foldersRes.data)
          ? foldersRes.data
          : [];

        setStats({
          documents: documents.length,
          folders: folders.length,
        });

        const sortedDocuments = [...documents].sort((a, b) => {
          const getTime = (value) => {
            if (!value) return 0;

            if (typeof value === 'object') {
              const seconds = value._seconds ?? value.seconds;
              return seconds ? seconds * 1000 : 0;
            }

            const date = new Date(
              typeof value === 'number' && value < 1e12
                ? value * 1000
                : value
            );

            return Number.isNaN(date.getTime())
              ? 0
              : date.getTime();
          };

          return getTime(b.uploaded_at) - getTime(a.uploaded_at);
        });

        setRecentDocs(sortedDocuments.slice(0, 5));
      } catch (err) {
        console.error('Failed to fetch dashboard data:', err);
        setError('Unable to load dashboard information.');
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  const departmentName = user?.department_id
    ? user.department_id.charAt(0).toUpperCase() +
    user.department_id.slice(1)
    : '—';

  const quickActions = [
    {
      icon: Upload,
      label: 'Upload Document',
      description: 'Add and process new documents',
      path: '/upload',
    },
    {
      icon: Files,
      label: 'Manage Documents',
      description: 'Browse and organise your files',
      path: '/documents',
    },
    {
      icon: Search,
      label: 'Semantic Search',
      description: 'Find information by meaning',
      path: '/search',
    },
    {
      icon: MessageSquare,
      label: 'AI Assistant',
      description: 'Ask questions about your documents',
      path: '/chat',
    },
  ];

  const statCards = [
    {
      label: 'Total Documents',
      value: stats.documents,
      description: 'Documents in your workspace',
      icon: FileText,
    },
    {
      label: 'Total Folders',
      value: stats.folders,
      description: 'Organised document folders',
      icon: Folder,
    },
    {
      label: 'Department',
      value: departmentName,
      description: 'Your current workspace',
      icon: Building2,
    },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Sidebar />

      <div className="ml-64 min-w-0">
        <Header />

        <main className="mx-auto max-w-7xl px-8 py-8">

          {/* Welcome Section */}
          <section className="relative overflow-hidden rounded-2xl border border-border bg-surface p-7 sm:p-8 mb-8 shadow-sm">
            <div className="absolute -right-12 -top-20 w-64 h-64 rounded-full border border-border/70 pointer-events-none" />
            <div className="absolute -right-2 -top-10 w-44 h-44 rounded-full border border-border/70 pointer-events-none" />

            <div className="relative z-10 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-hover text-xs font-medium text-muted-foreground mb-5">
                <Sparkles size={13} />
                Document Workspace
              </div>

              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight mb-3">
                Welcome back{user?.name ? `, ${user.name.split(' ')[0]}` : ''}
              </h1>

              <p className="text-sm text-muted-foreground leading-relaxed max-w-lg">
                Your documents, organised and accessible.
                Manage your files, discover information and get
                answers with your AI-powered document assistant.
              </p>

              <div className="flex flex-wrap items-center gap-3 mt-6">
                <Link
                  to="/upload"
                  className="btn-gradient inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium"
                >
                  <Upload size={16} />
                  Upload Document
                </Link>

                <Link
                  to="/documents"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-medium transition-colors"
                >
                  View Documents
                  <ArrowUpRight size={15} />
                </Link>
              </div>
            </div>
          </section>

          {/* Error Message */}
          {error && (
            <div className="mb-6 p-4 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/20 text-sm text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          {/* Statistics */}
          <section className="mb-9">
            <div className="mb-5">
              <h2 className="text-base font-semibold">Workspace Overview</h2>
              <p className="text-xs text-muted-foreground mt-1">
                An overview of your department's document workspace
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {statCards.map((stat) => {
                const Icon = stat.icon;

                return (
                  <div
                    key={stat.label}
                    className="rounded-2xl border border-border bg-surface p-6 shadow-sm hover:shadow-md transition-shadow"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-muted-foreground">
                          {stat.label}
                        </p>

                        <p className="mt-4 text-3xl font-semibold tracking-tight truncate">
                          {loading ? '—' : stat.value}
                        </p>
                      </div>

                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-hover">
                        <Icon size={20} strokeWidth={1.8} />
                      </div>
                    </div>

                    <p className="mt-3 text-xs text-muted-foreground">
                      {stat.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
          {/* Quick Actions */}
          <section className="mb-9">
            <div className="mb-4">
              <h2 className="text-base font-semibold">
                Quick Access
              </h2>

              <p className="text-xs text-muted-foreground mt-1">
                Access your most-used workspace features
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {quickActions.map((action) => {
                const Icon = action.icon;

                return (
                  <Link
                    key={action.path}
                    to={action.path}
                    className="group rounded-xl border border-border bg-surface p-5 shadow-sm hover:-translate-y-0.5 hover:border-foreground/20 hover:shadow-md transition-all duration-200"
                  >
                    <div className="flex items-center justify-between mb-5">
                      <div className="w-11 h-11 rounded-xl bg-surface-hover flex items-center justify-center group-hover:bg-primary transition-colors">
                        <Icon
                          size={20}
                          strokeWidth={1.8}
                          className="text-foreground group-hover:text-primary-foreground transition-colors"
                        />
                      </div>

                      <ArrowUpRight
                        size={17}
                        className="text-muted-foreground group-hover:text-foreground transition-colors"
                      />
                    </div>

                    <h3 className="text-sm font-semibold mb-1">
                      {action.label}
                    </h3>

                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {action.description}
                    </p>
                  </Link>
                );
              })}
            </div>
          </section>

          {/* Recent Documents */}
          <section>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold">
                  Recent Documents
                </h2>

                <p className="text-xs text-muted-foreground mt-1">
                  Recently uploaded documents in your workspace
                </p>
              </div>

              <Link
                to="/documents"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                View all
                <ChevronRight size={15} />
              </Link>
            </div>

            <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">

              {loading ? (
                <div className="p-12 text-center">
                  <LoaderCircle
                    size={24}
                    className="animate-spin mx-auto mb-3 text-muted-foreground"
                  />

                  <p className="text-sm text-muted-foreground">
                    Loading recent documents...
                  </p>
                </div>
              ) : recentDocs.length === 0 ? (
                <div className="p-12 text-center">
                  <div className="w-14 h-14 rounded-2xl bg-surface-hover flex items-center justify-center mx-auto mb-4">
                    <FilePlus2
                      size={24}
                      className="text-muted-foreground"
                    />
                  </div>

                  <h3 className="text-sm font-semibold mb-2">
                    No documents yet
                  </h3>

                  <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                    Your recently uploaded documents will appear here.
                    Start by adding your first document.
                  </p>

                  <Link
                    to="/upload"
                    className="btn-gradient inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium mt-5"
                  >
                    <Upload size={15} />
                    Upload Document
                  </Link>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[650px] text-left">
                      <thead className="border-b border-border bg-surface-hover/70">
                        <tr>
                          <th className="px-6 py-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground w-[55%]">
                            Document
                          </th>
                          <th className="px-6 py-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground w-[23%]">
                            Uploaded By
                          </th>
                          <th className="px-6 py-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground w-[22%]">
                            Date Uploaded
                          </th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-border">
                        {recentDocs.map((doc) => (
                          <tr
                            key={doc.doc_id}
                            className="hover:bg-surface-hover/60 transition-colors"
                          >
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-10 h-10 rounded-xl bg-surface-hover flex items-center justify-center shrink-0">
                                  <FileText
                                    size={18}
                                    className="text-muted-foreground"
                                  />
                                </div>

                                <div className="min-w-0 flex-1">
                                  <p
                                    className="text-sm font-medium text-foreground truncate"
                                    title={doc.filename}
                                  >
                                    {doc.filename || 'Untitled document'}
                                  </p>

                                  <div className="flex items-center gap-1.5 mt-1 min-w-0">
                                    <FolderOpen
                                      size={12}
                                      className="shrink-0 text-muted-foreground"
                                    />
                                    <span className="text-xs text-muted-foreground truncate">
                                      {doc.folder || 'Unfiled'}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="px-6 py-4 text-sm text-muted-foreground">
                              <span className="block truncate">
                                {doc.uploaded_by_name || '—'}
                              </span>
                            </td>

                            <td className="px-6 py-4 text-sm text-muted-foreground whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <Clock3 size={14} className="shrink-0" />
                                {formatDate(doc.uploaded_at)}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="px-6 py-3.5 border-t border-border flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">
                      Showing {recentDocs.length} recent documents
                    </span>

                    <Link
                      to="/documents"
                      className="text-xs font-medium text-foreground hover:underline"
                    >
                      Manage documents
                    </Link>
                  </div>
                </>
              )}
            </div>
          </section>

          {/* Footer Note */}
          <div className="flex items-center justify-center gap-2 mt-8 text-xs text-muted-foreground">
            <Sparkles size={13} />
            <span>Your intelligent document management workspace</span>
          </div>

        </main>
      </div>
    </div>
  );
};

export default Dashboard;
