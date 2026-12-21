import { useEffect, useRef, useState } from 'react';
import { useEditorState } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import { Check, CheckCheck, ChevronDown, ListTree, MessageSquare, PenLine, RotateCcw, Trash2, X } from 'lucide-react';
import { timeAgo, fullDateTime } from '../../lib/access';
import {
  addComment,
  commentRanges,
  deleteComment,
  reopenComment,
  replyToComment,
  resolveComment,
  useComments,
} from '../../lib/editor/comments';
import { acceptSuggestion, collectSuggestions, rejectSuggestion } from '../../lib/editor/suggesting';

/* ---------- shared bits ---------- */

const Avatar = ({ name, color, size = 'h-7 w-7' }) => (
  <span
    className={`${size} flex shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white`}
    style={{ background: color || '#6b7280' }}
    aria-hidden="true"
  >
    {(name || '?').charAt(0).toUpperCase()}
  </span>
);

const selectRange = (editor, from, to) => {
  const { doc } = editor.state;
  const tr = editor.state.tr.setSelection(TextSelection.create(doc, Math.min(from, doc.content.size), Math.min(to, doc.content.size)));
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
};

const textareaClass =
  'w-full resize-none rounded-lg border border-border bg-surface px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground/70 focus:border-muted-foreground/60';

const Empty = ({ icon: Icon, title, text }) => (
  <div className="flex flex-col items-center px-4 py-10 text-center">
    <Icon size={20} className="mb-2 text-muted-foreground" />
    <p className="text-sm font-medium">{title}</p>
    <p className="mt-1 text-xs text-muted-foreground">{text}</p>
  </div>
);

/* ---------- Outline ---------- */

const Outline = ({ editor }) => {
  const headings = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const out = [];
      e.state.doc.descendants((node, pos) => {
        if (node.type.name === 'heading') {
          out.push({ level: node.attrs.level, text: node.textContent.trim(), pos });
          return false;
        }
        return node.type.name !== 'paragraph';
      });
      return out;
    },
  });

  if (!headings.length) {
    return <Empty icon={ListTree} title="No headings yet" text="Headings you add (Heading 1–3) appear here so you can jump between sections." />;
  }
  return (
    <nav aria-label="Document outline" className="p-2">
      {headings.map((h, i) => (
        <button
          key={`${h.pos}-${i}`}
          type="button"
          onClick={() => selectRange(editor, h.pos + 1, h.pos + 1)}
          className={`block w-full truncate rounded-lg py-1.5 pr-2 text-left text-sm transition-colors hover:bg-surface-hover ${
            h.level === 1 ? 'pl-2 font-semibold' : h.level === 2 ? 'pl-5' : 'pl-8 text-muted-foreground'
          }`}
        >
          {h.text || <span className="italic text-muted-foreground">Untitled heading</span>}
        </button>
      ))}
    </nav>
  );
};

/* ---------- Comments ---------- */

const ReplyForm = ({ onSubmit }) => {
  const [text, setText] = useState('');
  const submit = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSubmit(text);
    setText('');
  };
  return (
    <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="mt-2.5 flex flex-col gap-1.5">
      <textarea
        rows={1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && submit(e)}
        placeholder="Reply…"
        className={textareaClass}
      />
      {text.trim() && (
        <div className="flex justify-end">
          <button type="submit" className="btn btn-primary h-7 px-3 py-0 text-xs">
            Reply
          </button>
        </div>
      )}
    </form>
  );
};

