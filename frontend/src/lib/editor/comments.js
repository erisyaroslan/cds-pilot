import { useSyncExternalStore } from 'react';
import * as Y from 'yjs';

/*
 * Comment threads live in the shared Yjs document (so they sync live and are
 * saved with it). The commented text carries a "comment" mark with the thread id.
 *   comments        id -> { id, authorId, author, color, text, quote, createdAt, resolved, resolvedBy }
 *   commentReplies  id -> Y.Array of { id, authorId, author, color, text, createdAt }
 */

const newId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const maps = (ydoc) => ({ comments: ydoc.getMap('comments'), replies: ydoc.getMap('commentReplies') });

const read = (ydoc) => {
  const { comments, replies } = maps(ydoc);
  const out = [];
  comments.forEach((value, id) => {
    const thread = replies.get(id);
    out.push({ ...value, id, replies: thread ? thread.toArray() : [] });
  });
  return out.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
};

// One store per document, so every component reading comments shares a snapshot.
const stores = new WeakMap();

const commentsStore = (ydoc) => {
  if (!stores.has(ydoc)) {
    const state = { snapshot: read(ydoc) };
    const { comments, replies } = maps(ydoc);
    stores.set(ydoc, {
      subscribe(listener) {
        const onChange = () => {
          state.snapshot = read(ydoc);
          listener();
        };
        comments.observeDeep(onChange);
        replies.observeDeep(onChange);
        return () => {
          comments.unobserveDeep(onChange);
          replies.unobserveDeep(onChange);
        };
      },
      get: () => state.snapshot,
    });
  }
  return stores.get(ydoc);
};

/** Live list of comment threads. */
export const useComments = (ydoc) => {
  const store = commentsStore(ydoc);
  return useSyncExternalStore(store.subscribe, store.get);
};

/** Attach a new comment to the selected text. Returns its id, or null with no selection. */
export const addComment = (editor, ydoc, user, text) => {
  const { from, to, empty } = editor.state.selection;
  if (empty || !text.trim()) return null;
  const id = newId();
  const quote = editor.state.doc.textBetween(from, to, ' ', ' ').slice(0, 200);
  ydoc.transact(() => {
    maps(ydoc).comments.set(id, {
      authorId: user.uid,
      author: user.name,
      color: user.color,
      text: text.trim(),
      quote,
      createdAt: new Date().toISOString(),
      resolved: false,
    });
    maps(ydoc).replies.set(id, new Y.Array());
  });
  editor.chain().setMark('comment', { id }).setTextSelection(to).run();
  return id;
};

export const replyToComment = (ydoc, id, user, text) => {
  if (!text.trim()) return;
  const { replies } = maps(ydoc);
  ydoc.transact(() => {
    if (!replies.get(id)) replies.set(id, new Y.Array());
    replies.get(id).push([
      { id: newId(), authorId: user.uid, author: user.name, color: user.color, text: text.trim(), createdAt: new Date().toISOString() },
    ]);
  });
};

/** Ranges of the text a comment is attached to. */
export const commentRanges = (doc, id) => {
  const ranges = [];
  doc.descendants((node, pos) => {
    if (!node.isInline) return true;
    if (node.marks.some((m) => m.type.name === 'comment' && m.attrs.id === id)) {
      const last = ranges[ranges.length - 1];
      if (last && last.to === pos) last.to = pos + node.nodeSize;
      else ranges.push({ from: pos, to: pos + node.nodeSize });
    }
    return false;
  });
  return ranges;
};

const removeHighlight = (editor, id) => {
  const { state } = editor;
  const type = state.schema.marks.comment;
  const tr = state.tr;
  commentRanges(state.doc, id).forEach(({ from, to }) => tr.removeMark(from, to, type.create({ id })));
  if (tr.docChanged) editor.view.dispatch(tr);
};

/** Mark a thread resolved and remove its highlight (it stays listed under "Resolved"). */
export const resolveComment = (editor, ydoc, id, user) => {
  const { comments } = maps(ydoc);
  const current = comments.get(id);
  if (!current) return;
  comments.set(id, { ...current, resolved: true, resolvedBy: user.name });
  removeHighlight(editor, id);
};

export const reopenComment = (ydoc, id) => {
  const { comments } = maps(ydoc);
  const current = comments.get(id);
  if (current) comments.set(id, { ...current, resolved: false, resolvedBy: null });
};

export const deleteComment = (editor, ydoc, id) => {
  ydoc.transact(() => {
    maps(ydoc).comments.delete(id);
    maps(ydoc).replies.delete(id);
  });
  removeHighlight(editor, id);
};

/** Remove highlights whose thread no longer exists (e.g. after restoring an old version). */
export const removeOrphanHighlights = (editor, ydoc) => {
  const known = maps(ydoc).comments;
  const { state } = editor;
  const tr = state.tr;
  state.doc.descendants((node, pos) => {
    if (!node.isInline) return true;
    node.marks
      .filter((m) => m.type.name === 'comment' && !known.has(m.attrs.id))
      .forEach((m) => tr.removeMark(pos, pos + node.nodeSize, m));
    return false;
  });
  if (tr.docChanged) editor.view.dispatch(tr);
};
