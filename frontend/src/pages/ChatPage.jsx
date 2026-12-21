import { Fragment, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  BookOpen,
  Bot,
  Download,
  ExternalLink,
  Eye,
  History,
  LoaderCircle,
  MessageSquare,
  MessagesSquare,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import AppLayout from '../components/layout/AppLayout';
import PageHeader from '../components/layout/PageHeader';
import Modal from '../components/Modal';
import FileBadge from '../components/documents/FileBadge';
import SourceViewer from '../components/chat/SourceViewer';
import { canPreview, openDocument } from '../lib/openDocument';
import { FEATURE_TONES } from '../lib/tones';

const SUGGESTIONS = [
  'What documents are available in my department?',
  'Summarise the main points of the latest invoice.',
  'List the important dates mentioned in the documents.',
];

const percent = (score) => {
  const value = Number(score);
  return Number.isFinite(value) ? `${Math.round(value * 100)}%` : '—';
};

/** Inline **bold** support. */
const renderInline = (text) =>
  text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={i} className="font-semibold">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    )
  );

/** Minimal formatting for answers: paragraphs, bullet and numbered lists, bold. */
const FormattedText = ({ text }) => {
  const blocks = [];
  let list = null;
  text.split('\n').forEach((line) => {
    const bullet = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (bullet) {
      if (!list) {
        list = { ordered: /^\s*\d/.test(line), items: [] };
        blocks.push(list);
      }
      list.items.push(bullet[1]);
    } else {
      list = null;
      if (line.trim()) blocks.push(line);
    }
  });

  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {blocks.map((block, i) => {
        if (typeof block === 'string') return <p key={i}>{renderInline(block)}</p>;
        const List = block.ordered ? 'ol' : 'ul';
        return (
          <List key={i} className={`space-y-1 pl-5 ${block.ordered ? 'list-decimal' : 'list-disc'}`}>
            {block.items.map((item, j) => (
              <li key={j}>{renderInline(item)}</li>
            ))}
          </List>
        );
      })}
    </div>
  );
};

const RefNumber = ({ n }) =>
  n != null && (
    <span className="flex h-4 min-w-4 shrink-0 items-center justify-center rounded bg-foreground px-1 text-[10px] font-bold text-background">
      {n}
    </span>
  );

/** Sources are retrieved passages; group them per document (refs 1 and 3 may be the same file). */
const groupSources = (sources = []) => {
  const groups = [];
  sources.forEach((source) => {
    let group = groups.find((g) => g.doc_id === source.doc_id);
    if (!group) {
      group = { doc_id: source.doc_id, filename: source.filename, score: source.score, cited: false, refs: [] };
      groups.push(group);
    }
    group.refs.push(source.ref);
    group.score = Math.max(group.score ?? 0, source.score ?? 0);
    if (source.cited !== false) group.cited = true;
  });
  // Documents the answer actually cites first.
  return groups.sort((a, b) => Number(b.cited) - Number(a.cited));
};

const SourceDocuments = ({ sources, onView }) => {
  const [openingId, setOpeningId] = useState(null);
  const [error, setError] = useState(null);
  const groups = groupSources(sources);

  const handleOpen = async (group) => {
    setOpeningId(group.doc_id);
    setError(null);
    try {
      await openDocument(group.doc_id, group.filename);
    } catch (err) {
      setError(err.message);
    } finally {
      setOpeningId(null);
    }
  };

  return (
    <div className="mt-2.5 overflow-hidden rounded-xl border border-border bg-surface">
      <p className="flex items-center gap-1.5 border-b border-border px-3 py-2 text-xs font-medium text-muted-foreground">
        <BookOpen size={12} /> Source documents
        <span className="ml-auto text-[11px] font-normal">Click to view</span>
      </p>
      <ul className="divide-y divide-border">
        {groups.map((group) => (
          <li key={group.doc_id} className={`group flex items-center gap-2 pr-2 ${group.cited ? '' : 'opacity-60'}`}>
            <button
              type="button"
              onClick={() => onView(group)}
              className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-surface-hover/50"
              title={group.cited ? 'View this document' : 'Retrieved but not cited in the answer'}
            >
              <FileBadge filename={group.filename} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  {group.refs.map((ref) => (
                    <RefNumber key={ref} n={ref} />
                  ))}
                  <span className="truncate text-[13px] font-medium group-hover:underline">
                    {group.filename || 'Untitled document'}
                  </span>
                </span>
                <span className="mt-0.5 block text-[11px] text-muted-foreground">
                  {percent(group.score)} match{group.cited ? '' : ' · not cited'}
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => onView(group)}
              className="btn-icon h-8 w-8"
              title="View here"
              aria-label={`View ${group.filename}`}
            >
              <Eye size={15} />
            </button>
            <button
              type="button"
              onClick={() => handleOpen(group)}
              disabled={openingId === group.doc_id}
              className="btn-icon h-8 w-8"
              title={canPreview(group.filename) ? 'Open in new tab' : 'Download'}
              aria-label={`${canPreview(group.filename) ? 'Open' : 'Download'} ${group.filename}`}
            >
              {openingId === group.doc_id ? (
                <LoaderCircle size={15} className="animate-spin" />
              ) : canPreview(group.filename) ? (
                <ExternalLink size={15} />
              ) : (
                <Download size={15} />
              )}
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p className="flex items-center gap-2 border-t border-border px-3 py-2 text-xs text-red-600 dark:text-red-400">
          <AlertCircle size={13} /> {error}
        </p>
      )}
    </div>
  );
};

