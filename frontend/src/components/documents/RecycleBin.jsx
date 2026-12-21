import { Clock, LoaderCircle, RotateCcw, Search, Trash2 } from 'lucide-react';
import FileBadge from './FileBadge';
import formatDate from '../../lib/formatDate';

/** Documents in the recycle bin, with restore and delete-forever actions. */
const RecycleBin = ({ items, filter, retentionDays, busyId, onRestore, onDeleteForever }) => {
  const term = filter.trim().toLowerCase();
  const visible = items.filter((d) => (d.filename || '').toLowerCase().includes(term));

  if (visible.length === 0) {
    return (
      <div className="flex flex-col items-center px-6 py-16 text-center">
        <div className="tone-tile mb-4 flex h-12 w-12 items-center justify-center rounded-xl">
          {term ? <Search size={22} /> : <Trash2 size={22} />}
        </div>
        <p className="text-sm font-semibold">{term ? 'No matching documents' : 'The recycle bin is empty'}</p>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          {term
            ? 'Try a different name.'
            : `Deleted documents stay here for ${retentionDays} days, so you can restore them if needed.`}
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[680px]">
        <thead>
          <tr className="border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <th className="px-5 py-3">Name</th>
            <th className="px-5 py-3">Deleted by</th>
            <th className="px-5 py-3">Deleted</th>
            <th className="px-5 py-3">Removed in</th>
            <th className="px-5 py-3 text-right">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {visible.map((doc) => {
            const soon = doc.days_left <= 3;
            const busy = busyId === doc.doc_id;
            return (
              <tr key={doc.doc_id} className="transition-colors hover:bg-surface-hover/40">
                <td className="px-5 py-3.5">
                  <div className="flex min-w-0 items-center gap-3 opacity-80">
                    <FileBadge filename={doc.filename} />
                    <div className="min-w-0">
                      <p className="max-w-[300px] truncate text-sm font-medium">{doc.filename || 'Untitled document'}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {doc.folder ? `From ${doc.folder}` : 'Unfiled'}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-5 py-3.5 text-sm text-muted-foreground">{doc.deleted_by_name || '—'}</td>
                <td className="whitespace-nowrap px-5 py-3.5 text-sm text-muted-foreground">{formatDate(doc.deleted_at)}</td>
                <td className="whitespace-nowrap px-5 py-3.5">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      soon
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                        : 'bg-surface-hover text-muted-foreground'
                    }`}
                    title={`Permanently deleted on ${formatDate(doc.purge_at)}`}
                  >
                    <Clock size={12} />
                    {doc.days_left} day{doc.days_left !== 1 ? 's' : ''}
                  </span>
                </td>
                <td className="whitespace-nowrap px-5 py-3.5 text-right">
                  {doc.can_edit ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onRestore(doc)}
                        disabled={busy}
                        className="btn btn-secondary px-3 py-1.5 text-xs"
                      >
                        {busy ? <LoaderCircle size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteForever(doc)}
                        disabled={busy}
                        className="btn-icon hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                        title="Delete forever"
                        aria-label={`Delete ${doc.filename} forever`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground" title="Only the person who uploaded it can restore it">
                      Uploader can restore
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default RecycleBin;
