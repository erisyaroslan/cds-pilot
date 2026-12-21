import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  Eye,
  FilePen,
  FolderCheck,
  Inbox,
  LoaderCircle,
  LogOut,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import AppLayout from "../components/layout/AppLayout";
import PageHeader from "../components/layout/PageHeader";
import Modal from "../components/Modal";
import apiClient from "../lib/api";
import { fullDateTime, timeAgo } from "../lib/access";
import { FEATURE_TONES } from "../lib/tones";
import { ROLE_LABELS } from "../lib/workspace";

const inputClass =
  "w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground outline-none transition-all placeholder:text-muted-foreground/70 focus:border-muted-foreground/60 focus:ring-4 focus:ring-primary/5";

const errorText = (err, fallback) => {
  const detail = err.response?.data?.detail;
  return typeof detail === "string" ? detail : fallback;
};

const NewDocumentModal = ({ onClose }) => {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await apiClient.post("/workspace", { title });
      navigate(`/workspace/${res.data.id}`);
    } catch (err) {
      setError(
        errorText(err, "Could not create the document. Please try again."),
      );
      setSaving(false);
    }
  };

  return (
    <Modal
      title="New shared document"
      description="Everyone in your department can open it and edit it with you at the same time."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="ws-title"
            className="mb-1.5 block text-sm font-medium"
          >
            Title
          </label>
          <input
            id="ws-title"
            autoFocus
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Q3 Budget Plan"
            className={inputClass}
          />
        </div>
        {error && (
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="btn btn-primary">
            {saving ? (
              <LoaderCircle size={15} className="animate-spin" />
            ) : (
              <Plus size={15} />
            )}
            Create and open
          </button>
        </div>
      </form>
    </Modal>
  );
};

const StatusBadge = ({ doc }) => {
  if (!doc.filed || doc.filed.in_recycle_bin) {
    return (
      <span className="inline-flex items-center rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
        Not filed yet
      </span>
    );
  }
  return (
    <Link
      to={`/documents/${doc.filed.doc_id}`}
      className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 hover:underline dark:bg-emerald-950/40 dark:text-emerald-400"
      title="Open the filed copy in Documents"
    >
      <FolderCheck size={12} />
      {doc.filed.folder
        ? `Filed in ${doc.filed.folder}`
        : "Filed (unfiled folder)"}
    </Link>
  );
};

/** Sharing state of a department document: who else has access, and pending requests. */
const SharingBadges = ({ doc }) => (
  <>
    {doc.request_count > 0 && (
      <Link
        to={`/workspace/${doc.id}?share=1`}
        className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 hover:underline dark:bg-amber-950/40 dark:text-amber-400"
        title="Review access requests"
      >
        <UserPlus size={12} />
        {doc.request_count} {doc.request_count === 1 ? "request" : "requests"}
      </Link>
    )}
    {doc.shared_count > 0 && (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground"
        title="People outside your department with access"
      >
        <Share2 size={11} />
        Shared with {doc.shared_count}
      </span>
    )}
  </>
);

const TABS = [
  ["department", "Your department"],
  ["shared", "Shared with me"],
];

const WorkspacePage = () => {
  const { user } = useAuth();
  const [tab, setTab] = useState("department");
  const [shared, setShared] = useState(null);
  const [confirmLeave, setConfirmLeave] = useState(null);
  const [docs, setDocs] = useState(null); // null while loading
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(
    () =>
      Promise.all([
        apiClient.get("/workspace"),
        apiClient.get("/workspace/shared-with-me"),
      ])
        .then(([own, others]) => {
          setDocs(own.data);
          setShared(others.data);
          setError(null);
        })
        .catch((err) => {
          setDocs((d) => d || []);
          setShared((d) => d || []);
          setError(errorText(err, "Could not load shared documents."));
        }),
    [],
  );

  const handleLeave = async () => {
    setDeleting(true);
    try {
      await apiClient.delete(
        `/workspace/${confirmLeave.id}/access/${user.uid}`,
      );
      setShared((list) => list.filter((d) => d.id !== confirmLeave.id));
    } catch (err) {
      setError(errorText(err, "Could not remove the document from your list."));
    } finally {
      setConfirmLeave(null);
      setDeleting(false);
    }
  };

  useEffect(() => {
    load();
  }, [load]);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await apiClient.delete(`/workspace/${confirmDelete.id}`);
      setDocs((list) => list.filter((d) => d.id !== confirmDelete.id));
      setConfirmDelete(null);
    } catch (err) {
      setError(errorText(err, "Could not delete the document."));
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppLayout>
      <PageHeader
        title="Shared Workspace"
        description="Write documents together in real time, share them with other departments, then file them into Documents."
        actions={
          <>
            <button
              type="button"
              onClick={() => load()}
              className="btn btn-secondary"
              aria-label="Refresh"
            >
              <RefreshCw size={15} />
            </button>
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="btn btn-primary"
            >
              <Plus size={16} />
              New document
            </button>
          </>
        }
      />

      {error && (
        <div className="animate-fade-in mb-6 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400">
          <AlertCircle size={18} className="shrink-0" />
          {error}
        </div>
      )}

      <div
        className="mb-4 flex gap-1 rounded-xl border border-border bg-surface p-1 shadow-sm sm:inline-flex"
        role="tablist"
      >
        {TABS.map(([key, label]) => {
          const count = key === "shared" ? shared?.length : null;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-1.5 text-sm font-medium transition-colors sm:flex-none ${
                tab === key
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-surface-hover hover:text-foreground"
              }`}
            >
              {label}
              {count > 0 && (
                <span
                  className={`rounded-full px-1.5 text-xs ${tab === key ? "bg-background/20" : "bg-surface-hover"}`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {tab === "shared" ? (
        <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
          {shared === null ? (
            <p className="flex items-center gap-2 px-6 py-8 text-sm text-muted-foreground">
              <LoaderCircle size={15} className="animate-spin" /> Loading…
            </p>
          ) : shared.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-16 text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-surface-hover text-muted-foreground">
                <Inbox size={22} />
              </div>
              <h2 className="text-base font-semibold">
                Nothing shared with you yet
              </h2>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                When another department shares a document with you, it appears
                here. If someone sends you a link, open it to request access.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {shared.map((doc) => (
                <li
                  key={doc.id}
                  className="group flex items-center gap-4 px-6 py-4 transition-colors hover:bg-surface-hover/50"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300">
                    {doc.role === "view" ? (
                      <Eye size={18} />
                    ) : (
                      <FilePen size={18} />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/workspace/${doc.id}`}
                      className="block truncate text-sm font-semibold text-foreground underline-offset-4 hover:underline"
                    >
                      {doc.title}
                    </Link>
                    <p
                      className="mt-0.5 truncate text-xs text-muted-foreground"
                      title={fullDateTime(doc.updated_at)}
                    >
                      From {doc.department_name}
                      {doc.shared_by_name &&
                        ` · shared by ${doc.shared_by_name}`}{" "}
                      · edited {timeAgo(doc.updated_at)}
                    </p>
                  </div>
                  <span className="hidden rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground sm:inline-flex">
                    {ROLE_LABELS[doc.role]}
                  </span>
                  <Link
                    to={`/workspace/${doc.id}`}
                    className="btn btn-secondary hidden md:inline-flex"
                  >
                    Open
                  </Link>
                  <button
                    type="button"
                    onClick={() => setConfirmLeave(doc)}
                    className="btn-icon hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                    aria-label={`Remove my access to ${doc.title}`}
                    title="Remove my access"
                  >
                    <LogOut size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
          {docs === null ? (
            <ul className="divide-y divide-border" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <li
                  key={i}
                  className="flex animate-pulse items-center gap-4 px-6 py-4"
                >
                  <div className="h-10 w-10 rounded-xl bg-surface-hover" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-1/3 rounded bg-surface-hover" />
                    <div className="h-2.5 w-1/4 rounded bg-surface-hover" />
                  </div>
                </li>
              ))}
            </ul>
          ) : docs.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-16 text-center">
              <div
                className={`${FEATURE_TONES.workspace} tone-tile mb-4 flex h-12 w-12 items-center justify-center rounded-xl`}
              >
                <Users size={22} />
              </div>
              <h2 className="text-base font-semibold">
                No shared documents yet
              </h2>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                Start a document and your colleagues can write in it with you at
                the same time. File it into a folder when it is ready.
              </p>
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="btn btn-primary mt-5"
              >
                <Plus size={16} />
                New document
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {docs.map((doc) => (
                <li
                  key={doc.id}
                  className="group flex items-center gap-4 px-6 py-4 transition-colors hover:bg-surface-hover/50"
                >
                  <span
                    className={`${FEATURE_TONES.workspace} tone-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-xl`}
                  >
                    <FilePen size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/workspace/${doc.id}`}
                      className="block truncate text-sm font-semibold text-foreground underline-offset-4 hover:underline"
                    >
                      {doc.title}
                    </Link>
                    <p
                      className="mt-0.5 truncate text-xs text-muted-foreground"
                      title={fullDateTime(doc.updated_at)}
                    >
                      Edited {timeAgo(doc.updated_at)} by{" "}
                      {doc.updated_by_name || "someone"} · Started by{" "}
                      {doc.created_by_name}
                    </p>
                  </div>
                  <div className="hidden flex-wrap items-center justify-end gap-1.5 sm:flex">
                    <SharingBadges doc={doc} />
                    <StatusBadge doc={doc} />
                  </div>
                  <Link
                    to={`/workspace/${doc.id}`}
                    className="btn btn-secondary hidden md:inline-flex"
                  >
                    Open
                  </Link>
                  {doc.can_delete && (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(doc)}
                      className="btn-icon hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                      aria-label={`Delete ${doc.title}`}
                      title="Delete"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {creating && <NewDocumentModal onClose={() => setCreating(false)} />}

      {confirmLeave && (
        <Modal
          title="Remove your access?"
          description={`"${confirmLeave.title}" will disappear from your list and you will no longer be able to open it. You can request access again later.`}
          onClose={() => !deleting && setConfirmLeave(null)}
        >
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmLeave(null)}
              disabled={deleting}
              className="btn btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleLeave}
              disabled={deleting}
              className="btn bg-red-600 font-semibold text-white shadow-sm hover:bg-red-700"
            >
              {deleting ? (
                <LoaderCircle size={15} className="animate-spin" />
              ) : (
                <LogOut size={15} />
              )}
              Remove my access
            </button>
          </div>
        </Modal>
      )}

      {confirmDelete && (
        <Modal
          title="Delete shared document?"
          description={`"${confirmDelete.title}" will be deleted for everyone in your department${
            confirmDelete.shared_count ? " and everyone it was shared with" : ""
          }. ${
            confirmDelete.filed
              ? "Its filed copy stays in Documents."
              : "It has not been filed, so its content will be lost."
          }`}
          onClose={() => !deleting && setConfirmDelete(null)}
        >
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(null)}
              disabled={deleting}
              className="btn btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="btn bg-red-600 font-semibold text-white shadow-sm hover:bg-red-700"
            >
              {deleting ? (
                <LoaderCircle size={15} className="animate-spin" />
              ) : (
                <Trash2 size={15} />
              )}
              Delete
            </button>
          </div>
        </Modal>
      )}
    </AppLayout>
  );
};

export default WorkspacePage;