/* ---------- History ---------- */

const DAY = 24 * 60 * 60 * 1000;

const groupLabel = (iso) => {
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return 'Older';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (time >= today.getTime()) return 'Today';
  if (time >= today.getTime() - DAY) return 'Yesterday';
  if (time >= today.getTime() - 7 * DAY) return 'Previous 7 days';
  if (time >= today.getTime() - 30 * DAY) return 'Previous 30 days';
  return 'Older';
};

const timeLabel = (iso) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return groupLabel(iso) === 'Today' || groupLabel(iso) === 'Yesterday'
    ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString([], { day: 'numeric', month: 'short' });
};

const HistoryItem = ({ conversation, active, disabled, opening, onOpen, onDelete }) => {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  const handleDelete = async () => {
    setDeleting(true);
    setFailed(false);
    try {
      await onDelete(conversation.id);
    } catch {
      setFailed(true);
      setDeleting(false);
      setConfirming(false);
    }
  };

  if (confirming) {
    return (
      <li className="rounded-xl border border-red-200 bg-red-50 p-2.5 dark:border-red-900/50 dark:bg-red-950/30">
        <p className="truncate px-0.5 text-xs font-medium">Delete this conversation?</p>
        <div className="mt-2 flex gap-1.5">
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-2 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
          >
            {deleting && <LoaderCircle size={12} className="animate-spin" />} Delete
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            disabled={deleting}
            className="flex-1 rounded-lg border border-border bg-surface px-2 py-1.5 text-xs font-medium transition-colors hover:bg-surface-hover"
          >
            Cancel
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className="group relative">
      <button
        type="button"
        onClick={() => onOpen(conversation.id)}
        disabled={disabled && !active}
        title={disabled && !active ? 'Wait for the current answer to finish' : conversation.title}
        aria-current={active ? 'true' : undefined}
        className={`flex w-full items-start gap-2.5 rounded-xl py-2 pl-2.5 pr-9 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
          active ? 'bg-surface-hover text-foreground' : 'text-muted-foreground hover:bg-surface-hover/60 hover:text-foreground'
        }`}
      >
        {opening ? (
          <LoaderCircle size={15} className="mt-0.5 shrink-0 animate-spin" />
        ) : (
          <MessageSquare size={15} className="mt-0.5 shrink-0" />
        )}
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[13px] ${active ? 'font-semibold' : 'font-medium'}`}>
            {conversation.title || 'Untitled conversation'}
          </span>
          <span className="block text-[11px] text-muted-foreground">
            {failed ? (
              <span className="text-red-600 dark:text-red-400">Could not delete</span>
            ) : (
              <>
                {timeLabel(conversation.updated_at)}
                {conversation.message_count > 2 && ` · ${conversation.message_count / 2} questions`}
              </>
            )}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground opacity-0 transition-all hover:bg-surface hover:text-red-600 focus:opacity-100 group-hover:opacity-100"
        aria-label={`Delete conversation: ${conversation.title}`}
        title="Delete"
      >
        <Trash2 size={14} />
      </button>
    </li>
  );
};

const HistoryList = ({ onPicked }) => {
  const {
    conversations,
    historyError,
    activeId,
    openingId,
    loading,
    newConversation,
    openConversation,
    deleteConversation,
  } = useChat();

  const groups = [];
  (conversations || []).forEach((c) => {
    const label = groupLabel(c.updated_at);
    const group = groups.find((g) => g.label === label);
    if (group) group.items.push(c);
    else groups.push({ label, items: [c] });
  });

  return (
    <div className="flex h-full flex-col">
      <div className="p-3">
        <button
          type="button"
          onClick={() => {
            newConversation();
            onPicked?.();
          }}
          disabled={loading}
          className="btn btn-secondary w-full disabled:cursor-not-allowed disabled:opacity-50"
          title={loading ? 'Wait for the current answer to finish' : undefined}
        >
          <Plus size={16} /> New conversation
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-3">
        {conversations === null ? (
          <ul className="space-y-2 px-1 pt-2" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="animate-pulse space-y-1.5 py-1.5">
                <div className="h-3 w-4/5 rounded bg-surface-hover" />
                <div className="h-2.5 w-1/3 rounded bg-surface-hover" />
              </li>
            ))}
          </ul>
        ) : historyError && conversations.length === 0 ? (
          <p className="flex items-center gap-2 px-2 py-4 text-xs text-red-600 dark:text-red-400">
            <AlertCircle size={14} /> {historyError}
          </p>
        ) : conversations.length === 0 ? (
          <div className="px-3 py-10 text-center">
            <div className={`${FEATURE_TONES.chat} tone-tile mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl`}>
              <MessagesSquare size={18} />
            </div>
            <p className="text-sm font-medium">No conversations yet</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">Your questions and answers will be saved here.</p>
          </div>
        ) : (
          groups.map((group) => (
            <div key={group.label} className="mb-3 last:mb-0">
              <p className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((c) => (
                  <HistoryItem
                    key={c.id}
                    conversation={c}
                    active={c.id === activeId}
                    disabled={loading}
                    opening={openingId === c.id}
                    onOpen={async (id) => {
                      await openConversation(id);
                      onPicked?.();
                    }}
                    onDelete={deleteConversation}
                  />
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

/* ---------- Page ---------- */

const ChatPage = () => {
  const { user } = useAuth();
  const { messages, loading, error, question, setQuestion, ask, openingId } = useChat();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [viewing, setViewing] = useState(null); // source document shown in the side panel
  const endRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    // Jump (rather than glide) while text streams in, so scrolling keeps up.
    endRef.current?.scrollIntoView({ behavior: loading ? 'auto' : 'smooth', block: 'end' });
  }, [messages, loading]);

  useEffect(() => {
    if (!loading) inputRef.current?.focus();
  }, [loading]);

  const initial = user?.name?.charAt(0)?.toUpperCase() || 'U';

  return (
    <AppLayout>
      <PageHeader
        title="AI assistant"
        description="Ask questions in plain language. Answers come from your department's documents."
        actions={
          <button type="button" onClick={() => setHistoryOpen(true)} className="btn btn-secondary lg:hidden">
            <History size={15} />
            History
          </button>
        }
      />

      <div className="flex h-[calc(100vh-15rem)] min-h-[520px] gap-6">
        {/* Chat history */}
        <aside className="hidden w-72 shrink-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm lg:flex">
          <div className="flex items-center gap-2 border-b border-border px-5 py-4">
            <History size={16} className="text-muted-foreground" />
            <h2 className="text-sm font-semibold">History</h2>
          </div>
          <div className="min-h-0 flex-1">
            <HistoryList />
          </div>
        </aside>

        {/* Conversation */}
        <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
          <div className="relative flex-1 overflow-y-auto px-5 py-6 sm:px-8">
            {openingId && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface/70 backdrop-blur-[1px]">
                <span className="flex items-center gap-2 text-sm text-muted-foreground">
                  <LoaderCircle size={16} className="animate-spin" /> Opening conversation…
                </span>
              </div>
            )}

            {messages.length === 0 ? (
              <div className="mx-auto flex h-full max-w-xl flex-col items-center justify-center text-center">
                <div className={`${FEATURE_TONES.chat} tone-tile mb-4 flex h-14 w-14 items-center justify-center rounded-2xl`}>
                  <Sparkles size={24} />
                </div>
                <h2 className="text-lg font-semibold">How can I help?</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  I search your department’s documents and answer with references you can open.
                </p>
                <div className="mt-6 grid w-full gap-2">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => ask(suggestion)}
                      className="group flex items-center gap-3 rounded-xl border border-border px-4 py-3 text-left text-sm transition-colors hover:border-muted-foreground/40 hover:bg-surface-hover/60"
                    >
                      <MessageSquare size={15} className="shrink-0 text-muted-foreground" />
                      <span className="flex-1">{suggestion}</span>
                      <ArrowUp size={14} className="rotate-45 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-3xl space-y-6">
                {messages.map((msg, index) =>
                  msg.role === 'assistant' && msg.streaming && !msg.content ? (
                    <div key={index} className="flex gap-3">
                      <div className={`${FEATURE_TONES.chat} tone-tile flex h-8 w-8 shrink-0 items-center justify-center rounded-full`}>
                        <Bot size={16} />
                      </div>
                      <div className="flex items-center gap-2 rounded-2xl rounded-tl-sm border border-border bg-background px-4 py-3 text-sm text-muted-foreground">
                        <LoaderCircle size={15} className="animate-spin" />
                        Reading your documents…
                      </div>
                    </div>
                  ) : msg.role === 'user' ? (
                    <div key={index} className="animate-fade-in flex justify-end gap-3">
                      <div className="max-w-[80%] rounded-2xl rounded-tr-sm bg-foreground px-4 py-3 text-sm leading-relaxed text-background">
                        <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                      </div>
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-hover text-xs font-semibold">
                        {initial}
                      </div>
                    </div>
                  ) : (
                    <div key={index} className="animate-fade-in flex gap-3">
                      <div className={`${FEATURE_TONES.chat} tone-tile flex h-8 w-8 shrink-0 items-center justify-center rounded-full`}>
                        <Bot size={16} />
                      </div>
                      <div className="min-w-0 max-w-[85%]">
                        <div className="rounded-2xl rounded-tl-sm border border-border bg-background px-4 py-3">
                          <FormattedText text={msg.content || ''} />
                          {msg.streaming && (
                            <span className="mt-1 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-muted-foreground/60 align-middle" aria-hidden="true" />
                          )}
                        </div>
                        {msg.sources?.length > 0 && !msg.streaming && (
                          <SourceDocuments sources={msg.sources} onView={setViewing} />
                        )}
                      </div>
                    </div>
                  )
                )}

                <div ref={endRef} />
              </div>
            )}
          </div>

          {error && (
            <div className="mx-5 mb-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400">
              <AlertCircle size={16} className="shrink-0" />
              {error}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(question);
            }}
            className="border-t border-border p-4"
          >
            <div className="mx-auto flex max-w-3xl items-center gap-2 rounded-2xl border border-border bg-background p-1.5 pl-4 transition-all focus-within:border-muted-foreground/60 focus-within:ring-4 focus-within:ring-primary/5">
              <input
                ref={inputRef}
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={loading ? 'Answering… you can keep browsing other pages' : 'Ask a question about your documents…'}
                aria-label="Your question"
                disabled={loading}
                className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/80 disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={loading || !question.trim()}
                className="btn btn-primary h-10 w-10 rounded-xl p-0"
                aria-label="Send"
              >
                {loading ? <LoaderCircle size={17} className="animate-spin" /> : <ArrowUp size={18} />}
              </button>
            </div>
            <p className="mx-auto mt-2 max-w-3xl px-1 text-[11px] text-muted-foreground">
              Answers are generated from your department’s documents. Check important details in the source.
            </p>
          </form>
        </section>
      </div>

      {viewing && <SourceViewer source={viewing} onClose={() => setViewing(null)} />}

      {historyOpen && (
        <Modal title="Chat history" description="Your previous conversations with the AI assistant." onClose={() => setHistoryOpen(false)}>
          <div className="-mx-3 -mb-3 h-[60vh]">
            <HistoryList onPicked={() => setHistoryOpen(false)} />
          </div>
        </Modal>
      )}
    </AppLayout>
  );
};

export default ChatPage;
