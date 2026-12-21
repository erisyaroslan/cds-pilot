import { Link } from 'react-router-dom';
import { FilePlus2, Trash } from 'lucide-react';
import { fullDateTime, timeAgo } from '../../lib/access';
import { ACTIVITY_TYPES } from '../../lib/activityTypes';

// Actions whose document still exists afterwards, so its name can link to it.
const LINKABLE = ['uploaded', 'filed', 'restored', 'custom_extracted', 'custom_removed', 'workspace_filed'];

const Strong = ({ children }) => <span className="font-medium text-foreground">{children}</span>;

/** "uploaded Invoice.pdf", "filed Invoice.pdf into Finance", … */
const Description = ({ item }) => {
  const file = item.doc_id && LINKABLE.includes(item.action) ? (
    <Link to={`/documents/${item.doc_id}`} className="font-medium text-foreground underline-offset-4 hover:underline">
      {item.filename || 'a document'}
    </Link>
  ) : (
    <Strong>{item.filename || 'a document'}</Strong>
  );
  const labels = (item.labels || []).join(', ');

  switch (item.action) {
    case 'uploaded':
      return <>uploaded {file}</>;
    case 'filed':
      return item.previous_folder ? (
        <>moved {file} from <Strong>{item.previous_folder}</Strong> to <Strong>{item.folder}</Strong></>
      ) : (
        <>filed {file} into <Strong>{item.folder}</Strong></>
      );
    case 'moved_to_bin':
      return <>moved {file} to the recycle bin</>;
    case 'restored':
      return item.folder ? <>restored {file} to <Strong>{item.folder}</Strong></> : <>restored {file}</>;
    case 'deleted_forever':
      return <>permanently deleted {file}</>;
    case 'auto_deleted':
      return <>permanently removed {file} after 30 days in the recycle bin</>;
    case 'custom_extracted':
      return <>extracted <Strong>{labels}</Strong> from {file}</>;
    case 'custom_removed':
      return <>removed <Strong>{labels}</Strong> from {file}</>;
    case 'folder_created':
      return <>created the folder <Strong>{item.folder}</Strong></>;
    case 'folder_updated':
      return item.previous_folder ? (
        <>renamed the folder <Strong>{item.previous_folder}</Strong> to <Strong>{item.folder}</Strong></>
      ) : (
        <>updated the folder <Strong>{item.folder}</Strong></>
      );
    case 'folder_deleted':
      return <>deleted the folder <Strong>{item.folder}</Strong></>;
    case 'workspace_created':
      return item.workspace_id ? (
        <>
          started the shared document{' '}
          <Link to={`/workspace/${item.workspace_id}`} className="font-medium text-foreground underline-offset-4 hover:underline">
            {item.title || 'Untitled document'}
          </Link>
        </>
      ) : (
        <>started the shared document <Strong>{item.title}</Strong></>
      );
    case 'workspace_filed': {
      const verb = item.updated ? 'updated the filed copy of' : 'filed the shared document';
      return item.folder ? <>{verb} {file} in <Strong>{item.folder}</Strong></> : <>{verb} {file}</>;
    }
    case 'workspace_deleted':
      return <>deleted the shared document <Strong>{item.title || 'Untitled document'}</Strong></>;
    case 'workspace_shared':
    case 'workspace_unshared': {
      const doc = item.workspace_id ? (
        <Link to={`/workspace/${item.workspace_id}`} className="font-medium text-foreground underline-offset-4 hover:underline">
          {item.title || 'Untitled document'}
        </Link>
      ) : (
        <Strong>{item.title || 'Untitled document'}</Strong>
      );
      const people = <Strong>{(item.people || []).join(', ') || 'someone'}</Strong>;
      if (item.action === 'workspace_unshared') {
        return item.left ? <>left the shared document {doc}</> : <>removed {people}'s access to {doc}</>;
      }
      const role = item.role === 'view' ? 'view' : 'edit';
      return item.approved ? (
        <>approved {people}'s request to {role} {doc}</>
      ) : (
        <>shared {doc} with {people} (can {role})</>
      );
    }
    default:
      return <>made a change</>;
  }
};

/** One line of department activity: who did what, and when. */
const ActivityItem = ({ item, user, compact = false }) => {
  const Icon = ACTIVITY_TYPES[item.action]?.icon || FilePlus2;
  const isMe = item.uid && item.uid === user?.uid;
  const system = !item.uid;
  const who = isMe ? 'You' : item.name;

  return (
    <li className={`flex items-start gap-3 ${compact ? 'px-5 py-3' : 'px-6 py-3.5'}`}>
      <span className="relative mr-1 shrink-0">
        <span
          className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface-hover text-[13px] font-semibold text-foreground"
          aria-hidden="true"
        >
          {system ? <Trash size={14} className="text-muted-foreground" /> : (item.name || '?').charAt(0).toUpperCase()}
        </span>
        <span className="tone-tile absolute -bottom-1.5 -right-1.5 flex h-[18px] w-[18px] items-center justify-center rounded-md ring-2 ring-surface">
          <Icon size={10} />
        </span>
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="break-words text-sm leading-5 text-muted-foreground">
          <span className="font-semibold text-foreground">{who}</span> <Description item={item} />
        </p>
        <time className="mt-0.5 block text-xs text-muted-foreground/80" dateTime={item.at} title={fullDateTime(item.at)}>
          {timeAgo(item.at)}
        </time>
      </div>
    </li>
  );
};

export default ActivityItem;
