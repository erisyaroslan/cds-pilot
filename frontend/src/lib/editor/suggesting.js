import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';

/*
 * Suggesting mode, like Google Docs. While it is on for a person:
 *  - text they type is marked as a suggested insertion (green),
 *  - text they delete is not removed but marked as a suggested deletion (red, struck through),
 *  - deleting their own (or anyone's) not-yet-accepted insertion simply removes it.
 * Anyone can then accept or reject each suggestion. Structural edits (new
 * paragraphs, lists) and formatting are applied directly.
 */

const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const markAttrs = (user, id, at) => ({
  id,
  authorId: user.uid || null,
  author: user.name || 'Someone',
  color: user.color || null,
  at: at || new Date().toISOString(),
});

const findMark = (node, type) => node?.marks?.find((m) => m.type === type) || null;

/** Mark [from, to] as a suggested deletion; really remove text that was only a suggested insertion. */
const markDeletion = (tr, from, to, user, reuse) => {
  const { schema } = tr.doc.type;
  const insertType = schema.marks.suggestInsert;
  const deleteType = schema.marks.suggestDelete;
  const remove = [];
  const mark = [];
  tr.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isInline) return true;
    const start = Math.max(from, pos);
    const end = Math.min(to, pos + node.nodeSize);
    if (end <= start) return false;
    if (findMark(node, insertType)) remove.push([start, end]);
    else if (!findMark(node, deleteType)) mark.push([start, end]);
    return false;
  });
  const attrs = reuse || markAttrs(user, newId());
  mark.forEach(([s, e]) => tr.addMark(s, e, deleteType.create(attrs)));
  remove.sort((a, b) => b[0] - a[0]).forEach(([s, e]) => tr.delete(s, e));
  return attrs;
};

/** Insert text at pos as a suggested insertion, continuing an adjacent suggestion by the same person. */
const insertSuggested = (tr, pos, text, user, idAttrs) => {
  const { schema } = tr.doc.type;
  const insertType = schema.marks.suggestInsert;
  let attrs = idAttrs;
  if (!attrs) {
    const before = findMark(tr.doc.resolve(pos).nodeBefore, insertType);
    attrs = before && before.attrs.authorId === (user.uid || null) ? before.attrs : markAttrs(user, newId());
  }
  tr.insertText(text, pos);
  tr.removeMark(pos, pos + text.length, schema.marks.suggestDelete);
  tr.addMark(pos, pos + text.length, insertType.create(attrs));
  tr.setSelection(TextSelection.create(tr.doc, pos + text.length));
  return attrs;
};

/** Replace [from, to] with text as a suggestion (used for typing over a selection and find & replace). */
export const suggestReplace = (tr, from, to, text, user) => {
  let attrs = null;
  let at = from;
  if (to > from) {
    attrs = markDeletion(tr, from, to, user);
    at = tr.mapping.map(to, 1);
  }
  if (text) insertSuggested(tr, at, text, user, attrs);
  else tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(from, -1)));
  return tr;
};

/** Backspace / Delete in suggesting mode. */
const suggestKeyDelete = (state, dispatch, user, forward) => {
  const { selection, doc, schema } = state;
  const deleteType = schema.marks.suggestDelete;
  const tr = state.tr;
  if (!selection.empty) {
    const { from, to } = selection;
    markDeletion(tr, from, to, user);
    const mapped = forward ? tr.mapping.map(to, 1) : tr.mapping.map(from, -1);
    tr.setSelection(TextSelection.create(tr.doc, Math.min(mapped, tr.doc.content.size)));
    dispatch(tr.scrollIntoView());
    return true;
  }
  let pos = selection.from;
  const $start = doc.resolve(pos);
  const blockStart = $start.start();
  const blockEnd = $start.end();
  // skip over text that is already suggested for deletion
  for (;;) {
    const $p = doc.resolve(pos);
    const node = forward ? $p.nodeAfter : $p.nodeBefore;
    if (!node || !findMark(node, deleteType)) break;
    pos += forward ? node.nodeSize : -node.nodeSize;
  }
  if ((!forward && pos <= blockStart) || (forward && pos >= blockEnd)) {
    tr.setSelection(TextSelection.create(doc, pos)); // paragraph joins are not tracked: just move
    dispatch(tr);
    return true;
  }
  const from = forward ? pos : pos - 1;
  const to = forward ? pos + 1 : pos;
  // continue a deletion suggestion right next to this one
  const $from = doc.resolve(forward ? from : to);
  const neighbour = findMark(forward ? $from.nodeBefore : $from.nodeAfter, deleteType);
  const reuse = neighbour && neighbour.attrs.authorId === (user.uid || null) ? neighbour.attrs : null;
  markDeletion(tr, from, to, user, reuse);
  const cursor = forward ? tr.mapping.map(to, 1) : tr.mapping.map(from, -1);
  tr.setSelection(TextSelection.create(tr.doc, cursor));
  dispatch(tr.scrollIntoView());
  return true;
};

export const suggestingKey = new PluginKey('suggesting');

const OFF = { enabled: false, user: { uid: null, name: 'Someone', color: null } };

