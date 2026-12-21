import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import Placeholder from "@tiptap/extension-placeholder";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Eye,
  Download,
  FileText,
  FolderCheck,
  FolderInput,
  History,
  LoaderCircle,
  PanelRight,
  Printer,
  Share2,
  WifiOff,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import AppLayout from "../components/layout/AppLayout";
import BackButton from "../components/BackButton";
import Toolbar from "../components/workspace/Toolbar";
import FindBar from "../components/workspace/FindBar";
import SidePanel from "../components/workspace/SidePanel";
import FileModal from "../components/workspace/FileModal";
import VersionHistory from "../components/workspace/VersionHistory";
import ShareModal from "../components/workspace/ShareModal";
import RequestAccess, {
  RequestAccessForm,
} from "../components/workspace/RequestAccess";
import Modal from "../components/Modal";
import apiClient from "../lib/api";
import { timeAgo } from "../lib/access";
import {
  cleanHTML,
  countWords,
  documentExtensions,
  editingExtensions,
} from "../lib/editor/extensions";
import { PAGE, pageInfo } from "../lib/editor/pagination";
import {
  ROLE_LABELS,
  WORKSPACE_SOCKET_URL,
  contentHash,
  personColor,
} from "../lib/workspace";

const CLOSE_REASONS = {
  4401: "Your session has expired. Log in again to keep editing.",
  4403: "Your access to this document was removed. Ask its department to share it with you again.",
  4404: "This document was deleted or you no longer have access to it.",
};
const ACCESS_CHANGED = 4000; // the server changed this person's permission: reload it, then reconnect

const errorText = (err, fallback) => {
  const detail = err.response?.data?.detail;
  return typeof detail === "string" ? detail : fallback;
};

// Helpers kept outside the component because they change objects owned by libraries.
const destroyTimers = new WeakMap();

const setFreshToken = (provider) => {
  provider.params = { token: sessionStorage.getItem("auth_token") || "" };
};

const openConnection = (provider) => {
  clearTimeout(destroyTimers.get(provider));
  setFreshToken(provider);
  provider.connect();
};

const closeConnection = (provider, ydoc) => {
  provider.disconnect();
  // Destroy only if the page really closed (StrictMode re-runs effects at once).
  destroyTimers.set(
    provider,
    setTimeout(() => {
      provider.destroy();
      ydoc.destroy();
    }, 0),
  );
};

const setMode = (holder, mode) => {
  holder.current = mode;
};

const saveBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/* ---------- small pieces ---------- */

const People = ({ people }) => (
  <div
    className="flex items-center"
    aria-label={`${people.length} people editing`}
  >
    <div className="flex -space-x-2">
      {people.slice(0, 5).map((p) => (
        <span
          key={p.key}
          title={p.me ? `${p.name} (you)` : p.name}
          className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold text-white ring-2 ring-surface"
          style={{ background: p.color }}
        >
          {(p.name || "?").charAt(0).toUpperCase()}
        </span>
      ))}
    </div>
    {people.length > 5 && (
      <span className="ml-2 text-xs text-muted-foreground">
        +{people.length - 5}
      </span>
    )}
  </div>
);

const ConnectionStatus = ({ status, synced, closed }) => {
  if (closed) {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-red-600 dark:text-red-400">
        <WifiOff size={13} /> Disconnected
      </span>
    );
  }
  if (status === "connected" && synced) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span
          className="h-2 w-2 rounded-full bg-emerald-500"
          aria-hidden="true"
        />
        Live · changes save automatically
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
      <LoaderCircle size={12} className="animate-spin" />
      {synced
        ? "Reconnecting… your edits will sync when back online"
        : "Connecting…"}
    </span>
  );
};

