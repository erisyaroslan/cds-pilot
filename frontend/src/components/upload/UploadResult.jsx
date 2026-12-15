import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Folder, Plus, User } from 'lucide-react';
import DocumentHeader, { StatusBadge } from '../documents/DocumentHeader';
import DocumentInsights from '../documents/DocumentInsights';

const UploadResult = ({ result, onReset }) => {
  const [folder, setFolder] = useState(null);

  return (
    <div className="space-y-6">
      <DocumentHeader
        docId={result.doc_id}
        filename={result.filename}
        badge={<StatusBadge>Processed</StatusBadge>}
        meta={
          <>
            <span className="inline-flex items-center gap-1.5">
              <User size={13} /> Uploaded by {result.uploaded_by}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Folder size={13} /> {folder || 'Not filed yet'}
            </span>
          </>
        }
      />

      <DocumentInsights
        docId={result.doc_id}
        entities={result.entities || {}}
        customRequested={result.custom_requested}
        custom={result.custom_entities || {}}
        folder={folder}
        folderSuggestion={result.folder_suggestion ?? null}
        canEdit
        onFiled={setFolder}
      />

      <div className="flex flex-col-reverse gap-3 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-surface px-5 py-2.5 text-sm font-medium transition-colors hover:bg-surface-hover"
        >
          <Plus size={16} />
          Upload another document
        </button>
        <Link
          to="/documents"
          className="btn-gradient inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold shadow-sm"
        >
          Go to Documents
          <ArrowRight size={16} />
        </Link>
      </div>
    </div>
  );
};

export default UploadResult;
