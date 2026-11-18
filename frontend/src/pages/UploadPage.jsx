import { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import Sidebar from '../components/layout/Sidebar';
import Header from '../components/layout/Header';
import {
  Upload,
  X,
  CheckCircle,
  AlertCircle,
  FileText,
  FileCheck,
  Folder,
  Clock,
  Database,
  LoaderCircle,
  ArrowRight,
} from 'lucide-react';
import apiClient from '../lib/api';

const MAX_FILE_SIZE = 20 * 1024 * 1024;

const ALLOWED_EXTENSIONS = [
  'pdf', 'docx', 'xlsx', 'txt',
  'png', 'jpg', 'jpeg', 'tiff',
];

const formatFileSize = (bytes) => {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const UploadPage = () => {
  const [file, setFile] = useState(null);
  const [customEntities, setCustomEntities] = useState('');
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const fileInputRef = useRef(null);

  const validateFile = (selectedFile) => {
    if (!selectedFile) return false;

    const extension = selectedFile.name.split('.').pop().toLowerCase();

    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      setError('Unsupported file format. Please select a supported document.');
      return false;
    }

    if (selectedFile.size > MAX_FILE_SIZE) {
      setError('File size exceeds 20MB. Please select a smaller file.');
      return false;
    }

    setFile(selectedFile);
    setError(null);
    return true;
  };

  const handleFileSelect = (e) => {
    const selected = e.target.files[0];

    if (selected) {
      validateFile(selected);
    }

    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);

    const dropped = e.dataTransfer.files[0];

    if (dropped) {
      validateFile(dropped);
    }
  };

  const handleUpload = async () => {
    if (!file || uploading) return;

    setUploading(true);
    setError(null);

    const formData = new FormData();
    formData.append('file', file);

    if (customEntities.trim()) {
      formData.append('custom_entities', customEntities);
    }

    try {
      const res = await apiClient.post('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setResult(res.data);
    } catch (err) {
      const message =
        err.response?.data?.detail ||
        'Upload failed. Please try again.';

      setError(message);
    } finally {
      setUploading(false);
    }
  };

  const handleReset = () => {
    setFile(null);
    setCustomEntities('');
    setResult(null);
    setError(null);
  };

  const removeFile = () => {
    setFile(null);
    setError(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Upload success screen
  if (result) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <Sidebar />

        <div className="ml-64">
          <Header />

          <main className="px-6 py-10 md:px-10">
            <div className="mx-auto max-w-2xl">

              <div className="rounded-2xl border border-border bg-surface p-8 shadow-sm md:p-10">

                <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-surface-hover">
                  <CheckCircle size={32} strokeWidth={1.7} />
                </div>

                <div className="mb-8 text-center">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                    Document Processing
                  </p>

                  <h1 className="mb-3 text-2xl font-semibold tracking-tight">
                    Upload Successful!
                  </h1>

                  <p className="text-sm leading-6 text-muted-foreground">
                    Your document has been processed and is ready to use.
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-surface-hover/50 p-5">

                  <div className="mb-5 flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-hover">
                      <FileText size={21} />
                    </div>

                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {result.filename}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Successfully processed
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">

                    <div className="rounded-xl border border-border bg-surface p-4">
                      <div className="mb-2 flex items-center gap-2 text-muted-foreground">
                        <FileCheck size={16} />
                        <span className="text-xs">Characters</span>
                      </div>

                      <p className="text-xl font-semibold">
                        {Number(result.characters || 0).toLocaleString()}
                      </p>
                    </div>

                    <div className="rounded-xl border border-border bg-surface p-4">
                      <div className="mb-2 flex items-center gap-2 text-muted-foreground">
                        <Database size={16} />
                        <span className="text-xs">Chunks</span>
                      </div>

                      <p className="text-xl font-semibold">
                        {result.chunks ?? '—'}
                      </p>
                    </div>

                    <div className="col-span-2 rounded-xl border border-border bg-surface p-4">
                      <div className="mb-2 flex items-center gap-2 text-muted-foreground">
                        <Clock size={16} />
                        <span className="text-xs">Processing Time</span>
                      </div>

                      <p className="text-lg font-semibold">
                        {result.processing_seconds ?? '—'}s
                      </p>
                    </div>
                  </div>

                  {result.folder_suggestion && (
                    <div className="mt-5 border-t border-border pt-5">
                      <div className="mb-2 flex items-center gap-2 text-muted-foreground">
                        <Folder size={16} />
                        <span className="text-xs font-medium">
                          Suggested Folder
                        </span>
                      </div>

                      <p className="text-sm font-semibold">
                        {result.folder_suggestion.suggested}
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                  <button
                    onClick={handleReset}
                    className="flex-1 rounded-xl border border-border px-5 py-3 text-sm font-medium transition-colors hover:bg-surface-hover"
                  >
                    Upload Another
                  </button>

                  <Link
                    to="/documents"
                    className="btn-gradient flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition-all hover:brightness-110"
                  >
                    View Documents
                    <ArrowRight size={16} />
                  </Link>
                </div>

              </div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Sidebar />

      <div className="ml-64 min-w-0">
        <Header />

        <main className="px-6 py-8 md:px-10">
          <div className="mx-auto max-w-3xl">

            {/* Page heading */}
            <div className="mb-8">
              <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                Document Workspace
              </p>

              <h1 className="text-2xl font-semibold tracking-tight">
                Upload Document
              </h1>

              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Add documents to your department workspace for
                automated extraction, categorization and semantic search.
              </p>
            </div>

            {/* Upload card */}
            <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm md:p-8">

              <div className="mb-6">
                <h2 className="text-base font-semibold">
                  Select your document
                </h2>

                <p className="mt-1 text-sm text-muted-foreground">
                  Choose a file from your device or drag it into the area below.
                </p>
              </div>

              {/* Drag and drop */}
              <div
                onDrop={handleDrop}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) {
                    setIsDragging(false);
                  }
                }}
                className={`rounded-2xl border-2 border-dashed p-8 text-center transition-all duration-200 md:p-12 ${
                  isDragging
                    ? 'border-primary bg-surface-hover'
                    : file
                      ? 'border-primary/40 bg-surface-hover/50'
                      : 'border-border hover:border-primary/40 hover:bg-surface-hover/50'
                }`}
              >
                {file ? (
                  <div className="mx-auto max-w-md">

                    <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-hover">
                      <FileCheck size={27} strokeWidth={1.7} />
                    </div>

                    <p className="mb-1 break-all text-sm font-semibold">
                      {file.name}
                    </p>

                    <p className="mb-5 text-xs text-muted-foreground">
                      {formatFileSize(file.size)} · Ready to upload
                    </p>

                    <button
                      type="button"
                      onClick={removeFile}
                      disabled={uploading}
                      className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface hover:text-foreground disabled:opacity-50"
                    >
                      <X size={14} />
                      Remove file
                    </button>
                  </div>
                ) : (
                  <div>
                    <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-surface-hover">
                      <Upload size={27} strokeWidth={1.7} />
                    </div>

                    <h3 className="mb-2 text-base font-semibold">
                      Drag and drop your file here
                    </h3>

                    <p className="mb-5 text-sm text-muted-foreground">
                      or browse your computer to select a document
                    </p>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="btn-gradient inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-all hover:brightness-110"
                    >
                      <Upload size={16} />
                      Browse Files
                    </button>

                    <input
                      ref={fileInputRef}
                      type="file"
                      onChange={handleFileSelect}
                      className="hidden"
                      accept=".pdf,.docx,.xlsx,.txt,.png,.jpg,.jpeg,.tiff"
                    />

                    <p className="mt-6 text-xs text-muted-foreground">
                      PDF, DOCX, XLSX, TXT, PNG, JPG, JPEG, TIFF
                    </p>

                    <p className="mt-1 text-xs text-muted-foreground">
                      Maximum file size: 20 MB
                    </p>
                  </div>
                )}
              </div>

              {/* Custom entities */}
              <div className="mt-8">
                <label
                  htmlFor="custom-entities"
                  className="mb-2 block text-sm font-semibold"
                >
                  Custom Entities
                  <span className="ml-2 font-normal text-muted-foreground">
                    (Optional)
                  </span>
                </label>

                <p className="mb-3 text-sm text-muted-foreground">
                  Specify additional information you want the system to
                  identify and extract from your document.
                </p>

                <input
                  id="custom-entities"
                  type="text"
                  value={customEntities}
                  onChange={(e) => setCustomEntities(e.target.value)}
                  disabled={uploading}
                  className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition-all placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/10 disabled:opacity-60"
                  placeholder="e.g. Invoice number, contract ID, vessel name"
                />

                <p className="mt-2 text-xs text-muted-foreground">
                  Separate multiple entity types using commas.
                </p>
              </div>

              {/* Error */}
              {error && (
                <div className="mt-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900/50 dark:bg-red-950/30">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />

                  <p className="text-sm text-red-600 dark:text-red-400">
                    {error}
                  </p>
                </div>
              )}

              {/* Actions */}
              <div className="mt-8 flex flex-col gap-3 border-t border-border pt-6 sm:flex-row">

                <button
                  type="button"
                  onClick={handleUpload}
                  disabled={!file || uploading}
                  className="btn-gradient flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold shadow-sm transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {uploading ? (
                    <>
                      <LoaderCircle size={17} className="animate-spin" />
                      Processing Document...
                    </>
                  ) : (
                    <>
                      <Upload size={17} />
                      Upload & Process
                    </>
                  )}
                </button>

                <Link
                  to="/documents"
                  className="flex items-center justify-center rounded-xl border border-border px-6 py-3 text-sm font-medium transition-colors hover:bg-surface-hover"
                >
                  Cancel
                </Link>
              </div>

              {uploading && (
                <p className="mt-4 text-center text-xs text-muted-foreground">
                  Please wait while your document is being uploaded and processed.
                </p>
              )}

            </div>

            {/* Information */}
            <div className="mt-6 flex items-start gap-3 rounded-xl border border-border bg-surface-hover/50 p-4">
              <FileText size={18} className="mt-0.5 shrink-0 text-muted-foreground" />

              <div>
                <p className="text-sm font-medium">
                  What happens after uploading?
                </p>

                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  Your document is processed for text extraction,
                  automated entity recognition, categorization and
                  semantic indexing.
                </p>
              </div>
            </div>

          </div>
        </main>
      </div>
    </div>
  );
};

export default UploadPage;
