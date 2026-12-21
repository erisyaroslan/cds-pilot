import formatDate from './formatDate';

const toDate = (value) => {
  if (!value) return null;
  if (typeof value === 'object' && !(value instanceof Date)) {
    const seconds = value._seconds ?? value.seconds;
    return seconds ? new Date(seconds * 1000) : null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", then a date. */
export const timeAgo = (value) => {
  const date = toDate(value);
  if (!date) return '';
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return formatDate(date);
};

/** Full date and time, for tooltips. */
export const fullDateTime = (value) => {
  const date = toDate(value);
  return date ? date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';
};

export const ACTION_LABELS = {
  viewed: 'Viewed details',
  opened: 'Opened the file',
  downloaded: 'Downloaded the file',
};

/** The viewer's name, or "You" for the current user. */
export const viewerName = (access, user) => (access?.uid && access.uid === user?.uid ? 'You' : access?.name || 'Someone');