const DownloadMenu = ({ disabled, onWord, onPrint, busy }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) =>
      ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);
  const item =
    "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-hover";
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={disabled || busy}
        className="btn btn-secondary"
        aria-expanded={open}
      >
        {busy ? (
          <LoaderCircle size={15} className="animate-spin" />
        ) : (
          <Download size={15} />
        )}
        <span className="hidden sm:inline">Download</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="animate-fade-in absolute right-0 top-full z-30 mt-1.5 w-64 rounded-xl border border-border bg-surface p-1.5 shadow-xl">
          <button
            type="button"
            className={item}
            onClick={() => {
              setOpen(false);
              onWord();
            }}
          >
            <FileText size={16} className="shrink-0 text-muted-foreground" />
            <span>
              Word document{" "}
              <span className="block text-xs text-muted-foreground">.docx</span>
            </span>
          </button>
          <button
            type="button"
            className={item}
            onClick={() => {
              setOpen(false);
              onPrint();
            }}
          >
            <Printer size={16} className="shrink-0 text-muted-foreground" />
            <span>
              PDF or print{" "}
              <span className="block text-xs text-muted-foreground">
                Choose “Save as PDF” in the print window
              </span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
};

const WordCount = ({ editor }) => {
  const counts = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      ...countWords(e.state.doc),
      ...pageInfo(e.state),
    }),
  });
  return (
    <span className="tabular-nums">
      Page {counts.page} of {counts.pages} · {counts.words.toLocaleString()}{" "}
      {counts.words === 1 ? "word" : "words"} ·{" "}
      {counts.characters.toLocaleString()} characters
    </span>
  );
};

const ZOOMS = [
  ["fit", "Fit"],
  ["0.75", "75%"],
  ["1", "100%"],
  ["1.25", "125%"],
];

