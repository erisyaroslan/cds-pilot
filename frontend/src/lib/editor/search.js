import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

/* Find & replace: highlights every match of the search term and lets the editor step through them. */

export const searchKey = new PluginKey('search');

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Positions of every match of term in the document (matches never cross paragraphs). */
export const findMatches = (doc, term, caseSensitive) => {
  if (!term) return [];
  const pattern = new RegExp(escapeRegExp(term), caseSensitive ? 'g' : 'gi');
  const results = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let text = '';
    const starts = []; // [index in text, document position]
    node.forEach((child, offset) => {
      starts.push([text.length, pos + 1 + offset]);
      text += child.isText ? child.text : '￼';
    });
    const toPos = (index) => {
      let seg = starts[0];
      for (const s of starts) {
        if (s[0] > index) break;
        seg = s;
      }
      return seg[1] + (index - seg[0]);
    };
    for (const m of text.matchAll(pattern)) {
      results.push({ from: toPos(m.index), to: toPos(m.index) + m[0].length });
    }
    return false;
  });
  return results;
};

export const Search = Extension.create({
  name: 'search',
  addStorage() {
    return { term: '', caseSensitive: false, current: 0, results: [] };
  },
  addProseMirrorPlugins() {
    const storage = this.storage;
    const build = (doc) => {
      storage.results = findMatches(doc, storage.term, storage.caseSensitive);
      if (storage.current >= storage.results.length) storage.current = 0;
      return DecorationSet.create(
        doc,
        storage.results.map((r, i) =>
          Decoration.inline(r.from, r.to, { class: i === storage.current ? 'search-match search-match-current' : 'search-match' })
        )
      );
    };
    return [
      new Plugin({
        key: searchKey,
        state: {
          init: (_, state) => build(state.doc),
          apply: (tr, old) => (tr.docChanged || tr.getMeta(searchKey) ? build(tr.doc) : old),
        },
        props: {
          decorations(state) {
            return searchKey.getState(state);
          },
        },
      }),
    ];
  },
});

const refresh = (editor) => editor.view.dispatch(editor.state.tr.setMeta(searchKey, true));

export const setSearch = (editor, term, caseSensitive = false) => {
  const s = editor.storage.search;
  s.term = term;
  s.caseSensitive = caseSensitive;
  s.current = 0;
  refresh(editor);
  return s.results.length;
};

/** Move to the next (+1) or previous (-1) match and scroll to it. */
export const goToMatch = (editor, step) => {
  const s = editor.storage.search;
  if (!s.results.length) return;
  s.current = (s.current + step + s.results.length) % s.results.length;
  const { from, to } = s.results[s.current];
  const tr = editor.state.tr.setSelection(TextSelection.create(editor.state.doc, from, to)).setMeta(searchKey, true);
  editor.view.dispatch(tr.scrollIntoView());
};

export const clearSearch = (editor) => setSearch(editor, '');
