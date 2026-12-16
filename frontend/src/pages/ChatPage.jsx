import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUp,
  BookOpen,
  Bot,
  LoaderCircle,
  MessageSquare,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AppLayout from '../components/layout/AppLayout';
import PageHeader from '../components/layout/PageHeader';
import FileBadge from '../components/documents/FileBadge';
import apiClient from '../lib/api';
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

const SourceChip = ({ source }) => (
  <Link
    to={`/documents/${source.doc_id}`}
    title={source.cited === false ? 'Retrieved but not cited in the answer' : undefined}
    className={`inline-flex max-w-full items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs transition-colors hover:border-muted-foreground/40 hover:bg-surface-hover ${
      source.cited === false ? 'opacity-60' : ''
    }`}
  >
    <RefNumber n={source.ref} />
    <span className="truncate font-medium">{source.filename || 'Untitled document'}</span>
    <span className="shrink-0 text-muted-foreground">{percent(source.score)}</span>
  </Link>
);

const ChatPage = () => {
  const { user } = useAuth();
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const endRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading]);

  const ask = async (text) => {
    const userMessage = text.trim();
    if (!userMessage || loading) return;

    setQuestion('');
    setError(null);
    setMessages((prev) => [...prev, { role: 'user', content: userMessage }]);
    setLoading(true);

    try {
      const res = await apiClient.post('/chat', { question: userMessage, k: 5 });
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: res.data.answer, sources: res.data.sources || [] },
      ]);
    } catch (err) {
      setError(err.response?.data?.detail || 'The assistant could not answer. Please try again.');
      setMessages((prev) => prev.slice(0, -1)); // give the question back to retry
      setQuestion(userMessage);
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  };

  const resetConversation = () => {
    setMessages([]);
    setError(null);
    setQuestion('');
    inputRef.current?.focus();
  };

  const latestSources = [...messages].reverse().find((m) => m.sources?.length)?.sources || [];
  const initial = user?.name?.charAt(0)?.toUpperCase() || 'U';

  return (
    <AppLayout>
      <PageHeader
        title="AI assistant"
        description="Ask questions in plain language. Answers come from your department's documents."
        actions={
          messages.length > 0 && (
            <button type="button" onClick={resetConversation} className="btn btn-secondary">
              <RotateCcw size={15} />
              New conversation
            </button>
          )
        }
      />

      <div className="flex h-[calc(100vh-15rem)] min-h-[520px] gap-6">
        {/* Conversation */}
        <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
          <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-8">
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
                  msg.role === 'user' ? (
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
                        </div>
                        {msg.sources?.length > 0 && (
                          <div className="mt-2.5">
                            <p className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                              <BookOpen size={12} /> Sources
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {msg.sources.map((source, i) => (
                                <SourceChip key={`${source.doc_id}-${i}`} source={source} />
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                )}

                {loading && (
                  <div className="flex gap-3">
                    <div className={`${FEATURE_TONES.chat} tone-tile flex h-8 w-8 shrink-0 items-center justify-center rounded-full`}>
                      <Bot size={16} />
                    </div>
                    <div className="flex items-center gap-2 rounded-2xl rounded-tl-sm border border-border bg-background px-4 py-3 text-sm text-muted-foreground">
                      <LoaderCircle size={15} className="animate-spin" />
                      Reading your documents…
                    </div>
                  </div>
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
                placeholder="Ask a question about your documents…"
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

        {/* Sources of the latest answer */}
        <aside className="hidden w-80 shrink-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm xl:flex">
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-sm font-semibold">Sources</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Documents used for the latest answer</p>
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            {latestSources.length === 0 ? (
              <div className="px-4 py-12 text-center">
                <div className={`${FEATURE_TONES.documents} tone-tile mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl`}>
                  <BookOpen size={19} />
                </div>
                <p className="text-sm font-medium">No sources yet</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  Ask a question and the documents behind the answer will appear here.
                </p>
              </div>
            ) : (
              <ul className="space-y-2">
                {latestSources.map((source, i) => (
                  <li key={`${source.doc_id}-${i}`}>
                    <Link
                      to={`/documents/${source.doc_id}`}
                      className="block rounded-xl border border-border p-3 transition-colors hover:border-muted-foreground/40 hover:bg-surface-hover/50"
                    >
                      <div className="flex items-start gap-3">
                        <FileBadge filename={source.filename} />
                        <div className="min-w-0">
                          <p className="flex items-start gap-1.5 break-words text-xs font-semibold leading-5">
                            <span className="pt-0.5"><RefNumber n={source.ref} /></span>
                            {source.filename || 'Untitled document'}
                          </p>
                          <p className="text-[11px] text-muted-foreground">{percent(source.score)} match</p>
                        </div>
                      </div>
                      {source.excerpt && (
                        <p className="mt-2.5 line-clamp-4 border-t border-border pt-2.5 text-xs leading-5 text-muted-foreground">
                          {source.excerpt}
                        </p>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </AppLayout>
  );
};

export default ChatPage;
