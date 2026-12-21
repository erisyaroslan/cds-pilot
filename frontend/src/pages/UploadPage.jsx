import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Check, ChevronRight, FolderInput, Info, ScanText, Tag, Upload, X } from 'lucide-react';
import AppLayout from '../components/layout/AppLayout';
import PageHeader from '../components/layout/PageHeader';
import UploadResult from '../components/upload/UploadResult';
import FileBadge from '../components/documents/FileBadge';
import apiClient from '../lib/api';
import { FEATURE_TONES } from '../lib/tones';

const MAX_FILE_SIZE = 20 * 1024 * 1024;

const ALLOWED_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'txt', 'png', 'jpg', 'jpeg', 'tiff'];

const formatFileSize = (bytes) =>
  bytes < 1024 * 1024
    ? `${(bytes / 1024).toFixed(1)} KB`
    : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

const parseLabels = (raw) => [
  ...new Set(raw.split(',').map((l) => l.trim()).filter(Boolean)),
];

const errorMessage = (err) => {
  const detail = err.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (detail?.message) {
    return detail.uploaded_by
      ? `${detail.message} It was uploaded by ${detail.uploaded_by} as "${detail.filename}".`
      : detail.message;
  }
  return 'Upload failed. Please try again.';
};

const Steps = ({ current }) => {
  const steps = ['Upload', 'Review'];
  return (
    <ol className="flex items-center gap-2 text-sm" aria-label="Progress">
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="flex items-center gap-2">
            {i > 0 && <ChevronRight size={14} className="text-muted-foreground/60" />}
            <span
              aria-current={active ? 'step' : undefined}
              className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold transition-colors ${
                done || active
                  ? 'bg-foreground text-background'
                  : 'border border-border text-muted-foreground'
              }`}
            >
              {done ? <Check size={12} strokeWidth={3} /> : i + 1}
            </span>
            <span className={active || done ? 'font-medium' : 'text-muted-foreground'}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
};

const ProcessingPanel = ({ file, progress }) => {
  const sending = progress < 100;
  return (
    <div className="animate-fade-in py-6" role="status" aria-live="polite">
      <div className="flex items-center gap-4">
        <FileBadge filename={file.name} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{file.name}</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {sending ? `Uploading… ${progress}%` : 'Analysing document…'}
          </p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-hover">
            {sending ? (
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300"
                style={{ width: `${progress}%` }}
              />
            ) : (
              <div className="h-full w-2/5 rounded-full bg-primary animate-indeterminate" />
            )}
          </div>
        </div>
      </div>

      <ul className="mt-8 grid gap-3 sm:grid-cols-3">
        {[
          ['Reading text', 'Scanned pages are read with OCR.'],
          ['Finding entities', 'Names, organizations, dates and your custom fields.'],
          ['Suggesting a folder', 'Matched against your department’s folders.'],
        ].map(([title, text]) => (
          <li key={title} className="rounded-xl border border-border p-4">
            <p className="text-sm font-medium">{title}</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{text}</p>
          </li>
        ))}
      </ul>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        This usually takes a few seconds. Large or scanned files can take up to a minute.
      </p>
    </div>
  );
};

const UploadPage = () => {
  const [file, setFile] = useState(null);
  const [customEntities, setCustomEntities] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const fileInputRef = useRef(null);
  const labels = parseLabels(customEntities);

  const validateFile = (selectedFile) => {
    if (!selectedFile) return;
    const extension = selectedFile.name.split('.').pop().toLowerCase();

    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      setError('This file type is not supported. Choose a PDF, Word, Excel, text or image file.');
      return;
    }
    if (selectedFile.size > MAX_FILE_SIZE) {
      setError('This file is larger than 20 MB. Choose a smaller file.');
      return;
    }
    setFile(selectedFile);
    setError(null);
  };

  const handleFileSelect = (e) => {
    validateFile(e.target.files[0]);
    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (!uploading) validateFile(e.dataTransfer.files[0]);
  };

  const handleUpload = async () => {
    if (!file || uploading) return;

    setUploading(true);
    setProgress(0);
    setError(null);

    const formData = new FormData();
    formData.append('file', file);
    if (labels.length) formData.append('custom_entities', labels.join(', '));

    try {
      const res = await apiClient.post('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (e) => {
          if (e.total) setProgress(Math.round((e.loaded / e.total) * 100));
        },
      });
      setResult(res.data);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const handleReset = () => {
    setFile(null);
    setCustomEntities('');
    setResult(null);
    setError(null);
    setProgress(0);
  };

  const removeLabel = (label) =>
    setCustomEntities(labels.filter((l) => l !== label).join(', '));

  return (
    <AppLayout>
      <PageHeader
        breadcrumbs={[{ label: 'Documents', to: '/documents' }, { label: 'Upload' }]}
        back="/documents"
        title={result ? 'Review results' : 'Upload document'}
        description={
          result
            ? 'Check what was extracted and file the document into a folder.'
            : 'Add a document to your department workspace for extraction, filing and search.'
        }
        actions={<Steps current={result ? 1 : 0} />}
      />

            {result ? (
              <div key="result" className="animate-fade-in">
                <UploadResult result={result} onReset={handleReset} />
              </div>
            ) : (
              <div key="form" className="animate-fade-in grid grid-cols-1 gap-6 lg:grid-cols-3">
                <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm md:p-8 lg:col-span-2">
                  {uploading ? (
                    <ProcessingPanel file={file} progress={progress} />
                  ) : (
                    <>
                      {/* Drop zone */}
                      <div
                        onDrop={handleDrop}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDragging(true);
                        }}
                        onDragLeave={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget)) setIsDragging(false);
                        }}
                        className={`rounded-2xl border-2 border-dashed transition-all duration-200 ${
                          isDragging
                            ? 'border-primary bg-surface-hover'
                            : file
                              ? 'border-border bg-surface-hover/40'
                              : 'border-border hover:border-muted-foreground/50 hover:bg-surface-hover/40'
                        }`}
                      >
                        {file ? (
                          <div className="flex items-center gap-4 p-5">
                            <FileBadge filename={file.name} size="lg" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold">{file.name}</p>
                              <p className="mt-0.5 text-[13px] text-muted-foreground">
                                {formatFileSize(file.size)} · Ready to upload
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
                            >
                              Replace
                            </button>
                            <button
                              type="button"
                              onClick={() => setFile(null)}
                              className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
                              aria-label="Remove file"
                              title="Remove file"
                            >
                              <X size={16} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="block w-full px-6 py-12 text-center"
                          >
                            <span className={`${FEATURE_TONES.upload} tone-tile mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl`}>
                              <Upload size={20} />
                            </span>
                            <span className="block text-sm font-semibold">
                              {isDragging ? 'Drop to add your file' : 'Click to choose a file or drag it here'}
                            </span>
                            <span className="mt-1.5 block text-[13px] text-muted-foreground">
                              PDF, DOCX, XLSX, TXT, PNG, JPG or TIFF · up to 20 MB
                            </span>
                          </button>
                        )}

                        <input
                          ref={fileInputRef}
                          type="file"
                          onChange={handleFileSelect}
                          className="hidden"
                          accept=".pdf,.docx,.xlsx,.txt,.png,.jpg,.jpeg,.tiff"
                        />
                      </div>

                      {/* Custom entities */}
                      <div className="mt-8">
                        <label htmlFor="custom-entities" className="block text-sm font-semibold">
                          Custom entities
                          <span className="ml-2 font-normal text-muted-foreground">Optional</span>
                        </label>
                        <p className="mt-1 text-[13px] text-muted-foreground">
                          Extra details to look for, separated by commas.
                        </p>

                        <input
                          id="custom-entities"
                          type="text"
                          value={customEntities}
                          onChange={(e) => setCustomEntities(e.target.value)}
                          className="mt-3 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-foreground outline-none transition-all placeholder:text-muted-foreground/70 focus:border-muted-foreground/60 focus:ring-4 focus:ring-primary/5"
                          placeholder="e.g. invoice number, contract ID, vessel name"
                        />

                        {labels.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {labels.map((label) => (
                              <span
                                key={label}
                                className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-hover/60 py-0.5 pl-2.5 pr-1 text-[13px]"
                              >
                                {label}
                                <button
                                  type="button"
                                  onClick={() => removeLabel(label)}
                                  className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-surface hover:text-foreground"
                                  aria-label={`Remove ${label}`}
                                >
                                  <X size={12} />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {error && (
                        <div className="animate-fade-in mt-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900/50 dark:bg-red-950/30">
                          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                          <p className="text-sm text-red-700 dark:text-red-400">
                            {error}
                            {error.includes('recycle bin') && (
                              <>
                                {' '}
                                <Link to="/documents?view=bin" className="font-semibold underline underline-offset-4">
                                  Open the recycle bin
                                </Link>
                              </>
                            )}
                          </p>
                        </div>
                      )}

                      {/* Actions */}
                      <div className="mt-8 flex flex-col-reverse gap-3 border-t border-border pt-6 sm:flex-row sm:justify-end">
                        <Link
                          to="/documents"
                          className="inline-flex items-center justify-center rounded-xl border border-border px-5 py-2.5 text-sm font-medium transition-colors hover:bg-surface-hover"
                        >
                          Cancel
                        </Link>
                        <button
                          type="button"
                          onClick={handleUpload}
                          disabled={!file}
                          className="btn btn-primary px-6"
                        >
                          <Upload size={16} />
                          Upload & process
                        </button>
                      </div>
                    </>
                  )}
                </section>

                <aside className="space-y-4">
                  <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
                    <h2 className="text-sm font-semibold">What happens next</h2>
                    <ol className="mt-4 space-y-4">
                      {[
                        [ScanText, 'Text is read', 'Including scanned pages and images, using OCR.'],
                        [Tag, 'Entities are extracted', 'Names, organizations, dates, contacts and your custom fields.'],
                        [FolderInput, 'A folder is suggested', 'You confirm it, choose another, or create a new one.'],
                      ].map(([Icon, title, text], i) => (
                        <li key={title} className="flex gap-3">
                          <span className="tone-tile flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
                            <Icon size={15} />
                          </span>
                          <div>
                            <p className="text-sm font-medium">
                              <span className="text-muted-foreground">{i + 1}.</span> {title}
                            </p>
                            <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{text}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                  <p className="flex items-start gap-2 px-1 text-xs leading-5 text-muted-foreground">
                    <Info size={13} className="mt-0.5 shrink-0" />
                    Documents are only visible to members of your department.
                  </p>
                </aside>
              </div>
            )}
    </AppLayout>
  );
};

export default UploadPage;