const CommentCard = ({ thread, anchored, active, user, onSelect, onResolve, onReopen, onDelete, onReply }) => {
  const ref = useRef(null);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [active]);
  return (
    <article
      ref={ref}
      onClick={onSelect}
      className={`cursor-pointer rounded-xl border bg-surface p-3 transition-shadow ${
        active ? 'border-amber-300 shadow-md ring-2 ring-amber-200/60 dark:border-amber-700 dark:ring-amber-900/40' : 'border-border hover:shadow-sm'
      } ${thread.resolved ? 'opacity-75' : ''}`}
    >
      <header className="flex items-start gap-2">
        <Avatar name={thread.author} color={thread.color} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{thread.authorId === user.uid ? 'You' : thread.author}</p>
          <p className="text-[11px] text-muted-foreground" title={fullDateTime(thread.createdAt)}>
            {timeAgo(thread.createdAt)}
          </p>
        </div>
        <div className="flex shrink-0" onClick={(e) => e.stopPropagation()}>
          {thread.resolved ? (
            <button type="button" onClick={onReopen} className="btn-icon h-7 w-7" title="Re-open" aria-label="Re-open comment">
              <RotateCcw size={14} />
            </button>
          ) : (
            <button
              type="button"
              onClick={onResolve}
              className="btn-icon h-7 w-7 hover:text-emerald-600"
              title="Resolve"
              aria-label="Resolve comment"
            >
              <Check size={15} />
            </button>
          )}
          {thread.authorId === user.uid && (
            <button
              type="button"
              onClick={onDelete}
              className="btn-icon h-7 w-7 hover:text-red-600"
              title="Delete comment"
              aria-label="Delete comment"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </header>
      {thread.quote && (
        <p className={`mt-2 border-l-2 pl-2 text-xs ${anchored ? 'border-amber-300 text-muted-foreground' : 'border-border italic text-muted-foreground/80'}`}>
          {anchored || thread.resolved ? `“${thread.quote}”` : `“${thread.quote}” (text no longer in the document)`}
        </p>
      )}
      <p className="mt-2 whitespace-pre-wrap text-sm">{thread.text}</p>
      {thread.replies.map((r) => (
        <div key={r.id} className="mt-2.5 border-t border-border pt-2.5">
          <div className="flex items-center gap-2">
            <Avatar name={r.author} color={r.color} size="h-5 w-5" />
            <span className="text-xs font-semibold">{r.authorId === user.uid ? 'You' : r.author}</span>
            <span className="text-[11px] text-muted-foreground" title={fullDateTime(r.createdAt)}>
              {timeAgo(r.createdAt)}
            </span>
          </div>
          <p className="mt-1 whitespace-pre-wrap pl-7 text-sm">{r.text}</p>
        </div>
      ))}
      {thread.resolved ? (
        <p className="mt-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">Resolved by {thread.resolvedBy || 'someone'}</p>
      ) : (
        (active || thread.replies.length > 0) && <ReplyForm onSubmit={onReply} />
      )}
    </article>
  );
};

const Comments = ({ editor, ydoc, user, composing, onComposeDone, readOnly }) => {
  const threads = useComments(ydoc);
  const [showResolved, setShowResolved] = useState(false);
  const [draft, setDraft] = useState('');
  const view = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const first = {};
      e.state.doc.descendants((node, pos) => {
        if (!node.isInline) return true;
        node.marks.forEach((m) => {
          if (m.type.name === 'comment' && first[m.attrs.id] == null) first[m.attrs.id] = pos;
        });
        return false;
      });
      const { $from } = e.state.selection;
      const at = [...$from.marks(), ...(($from.nodeAfter && $from.nodeAfter.marks) || [])];
      const active = at.find((m) => m.type.name === 'comment')?.attrs.id || null;
      const { from, to, empty } = e.state.selection;
      return { first, active, quote: empty ? '' : e.state.doc.textBetween(from, to, ' ').slice(0, 140) };
    },
  });

  const open = threads.filter((t) => !t.resolved).sort((a, b) => (view.first[a.id] ?? 1e9) - (view.first[b.id] ?? 1e9));
  const resolved = threads.filter((t) => t.resolved).reverse();

  const submit = (e) => {
    e.preventDefault();
    if (addComment(editor, ydoc, user, draft)) {
      setDraft('');
      onComposeDone();
    }
  };

  const card = (t) => (
    <CommentCard
      key={t.id}
      thread={t}
      user={user}
      anchored={view.first[t.id] != null}
      active={view.active === t.id}
      onSelect={() => {
        const ranges = commentRanges(editor.state.doc, t.id);
        if (ranges.length) selectRange(editor, ranges[0].from, ranges[ranges.length - 1].to);
      }}
      onResolve={() => resolveComment(editor, ydoc, t.id, user)}
      onReopen={() => reopenComment(ydoc, t.id)}
      onDelete={() => deleteComment(editor, ydoc, t.id)}
      onReply={(text) => replyToComment(ydoc, t.id, user, text)}
    />
  );

  return (
    <div className="space-y-2.5 p-3">
      {composing && !readOnly && (
        <form onSubmit={submit} className="rounded-xl border border-amber-300 bg-surface p-3 shadow-md dark:border-amber-700">
          <div className="mb-2 flex items-center gap-2">
            <Avatar name={user.name} color={user.color} />
            <span className="text-sm font-semibold">{user.name}</span>
          </div>
          {view.quote ? (
            <p className="mb-2 border-l-2 border-amber-300 pl-2 text-xs text-muted-foreground">“{view.quote}”</p>
          ) : (
            <p className="mb-2 text-xs text-amber-700 dark:text-amber-400">Select the text you want to comment on.</p>
          )}
          <textarea
            autoFocus
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(e);
              if (e.key === 'Escape') onComposeDone();
            }}
            placeholder="Add a comment…"
            className={textareaClass}
          />
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" onClick={onComposeDone} className="btn btn-secondary h-8 px-3 py-0 text-xs">
              Cancel
            </button>
            <button type="submit" disabled={!draft.trim() || !view.quote} className="btn btn-primary h-8 px-3 py-0 text-xs">
              Comment
            </button>
          </div>
        </form>
      )}
      {!open.length && !composing && (
        <Empty icon={MessageSquare} title="No open comments" text="Select text and press the comment button in the toolbar to start a discussion." />
      )}
      {open.map(card)}
      {resolved.length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowResolved((s) => !s)}
            className="flex w-full items-center gap-1.5 rounded-lg px-1 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            <ChevronDown size={14} className={`transition-transform ${showResolved ? '' : '-rotate-90'}`} />
            Resolved ({resolved.length})
          </button>
          {showResolved && <div className="mt-2 space-y-2.5">{resolved.map(card)}</div>}
        </div>
      )}
    </div>
  );
};

