import { useEffect, useRef, useState } from 'react';
import { Building2, Check, Link2, LoaderCircle, Search, UserPlus, X } from 'lucide-react';
import Modal from '../Modal';
import apiClient from '../../lib/api';
import { timeAgo } from '../../lib/access';
import { ROLE_LABELS, personColor } from '../../lib/workspace';

const errorText = (err, fallback) => {
  const detail = err.response?.data?.detail;
  return typeof detail === 'string' ? detail : fallback;
};



const selectClass =
  'h-8 cursor-pointer rounded-lg border border-border bg-surface px-2 text-xs font-medium text-foreground outline-none focus:border-muted-foreground/60';

const Avatar = ({ uid, name, size = 'h-8 w-8' }) => (
  <span
    className={`${size} flex shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white`}
    style={{ background: personColor(uid) }}
    aria-hidden="true"
  >
    {(name || '?').charAt(0).toUpperCase()}
  </span>
);

const PersonText = ({ person }) => (
  <div className="min-w-0 flex-1">
    <p className="truncate text-sm font-medium text-foreground">{person.name || 'Unknown'}</p>
    <p className="truncate text-xs text-muted-foreground">
      {[person.email, person.department_name].filter(Boolean).join(' · ')}
    </p>
  </div>
);

/** Pick people from any department, matched by name or email. */
const PeoplePicker = ({ docId, selected, onAdd }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return undefined;
    const timer = setTimeout(() => {
      setSearching(true);
      apiClient
        .get(`/workspace/${docId}/people`, { params: { q } })
        .then((res) => setResults(res.data))
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [query, docId]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => boxRef.current && !boxRef.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const chosen = new Set(selected.map((p) => p.uid));
  const showList = open && query.trim().length >= 2;

  return (
    <div ref={boxRef} className="relative flex-1">
      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
      <input
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          if (e.target.value.trim().length < 2) setResults([]);
        }}
        onFocus={() => setOpen(true)}
        placeholder="Add people by name or email"
        aria-label="Add people by name or email"
        className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-sm outline-none transition-all placeholder:text-muted-foreground/70 focus:border-muted-foreground/60 focus:ring-4 focus:ring-primary/5"
      />
      {showList && (
        <ul className="animate-fade-in absolute left-0 right-0 top-full z-10 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-border bg-surface p-1.5 shadow-xl" role="listbox">
          {searching && results.length === 0 ? (
            <li className="flex items-center gap-2 px-3 py-2.5 text-sm text-muted-foreground">
              <LoaderCircle size={14} className="animate-spin" /> Searching…
            </li>
          ) : results.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-muted-foreground">No one matches “{query.trim()}”.</li>
          ) : (
            results.map((p) => {
              const blocked = p.access === 'department';
              const has = p.access === 'edit' || p.access === 'view';
              const picked = chosen.has(p.uid);
              return (
                <li key={p.uid}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={picked}
                    disabled={blocked || picked}
                    onClick={() => {
                      onAdd(p);
                      setQuery('');
                      setResults([]);
                      setOpen(false);
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-surface-hover disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent"
                  >
                    <Avatar uid={p.uid} name={p.name} />
                    <PersonText person={p} />
                    {blocked && <span className="shrink-0 text-xs text-muted-foreground">Has access (same department)</span>}
                    {has && !picked && <span className="shrink-0 text-xs text-muted-foreground">Already has access · {ROLE_LABELS[p.access].toLowerCase()}</span>}
                    {picked && <Check size={15} className="shrink-0 text-emerald-600" />}
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
};

/** SharePoint-style "Share" dialog: give people in other departments view or edit access. */
const ShareModal = ({ docId, title, onClose, onChanged }) => {
  const [access, setAccess] = useState(null);
  const [selected, setSelected] = useState([]);
  const [role, setRole] = useState('edit');
  const [approveRoles, setApproveRoles] = useState({});
  const [busy, setBusy] = useState(null); // what is saving: 'share' or a uid
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    apiClient
      .get(`/workspace/${docId}/access`)
      .then((res) => setAccess(res.data))
      .catch((err) => setError(errorText(err, 'Could not load who has access.')));
  }, [docId]);

  const run = async (key, request) => {
    setBusy(key);
    setError(null);
    try {
      const res = await request();
      setAccess(res.data);
      onChanged?.(res.data);
      return true;
    } catch (err) {
      setError(errorText(err, 'Could not save the change. Please try again.'));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const share = async () => {
    const ok = await run('share', () => apiClient.post(`/workspace/${docId}/access`, { uids: selected.map((p) => p.uid), role }));
    if (ok) setSelected([]);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/workspace/${docId}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy the link. Copy it from the address bar instead.');
    }
  };

  const dept = access?.department_name || 'your department';

  return (
    <Modal title={`Share “${title || 'Untitled document'}”`} description={`Everyone in ${dept} already has full access. Give people in other departments permission to view or edit.`} onClose={onClose}>
      <div className="-mx-6 max-h-[65vh] space-y-6 overflow-y-auto px-6">
        {/* Add people */}
        <div>
          <div className="flex gap-2">
            <PeoplePicker docId={docId} selected={selected} onAdd={(p) => setSelected((list) => [...list, p])} />
            <label className="sr-only" htmlFor="share-role">
              Permission
            </label>
            <select id="share-role" value={role} onChange={(e) => setRole(e.target.value)} className={`${selectClass} h-10 rounded-xl`}>
              <option value="edit">Can edit</option>
              <option value="view">Can view</option>
            </select>
          </div>
          {selected.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {selected.map((p) => (
                <span key={p.uid} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-hover/60 py-1 pl-1 pr-2 text-xs font-medium">
                  <Avatar uid={p.uid} name={p.name} size="h-5 w-5 text-[10px]" />
                  {p.name}
                  <span className="text-muted-foreground">· {p.department_name}</span>
                  <button
                    type="button"
                    onClick={() => setSelected((list) => list.filter((x) => x.uid !== p.uid))}
                    className="ml-0.5 rounded text-muted-foreground hover:text-foreground"
                    aria-label={`Remove ${p.name}`}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
              <button type="button" onClick={share} disabled={busy === 'share'} className="btn btn-primary ml-auto">
                {busy === 'share' ? <LoaderCircle size={15} className="animate-spin" /> : <UserPlus size={15} />}
                Share
              </button>
            </div>
          )}
        </div>

        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

        {access === null && !error && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle size={14} className="animate-spin" /> Loading who has access…
          </p>
        )}

        {/* Requests */}
        {access?.requests.length > 0 && (
          <section aria-labelledby="share-requests">
            <h3 id="share-requests" className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
              Access requests ({access.requests.length})
            </h3>
            <ul className="space-y-2">
              {access.requests.map((r) => {
                const pick = approveRoles[r.uid] || r.role;
                return (
                  <li key={r.uid} className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900/50 dark:bg-amber-950/20">
                    <div className="flex items-center gap-3">
                      <Avatar uid={r.uid} name={r.name} />
                      <PersonText person={r} />
                      <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(r.at)}</span>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Asks to <span className="font-medium text-foreground">{r.role === 'edit' ? 'edit' : 'view'}</span>
                      {r.message && <> · “{r.message}”</>}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
                      <select
                        value={pick}
                        onChange={(e) => setApproveRoles((m) => ({ ...m, [r.uid]: e.target.value }))}
                        className={selectClass}
                        aria-label={`Permission for ${r.name}`}
                      >
                        <option value="edit">Can edit</option>
                        <option value="view">Can view</option>
                      </select>
                      <button
                        type="button"
                        disabled={busy === r.uid}
                        onClick={() => run(r.uid, () => apiClient.delete(`/workspace/${docId}/requests/${r.uid}`))}
                        className="btn btn-secondary h-8 px-3 py-0 text-xs"
                      >
                        Decline
                      </button>
                      <button
                        type="button"
                        disabled={busy === r.uid}
                        onClick={() => run(r.uid, () => apiClient.post(`/workspace/${docId}/requests/${r.uid}/approve`, { role: pick }))}
                        className="btn btn-primary h-8 px-3 py-0 text-xs"
                      >
                        {busy === r.uid ? <LoaderCircle size={13} className="animate-spin" /> : <Check size={13} />}
                        Approve
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Who has access */}
        {access && (
          <section aria-labelledby="share-people">
            <h3 id="share-people" className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              People with access
            </h3>
            <ul className="divide-y divide-border rounded-xl border border-border">
              <li className="flex items-center gap-3 px-3 py-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-hover text-muted-foreground">
                  <Building2 size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">Everyone in {dept}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    Owners · can edit, share and file{access.created_by_name ? ` · started by ${access.created_by_name}` : ''}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-medium text-muted-foreground">Full access</span>
              </li>
              {access.people.map((p) => (
                <li key={p.uid} className="flex items-center gap-3 px-3 py-2.5">
                  <Avatar uid={p.uid} name={p.name} />
                  <div className="min-w-0 flex-1">
                    <PersonText person={p} />
                    {p.added_by_name && (
                      <p className="truncate text-[11px] text-muted-foreground/80">
                        Added by {p.added_by_name}
                        {p.added_at && ` · ${timeAgo(p.added_at)}`}
                      </p>
                    )}
                  </div>
                  {busy === p.uid && <LoaderCircle size={14} className="animate-spin text-muted-foreground" />}
                  <select
                    value={p.role}
                    disabled={busy === p.uid}
                    onChange={(e) => {
                      const next = e.target.value;
                      run(p.uid, () =>
                        next === 'remove'
                          ? apiClient.delete(`/workspace/${docId}/access/${p.uid}`)
                          : apiClient.patch(`/workspace/${docId}/access/${p.uid}`, { role: next })
                      );
                    }}
                    className={selectClass}
                    aria-label={`Permission for ${p.name}`}
                  >
                    <option value="edit">Can edit</option>
                    <option value="view">Can view</option>
                    <option value="remove">Remove access</option>
                  </select>
                </li>
              ))}
            </ul>
            {access.people.length === 0 && (
              <p className="mt-2 text-xs text-muted-foreground">No one outside {dept} has access yet.</p>
            )}
          </section>
        )}
      </div>

      <div className="mt-6 flex items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-xs text-muted-foreground">Only people with access can open the link.</p>
        <button type="button" onClick={copyLink} className="btn btn-secondary">
          {copied ? <Check size={15} className="text-emerald-600" /> : <Link2 size={15} />}
          {copied ? 'Link copied' : 'Copy link'}
        </button>
      </div>
    </Modal>
  );
};

export default ShareModal;
