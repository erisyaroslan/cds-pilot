import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, LoaderCircle, Lock, RefreshCw, Send } from 'lucide-react';
import apiClient from '../../lib/api';
import { timeAgo } from '../../lib/access';

const errorText = (err, fallback) => {
  const detail = err.response?.data?.detail;
  return typeof detail === 'string' ? detail : fallback;
};

/** Ask the owning department for access (or for edit access, when the person can only view). */
export const RequestAccessForm = ({ docId, fixedRole, onSent }) => {
  const [status, setStatus] = useState(null); // {pending, role, at} once loaded
  const [role, setRole] = useState(fixedRole || 'edit');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    apiClient
      .get(`/workspace/${docId}/request`)
      .then((res) => setStatus(res.data))
      .catch(() => setStatus({ pending: false }));
  }, [docId]);

  const send = async (e) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const res = await apiClient.post(`/workspace/${docId}/request`, { role, message });
      setStatus(res.data);
      onSent?.();
    } catch (err) {
      setError(errorText(err, 'Could not send your request. Please try again.'));
    } finally {
      setSending(false);
    }
  };

  if (status === null) {
    return (
      <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle size={14} className="animate-spin" /> Checking…
      </p>
    );
  }

  if (status.pending && (!fixedRole || status.role === fixedRole)) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-left text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
        <p className="flex items-center gap-2 font-semibold">
          <CheckCircle2 size={16} /> Request sent{status.at ? ` ${timeAgo(status.at)}` : ''}
        </p>
        <p className="mt-1 text-emerald-700/90 dark:text-emerald-300/80">
          You asked to {status.role === 'edit' ? 'edit' : 'view'} this document. You will be able to{' '}
          {status.role === 'edit' ? 'edit' : 'open'} it as soon as someone in the owning department approves.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={send} className="space-y-3 text-left">
      {!fixedRole && (
        <div>
          <label htmlFor="req-role" className="mb-1.5 block text-sm font-medium">
            Access you need
          </label>
          <select
            id="req-role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="h-10 w-full cursor-pointer rounded-xl border border-border bg-surface px-3 text-sm outline-none focus:border-muted-foreground/60"
          >
            <option value="edit">Edit: write in the document with them</option>
            <option value="view">View: read it only</option>
          </select>
        </div>
      )}
      <div>
        <label htmlFor="req-message" className="mb-1.5 block text-sm font-medium">
          Message <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <textarea
          id="req-message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={300}
          rows={3}
          placeholder="Tell them why you need access"
          className="w-full resize-none rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none transition-all placeholder:text-muted-foreground/70 focus:border-muted-foreground/60 focus:ring-4 focus:ring-primary/5"
        />
      </div>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <button type="submit" disabled={sending} className="btn btn-primary w-full justify-center">
        {sending ? <LoaderCircle size={15} className="animate-spin" /> : <Send size={15} />}
        {fixedRole === 'edit' ? 'Request edit access' : 'Request access'}
      </button>
    </form>
  );
};

/** Shown instead of the editor when someone opens a link they have no access to. */
const RequestAccess = ({ docId }) => (
  <div className="mx-auto max-w-md py-12 text-center">
    <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-surface-hover text-muted-foreground">
      <Lock size={22} />
    </div>
    <h1 className="text-lg font-semibold tracking-tight">You need permission</h1>
    <p className="mt-1.5 text-sm text-muted-foreground">
      This shared document belongs to another department. Ask them for access, and you can open it once they approve.
    </p>
    <div className="mt-6 rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <RequestAccessForm docId={docId} />
    </div>
    <div className="mt-5 flex justify-center gap-2">
      <button type="button" onClick={() => window.location.reload()} className="btn btn-secondary">
        <RefreshCw size={15} />
        Check again
      </button>
      <Link to="/workspace" className="btn btn-secondary">
        Back to Shared Workspace
      </Link>
    </div>
  </div>
);

export default RequestAccess;