/* ---------- Suggestions ---------- */

const clip = (text, n = 80) => (text.length > n ? `${text.slice(0, n)}…` : text);

const Suggestions = ({ editor, user, readOnly }) => {
  const groups = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      collectSuggestions(e.state.doc).map(({ ranges, ...g }) => ({ ...g, start: ranges[0]?.from, end: ranges[ranges.length - 1]?.to })),
  });

  const all = (accept) => {
    // resolve from the end so earlier positions stay valid
    [...groups].reverse().forEach((g) => (accept ? acceptSuggestion(editor, g.id) : rejectSuggestion(editor, g.id)));
  };

  if (!groups.length) {
    return (
      <Empty
        icon={PenLine}
        title="No suggestions"
        text="Switch the mode at the right of the toolbar to Suggesting: your edits then wait for others to accept or reject them."
      />
    );
  }
  return (
    <div className="space-y-2.5 p-3">
      {!readOnly && (
        <div className="flex gap-2">
          <button type="button" onClick={() => all(true)} className="btn btn-secondary h-8 flex-1 px-2 py-0 text-xs">
            <CheckCheck size={14} /> Accept all
          </button>
          <button type="button" onClick={() => all(false)} className="btn btn-secondary h-8 flex-1 px-2 py-0 text-xs">
            <X size={14} /> Reject all
          </button>
        </div>
      )}
      {groups.map((g) => (
        <article
          key={g.id}
          onClick={() => g.start != null && selectRange(editor, g.start, g.end)}
          className="cursor-pointer rounded-xl border border-border bg-surface p-3 transition-shadow hover:shadow-sm"
        >
          <header className="flex items-start gap-2">
            <Avatar name={g.author} color={g.color} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{g.authorId === user.uid ? 'You' : g.author}</p>
              <p className="text-[11px] text-muted-foreground" title={fullDateTime(g.at)}>
                {timeAgo(g.at)}
              </p>
            </div>
            {!readOnly && (
              <div className="flex shrink-0" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => acceptSuggestion(editor, g.id)}
                  className="btn-icon h-7 w-7 hover:text-emerald-600"
                  title="Accept"
                  aria-label="Accept suggestion"
                >
                  <Check size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => rejectSuggestion(editor, g.id)}
                  className="btn-icon h-7 w-7 hover:text-red-600"
                  title="Reject"
                  aria-label="Reject suggestion"
                >
                  <X size={15} />
                </button>
              </div>
            )}
          </header>
          <p className="mt-2 text-sm">
            {g.inserted && g.deleted ? (
              <>
                Replace <del className="text-red-600 dark:text-red-400">{clip(g.deleted)}</del> with{' '}
                <ins className="text-emerald-700 no-underline dark:text-emerald-400">{clip(g.inserted)}</ins>
              </>
            ) : g.inserted ? (
              <>
                Add <ins className="text-emerald-700 no-underline dark:text-emerald-400">“{clip(g.inserted)}”</ins>
              </>
            ) : (
              <>
                Delete <del className="text-red-600 dark:text-red-400">“{clip(g.deleted)}”</del>
              </>
            )}
          </p>
        </article>
      ))}
    </div>
  );
};

/* ---------- Panel ---------- */

const SidePanel = ({ editor, ydoc, user, tab, onTab, composing, onComposeDone, readOnly }) => {
  const counts = useEditorState({
    editor,
    selector: ({ editor: e }) => ({ suggestions: collectSuggestions(e.state.doc).length }),
  });
  const threads = useComments(ydoc);
  const openComments = threads.filter((t) => !t.resolved).length;
  const tabs = [
    ['outline', 'Outline', null],
    ['comments', 'Comments', openComments],
    ['suggestions', 'Suggestions', counts.suggestions],
  ];
  return (
    <aside className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)]">
      <div role="tablist" aria-label="Document panels" className="flex shrink-0 gap-1 border-b border-border p-1.5">
        {tabs.map(([id, label, count]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => onTab(id)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
              tab === id ? 'bg-surface-hover text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {label}
            {count > 0 && (
              <span className="rounded-full bg-foreground px-1.5 py-px text-[10px] font-semibold text-background">{count}</span>
            )}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'outline' && <Outline editor={editor} />}
        {tab === 'comments' && (
          <Comments editor={editor} ydoc={ydoc} user={user} composing={composing} onComposeDone={onComposeDone} readOnly={readOnly} />
        )}
        {tab === 'suggestions' && <Suggestions editor={editor} user={user} readOnly={readOnly} />}
      </div>
    </aside>
  );
};

export default SidePanel;
