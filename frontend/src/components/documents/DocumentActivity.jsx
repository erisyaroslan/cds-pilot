import { Download, Eye, FileText, History } from 'lucide-react';
import { ACTION_LABELS, fullDateTime, timeAgo, viewerName } from '../../lib/access';

const ACTION_ICONS = { viewed: Eye, opened: FileText, downloaded: Download };

/** Who has recently viewed or opened a document (each person's latest access). */
const DocumentActivity = ({ entries = [], user }) => (
  <section className="rounded-2xl border border-border bg-surface shadow-sm">
    <div className="flex items-center gap-2.5 border-b border-border px-6 py-4">
      <span className="tone-tile flex h-8 w-8 items-center justify-center rounded-lg">
        <History size={15} />
      </span>
      <div>
        <h2 className="text-sm font-semibold">Recent activity</h2>
        <p className="text-xs text-muted-foreground">Who last viewed or opened this document</p>
      </div>
    </div>

    {entries.length === 0 ? (
      <p className="px-6 py-8 text-center text-sm text-muted-foreground">Nobody has viewed this document yet.</p>
    ) : (
      <ul className="divide-y divide-border">
        {entries.map((entry) => {
          const Icon = ACTION_ICONS[entry.action] || Eye;
          const name = viewerName(entry, user);
          return (
            <li key={entry.uid} className="flex items-center gap-3 px-6 py-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-hover text-xs font-semibold">
                {name === 'You' ? (user?.name?.charAt(0) || 'Y').toUpperCase() : name.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{name}</p>
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Icon size={12} /> {ACTION_LABELS[entry.action] || 'Accessed'}
                </p>
              </div>
              <time className="shrink-0 text-xs text-muted-foreground" dateTime={entry.at} title={fullDateTime(entry.at)}>
                {timeAgo(entry.at)}
              </time>
            </li>
          );
        })}
      </ul>
    )}
  </section>
);

export default DocumentActivity;