/** Configure with { mode: ref } where ref.current is { enabled, user }; read on every key press. */
export const Suggesting = Extension.create({
  name: 'suggesting',
  addOptions() {
    return { mode: null };
  },
  addProseMirrorPlugins() {
    const { mode } = this.options;
    const current = () => mode?.current || OFF;
    return [
      new Plugin({
        key: suggestingKey,
        props: {
          handleTextInput(view, from, to, text) {
            const storage = current();
            if (!storage.enabled) return false;
            view.dispatch(suggestReplace(view.state.tr, from, to, text, storage.user).scrollIntoView());
            return true;
          },
          handleKeyDown(view, event) {
            const storage = current();
            if (!storage.enabled) return false;
            if (event.key === 'Backspace' || event.key === 'Delete') {
              event.preventDefault();
              return suggestKeyDelete(view.state, view.dispatch, storage.user, event.key === 'Delete');
            }
            return false;
          },
          handlePaste(view, event, slice) {
            const storage = current();
            if (!storage.enabled) return false;
            const tr = view.state.tr;
            const { from, to } = view.state.selection;
            let attrs = null;
            let at = from;
            if (to > from) {
              attrs = markDeletion(tr, from, to, storage.user);
              at = tr.mapping.map(to, 1);
            }
            const steps = tr.steps.length;
            tr.replaceRange(at, at, slice);
            const map = tr.mapping.slice(steps);
            const start = map.map(at, -1);
            const end = map.map(at, 1);
            const markType = view.state.schema.marks.suggestInsert;
            tr.removeMark(start, end, view.state.schema.marks.suggestDelete);
            tr.addMark(start, end, markType.create(attrs || markAttrs(storage.user, newId())));
            view.dispatch(tr.scrollIntoView());
            return true;
          },
          handleDrop() {
            return current().enabled; // moving text by dragging is not tracked, so it is off while suggesting
          },
          handleDOMEvents: {
            cut(view, event) {
              const storage = current();
              if (!storage.enabled || view.state.selection.empty) return false;
              const { from, to } = view.state.selection;
              event.clipboardData?.setData('text/plain', view.state.doc.textBetween(from, to, '\n', '\n'));
              event.preventDefault();
              const tr = view.state.tr;
              markDeletion(tr, from, to, storage.user);
              view.dispatch(tr);
              return true;
            },
          },
        },
      }),
    ];
  },
});

/* ---------- Reviewing suggestions ---------- */

/** All suggestions in the document, in reading order, grouped by id. */
export const collectSuggestions = (doc) => {
  const groups = new Map();
  doc.descendants((node, pos) => {
    if (!node.isInline) return true;
    for (const mark of node.marks) {
      const kind = mark.type.name === 'suggestInsert' ? 'insert' : mark.type.name === 'suggestDelete' ? 'delete' : null;
      if (!kind) continue;
      const { id } = mark.attrs;
      if (!groups.has(id)) {
        groups.set(id, { id, author: mark.attrs.author, authorId: mark.attrs.authorId, color: mark.attrs.color, at: mark.attrs.at, from: pos, inserted: '', deleted: '', ranges: [] });
      }
      const group = groups.get(id);
      const text = node.isText ? node.text : ' ';
      if (kind === 'insert') group.inserted += text;
      else group.deleted += text;
      const last = group.ranges[group.ranges.length - 1];
      if (last && last.kind === kind && last.to === pos) last.to = pos + node.nodeSize;
      else group.ranges.push({ kind, from: pos, to: pos + node.nodeSize });
    }
    return false;
  });
  return [...groups.values()];
};

const resolveSuggestion = (editor, id, accept) => {
  const { state } = editor;
  const group = collectSuggestions(state.doc).find((g) => g.id === id);
  if (!group) return false;
  const tr = state.tr;
  const insertType = state.schema.marks.suggestInsert;
  const deleteType = state.schema.marks.suggestDelete;
  [...group.ranges]
    .sort((a, b) => b.from - a.from)
    .forEach(({ kind, from, to }) => {
      const keep = (kind === 'insert') === accept;
      if (keep) tr.removeMark(from, to, kind === 'insert' ? insertType : deleteType);
      else tr.delete(from, to);
    });
  editor.view.dispatch(tr);
  return true;
};

export const acceptSuggestion = (editor, id) => resolveSuggestion(editor, id, true);
export const rejectSuggestion = (editor, id) => resolveSuggestion(editor, id, false);

/**
 * The document as it is without pending suggestions and comment highlights:
 * suggested insertions left out, suggested deletions kept. Used for filing and downloading.
 */
export const cleanJSON = (json) => {
  const walk = (node) => {
    if (node.type === 'text') {
      const marks = node.marks || [];
      if (marks.some((m) => m.type === 'suggestInsert')) return null;
      const kept = marks.filter((m) => !['suggestDelete', 'comment'].includes(m.type));
      const out = { ...node };
      if (kept.length) out.marks = kept;
      else delete out.marks;
      return out;
    }
    if (!node.content) return node;
    return { ...node, content: node.content.map(walk).filter(Boolean) };
  };
  return walk(json);
};
