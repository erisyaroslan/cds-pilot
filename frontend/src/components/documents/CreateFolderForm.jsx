import { useState } from 'react';
import { AlertCircle, FolderPlus, LoaderCircle } from 'lucide-react';
import apiClient from '../../lib/api';

const MIN_DESCRIPTION = 10; // matches the backend rule in app/categorize.py

const inputClass =
  'w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground outline-none transition-all placeholder:text-muted-foreground/70 focus:border-muted-foreground/60 focus:ring-4 focus:ring-primary/5';

/**
 * Form to create a department folder. Calls onCreated(folder) after the
 * folder is saved; the caller decides what happens next (e.g. file a document).
 */
const CreateFolderForm = ({ onCreated, onCancel, submitLabel = 'Create folder', autoFocus = true }) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [keywords, setKeywords] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const descriptionShort = description.trim().length < MIN_DESCRIPTION;
  const canSubmit = name.trim() && !descriptionShort && !saving;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiClient.post('/folders', {
        name: name.trim(),
        description: description.trim(),
        keywords: keywords.split(',').map((k) => k.trim()).filter(Boolean),
      });
      await onCreated?.(res.data);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : err.message || 'Unable to create the folder.');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="folder-name" className="mb-1.5 block text-sm font-medium">
          Folder name
        </label>
        <input
          id="folder-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
          placeholder="e.g. Finance & Invoices"
          maxLength={80}
          autoFocus={autoFocus}
        />
      </div>

      <div>
        <label htmlFor="folder-description" className="mb-1.5 block text-sm font-medium">
          Description
        </label>
        <textarea
          id="folder-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          className={`${inputClass} resize-none`}
          placeholder="What belongs here, e.g. invoices, receipts and payment records"
        />
        <p className="mt-1.5 text-xs text-muted-foreground">
          Used to recommend this folder for new documents.
          {description && descriptionShort && ` At least ${MIN_DESCRIPTION} characters.`}
        </p>
      </div>

      <div>
        <label htmlFor="folder-keywords" className="mb-1.5 block text-sm font-medium">
          Keywords <span className="font-normal text-muted-foreground">Optional</span>
        </label>
        <input
          id="folder-keywords"
          value={keywords}
          onChange={(e) => setKeywords(e.target.value)}
          className={inputClass}
          placeholder="invoice, payment, receipt"
        />
        <p className="mt-1.5 text-xs text-muted-foreground">
          Separated by commas. Documents containing them rank this folder higher.
        </p>
      </div>

      {error && (
        <p className="flex items-start gap-2 text-sm text-red-600 dark:text-red-400">
          <AlertCircle size={15} className="mt-0.5 shrink-0" /> {error}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-border px-4 py-2.5 text-sm font-medium transition-colors hover:bg-surface-hover"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={!canSubmit}
          className="btn-gradient inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold shadow-sm disabled:cursor-not-allowed disabled:opacity-40"
        >
          {saving ? <LoaderCircle size={16} className="animate-spin" /> : <FolderPlus size={16} />}
          {submitLabel}
        </button>
      </div>
    </form>
  );
};

export default CreateFolderForm;