/** Scale the page to the space available (like Google Docs' "Fit"), or a fixed zoom. */
const useZoom = (canvasRef) => {
  const [setting, setSetting] = useState("fit");
  const [fit, setFit] = useState(1);
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return undefined;
    const measure = () => {
      const padding = parseFloat(getComputedStyle(el).paddingLeft) * 2;
      setFit(
        Math.max(0.4, Math.min(1, (el.clientWidth - padding) / PAGE.width)),
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [canvasRef]);
  const zoom = setting === "fit" ? fit : Number(setting);
  return { zoom, fit, setting, setSetting };
};

/* ---------- the editor ---------- */

const SharedEditor = ({ docId }) => {
  const { user } = useAuth();
  const [meta, setMeta] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [noAccess, setNoAccess] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const [sharing, setSharing] = useState(
    () => searchParams.get("share") === "1",
  );
  const [askingEdit, setAskingEdit] = useState(false);
  const [status, setStatus] = useState("connecting");
  const [synced, setSynced] = useState(false);
  const [closedReason, setClosedReason] = useState(null);
  const [people, setPeople] = useState([]);
  const [title, setTitle] = useState("");
  const [editingTitle, setEditingTitle] = useState(null);
  const [currentHash, setCurrentHash] = useState(null);
  const [filing, setFiling] = useState(false);
  const [notice, setNotice] = useState(null);
  const [suggesting, setSuggesting] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [panelTab, setPanelTab] = useState("outline");
  const [panelOpen, setPanelOpen] = useState(true);
  const [composing, setComposing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const canvasRef = useRef(null);
  const {
    zoom,
    fit: fitZoom,
    setting: zoomSetting,
    setSetting: setZoomSetting,
  } = useZoom(canvasRef);

  const me = useMemo(
    () => ({
      uid: user?.uid,
      name: user?.name || "Someone",
      color: personColor(user?.uid),
    }),
    [user?.uid, user?.name],
  );

  // Suggesting mode lives in a plain holder the editor reads on each key press.
  const [modeHolder] = useState(() => ({
    current: { enabled: false, user: me },
  }));

  const { ydoc, provider } = useMemo(() => {
    const doc = new Y.Doc();
    const prov = new WebsocketProvider(WORKSPACE_SOCKET_URL, docId, doc, {
      connect: false,
    });
    return { ydoc: doc, provider: prov };
  }, [docId]);

  const loadMeta = useCallback(
    () =>
      apiClient
        .get(`/workspace/${docId}`)
        .then((res) => {
          setMeta(res.data);
          setTitle((t) => t || res.data.title);
        })
        .catch((err) => {
          if (err.response?.status === 403) setNoAccess(true);
          else setLoadError(errorText(err, "Could not open this document."));
        }),
    [docId],
  );

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    const onStatus = ({ status: s }) => setStatus(s);
    const onSync = (isSynced) => isSynced && setSynced(true);
    const onClose = (event) => {
      if (event?.code === ACCESS_CHANGED) loadMeta();
      if (CLOSE_REASONS[event?.code]) {
        setClosedReason(CLOSE_REASONS[event.code]);
        provider.disconnect();
      } else {
        setFreshToken(provider);
      }
    };
    const onPeople = () => {
      const seen = new Map();
      provider.awareness.getStates().forEach((state, clientId) => {
        const u = state.user;
        if (!u) return;
        const mine = clientId === provider.awareness.clientID;
        const key = u.uid || `c${clientId}`;
        if (!seen.has(key) || mine)
          seen.set(key, {
            key,
            name: u.name,
            color: u.color,
            me: mine || u.uid === me.uid,
          });
      });
      setPeople([...seen.values()].sort((a, b) => (a.me ? -1 : b.me ? 1 : 0)));
    };
    provider.on("status", onStatus);
    provider.on("sync", onSync);
    provider.on("connection-close", onClose);
    provider.awareness.on("change", onPeople);
    openConnection(provider);
    return () => {
      provider.off("status", onStatus);
      provider.off("sync", onSync);
      provider.off("connection-close", onClose);
      provider.awareness.off("change", onPeople);
      closeConnection(provider, ydoc);
    };
  }, [provider, ydoc, me.uid, loadMeta]);

  // Title and filing state are shared live through the document too.
  useEffect(() => {
    const shared = ydoc.getMap("meta");
    const onChange = () => {
      if (shared.get("title")) setTitle(shared.get("title"));
      const filed = shared.get("filed");
      if (filed) setMeta((m) => (m?.can_file ? { ...m, ...filed } : m)); // filed copies belong to the department
    };
    shared.observe(onChange);
    return () => shared.unobserve(onChange);
  }, [ydoc]);

  const editor = useEditor(
    {
      extensions: [
        ...documentExtensions(),
        ...editingExtensions(modeHolder),
        Collaboration.configure({ document: ydoc }),
        CollaborationCaret.configure({ provider, user: me }),
        Placeholder.configure({
          placeholder:
            "Start writing… everyone with access can edit this with you.",
        }),
      ],
      editable: false, // turned on once we know this person may edit
      editorProps: {
        attributes: {
          class: "shared-editor-content",
          "aria-label": "Document content",
          spellcheck: "true",
        },
      },
    },
    [ydoc, provider],
  );

  useEffect(() => {
    setMode(modeHolder, { enabled: suggesting, user: me });
  }, [modeHolder, suggesting, me]);

  // Is the content different from the filed copy?
  useEffect(() => {
    if (!editor) return undefined;
    let timer;
    const update = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => setCurrentHash(contentHash(cleanHTML(editor))),
        500,
      );
    };
    editor.on("update", update);
    update();
    return () => {
      clearTimeout(timer);
      editor.off("update", update);
    };
  }, [editor]);

  const readOnly = Boolean(closedReason);
  const canEdit = Boolean(meta?.can_edit);
  const ready = Boolean(editor && synced && !readOnly && canEdit);
  const findReady = Boolean(editor && synced && !readOnly);

  useEffect(() => {
    if (editor && editor.isEditable !== (canEdit && !readOnly))
      editor.setEditable(canEdit && !readOnly);
  }, [editor, canEdit, readOnly]);

  const startComment = useCallback(() => {
    if (!editor || editor.state.selection.empty) {
      setNotice({
        tone: "error",
        text: "Select the text you want to comment on first.",
      });
      return;
    }
    setPanelOpen(true);
    setPanelTab("comments");
    setComposing(true);
  }, [editor]);

  // Keyboard shortcuts: Ctrl+F find, Ctrl+Alt+M comment.
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && e.key.toLowerCase() === "f" && findReady) {
        e.preventDefault();
        setFindOpen(true);
      } else if (mod && e.altKey && e.key.toLowerCase() === "m" && ready) {
        e.preventDefault();
        startComment();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [ready, findReady, startComment]);

  const saveTitle = useCallback(async () => {
    const next = (editingTitle ?? "").trim() || "Untitled document";
    setEditingTitle(null);
    if (next === title) return;
    setTitle(next);
    ydoc.getMap("meta").set("title", next);
    try {
      await apiClient.patch(`/workspace/${docId}`, { title: next });
    } catch {
      setNotice({ tone: "error", text: "Could not rename the document." });
    }
  }, [editingTitle, title, ydoc, docId]);

  const handleFiled = (result) => {
    const doc = result.document;
    const filedInfo = {
      filed: doc.filed,
      filed_at: doc.filed_at,
      filed_by_name: doc.filed_by_name,
      filed_hash: doc.filed_hash,
    };
    setMeta((m) => ({ ...m, ...filedInfo }));
    ydoc.getMap("meta").set("filed", filedInfo);
    setFiling(false);
    setNotice({
      tone: "success",
      text: result.updated
        ? "Filed copy updated."
        : `Filed${result.folder ? ` in ${result.folder}` : ""}.`,
      docId: result.doc_id,
    });
  };

  const downloadWord = async () => {
    setDownloading(true);
    try {
      const res = await apiClient.post(
        `/workspace/${docId}/export`,
        { html: cleanHTML(editor) },
        { responseType: "blob", timeout: 0 },
      );
      const name =
        (title || "").replace(/[\\/:*?"<>|]/g, "").trim() ||
        "Untitled document";
      saveBlob(res.data, `${name}.docx`);
    } catch {
      setNotice({
        tone: "error",
        text: "Could not create the Word file. Please try again.",
      });
    } finally {
      setDownloading(false);
    }
  };

  const print = () => {
    const previous = document.title;
    document.title = title || "Untitled document"; // becomes the PDF's file name
    window.print();
    document.title = previous;
  };

  const closeShare = () => {
    setSharing(false);
    if (searchParams.get("share")) setSearchParams({}, { replace: true });
  };

  if (noAccess) return <RequestAccess docId={docId} />;

  if (loadError) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <AlertCircle size={28} className="mx-auto mb-3 text-red-500" />
        <h1 className="text-base font-semibold">{loadError}</h1>
        <Link to="/workspace" className="btn btn-secondary mt-5">
          Back to Shared Workspace
        </Link>
      </div>
    );
  }

  const guest = meta && meta.role !== "member";
  const filed =
    meta?.can_file && meta?.filed && !meta.filed.in_recycle_bin
      ? meta.filed
      : null;
  const changedSinceFiling =
    filed && currentHash && meta?.filed_hash && currentHash !== meta.filed_hash;

  return (
    <>
      {/* Header */}
      <div className="no-print mb-4 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <BackButton fallback="/workspace" />
          <div className="min-w-0 flex-1">
            <input
              value={editingTitle ?? title}
              onFocus={() => setEditingTitle(title)}
              onChange={(e) => setEditingTitle(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              maxLength={120}
              disabled={readOnly || !canEdit}
              aria-label="Document title"
              placeholder="Untitled document"
              className="-mx-2 w-full rounded-lg bg-transparent px-2 py-0.5 text-2xl font-semibold tracking-tight outline-none transition-colors hover:bg-surface-hover/60 focus:bg-surface-hover/60"
            />
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <ConnectionStatus
                status={status}
                synced={synced}
                closed={readOnly}
              />
              {meta && (
                <span>
                  Started by {meta.created_by_name}
                  {guest && ` · ${meta.department_name}`}
                </span>
              )}
              {guest && (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-700 dark:bg-sky-950/40 dark:text-sky-300"
                  title={
                    meta.shared_by_name
                      ? `Shared with you by ${meta.shared_by_name}`
                      : undefined
                  }
                >
                  {meta.role === "view" ? (
                    <Eye size={12} />
                  ) : (
                    <Share2 size={12} />
                  )}
                  Shared with you · {ROLE_LABELS[meta.role]}
                </span>
              )}
              {guest ? null : filed ? (
                <Link
                  to={`/documents/${filed.doc_id}`}
                  className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  <FolderCheck size={13} />
                  {filed.folder
                    ? `Filed in ${filed.folder}`
                    : "Filed (no folder)"}
                  {meta.filed_at && ` · ${timeAgo(meta.filed_at)}`}
                </Link>
              ) : (
                meta && <span>Not filed yet</span>
              )}
              {changedSinceFiling && (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
                  Edited since filing
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <People people={people} />
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            disabled={!editor || !synced}
            className="btn btn-secondary"
            title="Version history"
          >
            <History size={15} />
            <span className="hidden sm:inline">History</span>
          </button>
          <DownloadMenu
            disabled={!editor || !synced}
            busy={downloading}
            onWord={downloadWord}
            onPrint={print}
          />
          {meta?.can_share && (
            <button
              type="button"
              onClick={() => setSharing(true)}
              className="btn btn-secondary relative"
              title="Share with people in other departments"
            >
              <Share2 size={15} />
              <span className="hidden sm:inline">Share</span>
              {meta.request_count > 0 && (
                <span
                  className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1 text-[11px] font-bold text-white ring-2 ring-surface"
                  aria-label={`${meta.request_count} access requests`}
                >
                  {meta.request_count}
                </span>
              )}
            </button>
          )}
          {meta?.can_file && (
            <button
              type="button"
              onClick={() => setFiling(true)}
              disabled={!ready}
              className="btn btn-primary"
            >
              <FolderInput size={16} />
              {filed ? "Update filed copy" : "File to folder"}
            </button>
          )}
        </div>
      </div>

      {(closedReason || notice) && (
        <div
          className={`no-print animate-fade-in mb-4 flex items-center gap-3 rounded-xl border p-3.5 text-sm ${
            closedReason || notice?.tone === "error"
              ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400"
              : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"
          }`}
          role="status"
        >
          {closedReason || notice?.tone === "error" ? (
            <AlertCircle size={17} />
          ) : (
            <CheckCircle2 size={17} />
          )}
          <span className="flex-1">{closedReason || notice.text}</span>
          {!closedReason && notice?.docId && (
            <Link
              to={`/documents/${notice.docId}`}
              className="font-semibold underline-offset-4 hover:underline"
            >
              Open in Documents
            </Link>
          )}
          {!closedReason && (
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs font-medium opacity-70 hover:opacity-100"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      <div
        className={`grid grid-cols-1 gap-5 ${panelOpen ? "xl:grid-cols-[minmax(0,1fr)_20rem]" : ""}`}
      >
        {/* Document */}
        <section className="print-area min-w-0 rounded-2xl border border-border bg-surface shadow-sm">
          <div className="no-print sticky top-16 z-20 rounded-t-2xl bg-surface">
            {meta?.role === "view" && !readOnly && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-t-2xl border-b border-sky-200 bg-sky-50 px-4 py-2.5 text-sm text-sky-800 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-300">
                <Eye size={16} className="shrink-0" />
                <span className="flex-1">
                  <span className="font-semibold">View only.</span>{" "}
                  {meta.department_name} shared this with you. You can read,
                  search and download it, and see edits as they happen.
                </span>
                <button
                  type="button"
                  onClick={() => setAskingEdit(true)}
                  className="font-semibold underline-offset-4 hover:underline"
                >
                  Request edit access
                </button>
              </div>
            )}
            {editor && canEdit && (
              <Toolbar
                editor={editor}
                docId={docId}
                disabled={!ready}
                suggesting={suggesting}
                onSuggestingChange={setSuggesting}
                onComment={startComment}
                onFind={() => setFindOpen(true)}
                onError={(text) => setNotice({ tone: "error", text })}
              />
            )}
            {findOpen && editor && (
              <FindBar
                editor={editor}
                suggesting={suggesting}
                user={me}
                readOnly={!ready}
                onClose={() => setFindOpen(false)}
              />
            )}
            {suggesting && (
              <p className="border-b border-emerald-200 bg-emerald-50 px-4 py-1.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                You are suggesting: your edits show in colour until someone
                accepts or rejects them in the Suggestions panel.
              </p>
            )}
          </div>
          <div
            ref={canvasRef}
            className="doc-canvas relative overflow-x-auto bg-background px-3 py-6 sm:px-6 sm:py-8"
          >
            {!synced && !readOnly && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/80 text-sm text-muted-foreground">
                <LoaderCircle size={16} className="mr-2 animate-spin" /> Opening
                document…
              </div>
            )}
            <div className="doc-page mx-auto" style={{ zoom }}>
              <EditorContent
                editor={editor}
                className={`shared-editor ${readOnly ? "pointer-events-none opacity-70" : ""}`}
              />
            </div>
          </div>
          <div className="no-print flex items-center justify-between gap-3 rounded-b-2xl border-t border-border px-4 py-2 text-xs text-muted-foreground">
            {editor ? <WordCount editor={editor} /> : <span />}
            <span className="ml-auto" />
            <label className="sr-only" htmlFor="zoom">
              Zoom
            </label>
            <select
              id="zoom"
              value={zoomSetting}
              onChange={(e) => setZoomSetting(e.target.value)}
              className="h-7 cursor-pointer rounded-md border border-border bg-surface px-1.5 text-xs font-medium text-foreground outline-none"
              title="Zoom"
            >
              {ZOOMS.map(([value, label]) => (
                <option key={value} value={value}>
                  {value === "fit"
                    ? `${label} (${Math.round(fitZoom * 100)}%)`
                    : label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setPanelOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium hover:bg-surface-hover hover:text-foreground"
              aria-pressed={panelOpen}
            >
              <PanelRight size={14} />
              {panelOpen
                ? "Hide side panel"
                : "Show outline, comments & suggestions"}
            </button>
          </div>
        </section>

        {panelOpen && editor && (
          <div className="no-print min-w-0">
            <SidePanel
              editor={editor}
              ydoc={ydoc}
              user={me}
              tab={panelTab}
              onTab={setPanelTab}
              composing={composing}
              onComposeDone={() => setComposing(false)}
              readOnly={!ready}
            />
          </div>
        )}
      </div>

      {filing && editor && (
        <FileModal
          docId={docId}
          editor={editor}
          filed={Boolean(filed)}
          currentFolder={filed?.folder}
          onFiled={handleFiled}
          onClose={() => setFiling(false)}
        />
      )}

      {sharing && meta?.can_share && (
        <ShareModal
          docId={docId}
          title={title}
          onClose={closeShare}
          onChanged={(access) =>
            setMeta((m) => ({
              ...m,
              shared_count: access.people.length,
              request_count: access.requests.length,
            }))
          }
        />
      )}

      {askingEdit && (
        <Modal
          title="Request edit access"
          description={`Ask ${meta?.department_name || "the owning department"} to let you edit this document.`}
          onClose={() => setAskingEdit(false)}
        >
          <RequestAccessForm docId={docId} fixedRole="edit" />
        </Modal>
      )}

      {historyOpen && editor && (
        <VersionHistory
          docId={docId}
          editor={editor}
          ydoc={ydoc}
          readOnly={!ready}
          onClose={() => setHistoryOpen(false)}
          onRestored={() => {
            setHistoryOpen(false);
            setNotice({
              tone: "success",
              text: "Version restored for everyone. Use Undo if you change your mind.",
            });
          }}
        />
      )}
    </>
  );
};

const WorkspaceEditorPage = () => {
  const { docId } = useParams();
  return (
    <AppLayout>
      <SharedEditor key={docId} docId={docId} />
    </AppLayout>
  );
};

export default WorkspaceEditorPage;
