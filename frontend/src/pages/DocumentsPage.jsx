
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import Sidebar from '../components/layout/Sidebar';
import Header from '../components/layout/Header';
import {
  Folder,
  FileText,
  Upload,
  Trash2,
  Search,
  RefreshCw,
  FolderOpen,
  X,
  AlertCircle,
  LoaderCircle,
  Files,
  FilePlus2,
} from 'lucide-react';
import apiClient from '../lib/api';

const formatDate = (value) => {
  if (!value) return '—';

  let date;

  if (typeof value === 'object') {
    const seconds = value._seconds ?? value.seconds;

    date = seconds
      ? new Date(seconds * 1000)
      : new Date(value);
  } else if (typeof value === 'number') {
    date = new Date(value < 1000000000000 ? value * 1000 : value);
  } else {
    date = new Date(value);
  }

  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString(undefined, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
};

const DocumentsPage = () => {
  const [folders, setFolders] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [folderDocuments, setFolderDocuments] = useState([]);
  const [selectedFolder, setSelectedFolder] = useState(null);

  const [loading, setLoading] = useState(true);
  const [folderLoading, setFolderLoading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchData();
  }, []);

  // Fetch all folders and documents
  const fetchData = async () => {
    setLoading(true);
    setError(null);

    try {
      const [foldersRes, docsRes] = await Promise.all([
        apiClient.get('/folders'),
        apiClient.get('/documents'),
      ]);

      setFolders(
        Array.isArray(foldersRes.data) ? foldersRes.data : []
      );

      setDocuments(
        Array.isArray(docsRes.data) ? docsRes.data : []
      );

      setSelectedFolder(null);
      setFolderDocuments([]);
      setSearchQuery('');
    } catch (err) {
      console.error('Failed to fetch data:', err);
      setError('Unable to load documents. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Select a folder
  const handleFolderClick = async (folderName) => {
    setSelectedFolder(folderName);
    setSearchQuery('');
    setError(null);
    setFolderLoading(true);

    try {
      const res = await apiClient.get(
        `/folders/${encodeURIComponent(folderName)}/documents`
      );

      setFolderDocuments(
        Array.isArray(res.data) ? res.data : []
      );
    } catch (err) {
      console.error('Failed to fetch folder documents:', err);
      setFolderDocuments([]);
      setError('Unable to load this folder. Please try again.');
    } finally {
      setFolderLoading(false);
    }
  };

  // Return to unfiled documents
  const handleAllDocuments = () => {
    setSelectedFolder(null);
    setFolderDocuments([]);
    setSearchQuery('');
    setError(null);
  };

  // Delete a document
  const handleDelete = async (docId) => {
    if (!window.confirm('Are you sure you want to delete this document?')) {
      return;
    }

    setDeletingId(docId);
    setError(null);

    try {
      await apiClient.delete(`/documents/${docId}`);

      setDocuments((prev) =>
        prev.filter((doc) => doc.doc_id !== docId)
      );

      setFolderDocuments((prev) =>
        prev.filter((doc) => doc.doc_id !== docId)
      );
    } catch (err) {
      console.error('Failed to delete document:', err);
      setError(
        'Failed to delete document. You can only delete documents you uploaded.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  // Current document list
  const currentDocuments = selectedFolder
    ? folderDocuments
    : documents.filter((doc) => !doc.folder);

  // Search within the current list
  const filteredDocs = currentDocuments.filter((doc) =>
    (doc.filename || '')
      .toLowerCase()
      .includes(searchQuery.toLowerCase().trim())
  );

  const unfiledCount = documents.filter(
    (doc) => !doc.folder
  ).length;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Sidebar />

      <div className="ml-64 min-w-0">
        <Header />

        <main className="px-8 py-8">

          {/* Page Heading */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
            <div>
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
                <Files size={15} />
                <span>Document Management</span>
              </div>

              <h1 className="text-2xl font-semibold tracking-tight mb-2">
                Documents
              </h1>

              <p className="text-sm text-muted-foreground">
                Organise, manage and access your department's documents.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={fetchData}
                disabled={loading}
                className="h-10 w-10 flex items-center justify-center rounded-lg border border-border bg-surface hover:bg-surface-hover transition-colors disabled:opacity-50"
                title="Refresh documents"
              >
                <RefreshCw
                  size={16}
                  className={loading ? 'animate-spin' : ''}
                />
              </button>

              <Link
                to="/upload"
                className="btn-gradient inline-flex items-center gap-2 h-10 px-4 rounded-lg text-sm font-medium"
              >
                <Upload size={16} />
                Upload Document
              </Link>
            </div>
          </div>

          {/* Error Message */}
          {error && (
            <div className="mb-6 p-4 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/20 flex items-start gap-3">
              <AlertCircle
                size={18}
                className="text-red-600 dark:text-red-400 shrink-0 mt-0.5"
              />

              <p className="text-sm text-red-600 dark:text-red-400 flex-1">
                {error}
              </p>

              <button
                type="button"
                onClick={() => setError(null)}
                className="text-red-500 hover:text-red-700"
                aria-label="Dismiss error"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {/* Statistics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
            <div className="bg-surface border border-border rounded-xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="w-10 h-10 rounded-xl bg-surface-hover flex items-center justify-center">
                  <Files size={19} className="text-muted-foreground" />
                </div>
              </div>

              <p className="text-2xl font-semibold tabular-nums">
                {loading ? '—' : documents.length}
              </p>

              <p className="text-sm text-muted-foreground mt-1">
                Total Documents
              </p>
            </div>

            <div className="bg-surface border border-border rounded-xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="w-10 h-10 rounded-xl bg-surface-hover flex items-center justify-center">
                  <Folder size={19} className="text-muted-foreground" />
                </div>
              </div>

              <p className="text-2xl font-semibold tabular-nums">
                {loading ? '—' : folders.length}
              </p>

              <p className="text-sm text-muted-foreground mt-1">
                Total Folders
              </p>
            </div>

            <div className="bg-surface border border-border rounded-xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="w-10 h-10 rounded-xl bg-surface-hover flex items-center justify-center">
                  <FilePlus2 size={19} className="text-muted-foreground" />
                </div>
              </div>

              <p className="text-2xl font-semibold tabular-nums">
                {loading ? '—' : unfiledCount}
              </p>

              <p className="text-sm text-muted-foreground mt-1">
                Unfiled Documents
              </p>
            </div>
          </div>

          {/* Folders Section */}
          <section className="mb-9">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold">
                  Folders
                </h2>

                <p className="text-xs text-muted-foreground mt-1">
                  Browse documents by folder
                </p>
              </div>

              <span className="text-xs text-muted-foreground">
                {folders.length} folder{folders.length !== 1 ? 's' : ''}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">

              {/* All Documents Card */}
              <button
                type="button"
                onClick={handleAllDocuments}
                className={`text-left bg-surface border rounded-xl p-4 transition-all hover:shadow-sm ${
                  !selectedFolder
                    ? 'border-foreground/40 ring-1 ring-foreground/10'
                    : 'border-border hover:border-foreground/20'
                }`}
              >
                <div className="flex items-center justify-between mb-4">
                  <div className="w-10 h-10 rounded-xl bg-surface-hover flex items-center justify-center">
                    <FolderOpen
                      size={20}
                      className="text-muted-foreground"
                    />
                  </div>

                  {!selectedFolder && (
                    <span className="text-[10px] font-medium px-2 py-1 rounded-full bg-surface-hover">
                      Selected
                    </span>
                  )}
                </div>

                <h3 className="text-sm font-semibold mb-1">
                  Unfiled Documents
                </h3>

                <p className="text-xs text-muted-foreground">
                  {loading ? 'Loading...' : `${unfiledCount} documents`}
                </p>
              </button>

              {/* Dynamic Folder Cards */}
              {folders.map((folder) => (
                <button
                  key={folder.name}
                  type="button"
                  onClick={() => handleFolderClick(folder.name)}
                  className={`text-left bg-surface border rounded-xl p-4 transition-all hover:shadow-sm ${
                    selectedFolder === folder.name
                      ? 'border-foreground/40 ring-1 ring-foreground/10'
                      : 'border-border hover:border-foreground/20'
                  }`}
                >
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-10 h-10 rounded-xl bg-surface-hover flex items-center justify-center">
                      <Folder
                        size={20}
                        className="text-muted-foreground"
                      />
                    </div>

                    {selectedFolder === folder.name && (
                      <span className="text-[10px] font-medium px-2 py-1 rounded-full bg-surface-hover">
                        Selected
                      </span>
                    )}
                  </div>

                  <h3 className="text-sm font-semibold mb-1 truncate">
                    {folder.name}
                  </h3>

                  <p className="text-xs text-muted-foreground line-clamp-2 min-h-8">
                    {folder.description || 'No description available'}
                  </p>
                </button>
              ))}
            </div>
          </section>

          {/* Documents Section */}
          <section>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-base font-semibold">
                  {selectedFolder
                    ? `Documents in ${selectedFolder}`
                    : 'Unfiled Documents'}
                </h2>

                <p className="text-xs text-muted-foreground mt-1">
                  {selectedFolder
                    ? 'Documents stored in this folder'
                    : 'Documents that have not been assigned to a folder'}
                </p>
              </div>

              <div className="relative w-full sm:w-72">
                <Search
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />

                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search documents..."
                  className="w-full h-10 pl-9 pr-9 rounded-lg border border-border bg-surface text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-foreground/10 focus:border-foreground/30"
                />

                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label="Clear search"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
            </div>

            {/* Documents Table */}
            <div className="bg-surface border border-border rounded-xl shadow-sm overflow-hidden">

              {loading || folderLoading ? (
                <div className="p-14 text-center">
                  <LoaderCircle
                    size={26}
                    className="animate-spin mx-auto mb-3 text-muted-foreground"
                  />

                  <p className="text-sm text-muted-foreground">
                    Loading documents...
                  </p>
                </div>
              ) : filteredDocs.length === 0 ? (
                <div className="p-14 text-center">
                  <div className="w-14 h-14 rounded-2xl bg-surface-hover flex items-center justify-center mx-auto mb-4">
                    {searchQuery ? (
                      <Search
                        size={24}
                        className="text-muted-foreground"
                      />
                    ) : (
                      <FileText
                        size={24}
                        className="text-muted-foreground"
                      />
                    )}
                  </div>

                  <h3 className="text-sm font-semibold mb-2">
                    {searchQuery
                      ? 'No matching documents'
                      : selectedFolder
                        ? 'This folder is empty'
                        : 'No unfiled documents'}
                  </h3>

                  <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                    {searchQuery
                      ? 'Try searching with a different document name.'
                      : selectedFolder
                        ? 'There are currently no documents stored in this folder.'
                        : 'Upload a document to get started with your document management system.'}
                  </p>

                  {!selectedFolder && !searchQuery && (
                    <Link
                      to="/upload"
                      className="btn-gradient inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium mt-5"
                    >
                      <Upload size={15} />
                      Upload Document
                    </Link>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between px-5 py-4 border-b border-border">
                    <p className="text-xs text-muted-foreground">
                      Showing <span className="font-semibold text-foreground">{filteredDocs.length}</span> document
                      {filteredDocs.length !== 1 ? 's' : ''}
                    </p>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px]">
                      <thead className="bg-surface-hover/70 border-b border-border">
                        <tr>
                          <th className="text-left px-5 py-3.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                            Filename
                          </th>

                          <th className="text-left px-5 py-3.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                            Uploaded By
                          </th>

                          <th className="text-left px-5 py-3.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                            Characters
                          </th>

                          <th className="text-left px-5 py-3.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                            Date Uploaded
                          </th>

                          <th className="text-right px-5 py-3.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                            Actions
                          </th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-border">
                        {filteredDocs.map((doc) => (
                          <tr
                            key={doc.doc_id}
                            className="hover:bg-surface-hover/60 transition-colors"
                          >
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-9 h-9 rounded-lg bg-surface-hover flex items-center justify-center shrink-0">
                                  <FileText
                                    size={17}
                                    className="text-muted-foreground"
                                  />
                                </div>

                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-foreground truncate max-w-[280px]">
                                    {doc.filename || 'Untitled document'}
                                  </p>

                                  <p className="text-[11px] text-muted-foreground mt-0.5">
                                    {doc.folder || 'Unfiled'}
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="px-5 py-4 text-sm text-muted-foreground">
                              {doc.uploaded_by_name || '—'}
                            </td>

                            <td className="px-5 py-4 text-sm text-muted-foreground tabular-nums">
                              {doc.characters != null
                                ? doc.characters.toLocaleString()
                                : '—'}
                            </td>

                            <td className="px-5 py-4 text-sm text-muted-foreground whitespace-nowrap">
                              {formatDate(doc.uploaded_at)}
                            </td>

                            <td className="px-5 py-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleDelete(doc.doc_id)}
                                disabled={deletingId === doc.doc_id}
                                className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-muted-foreground hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400 transition-colors disabled:opacity-40"
                                title="Delete document"
                                aria-label={`Delete ${doc.filename}`}
                              >
                                {deletingId === doc.doc_id ? (
                                  <LoaderCircle
                                    size={16}
                                    className="animate-spin"
                                  />
                                ) : (
                                  <Trash2 size={16} />
                                )}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </section>

        </main>
      </div>
    </div>
  );
};

export default DocumentsPage;
