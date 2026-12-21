import { Mark, mergeAttributes } from '@tiptap/core';

// Highlighted text that a comment is attached to. Several comments can cover the same text.
export const CommentMark = Mark.create({
  name: 'comment',
  inclusive: false,
  excludes: '',
  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-comment-id'),
        renderHTML: (attrs) => ({ 'data-comment-id': attrs.id }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-comment-id]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'comment-mark' }), 0];
  },
});

const suggestionAttributes = () => ({
  id: { default: null, parseHTML: (el) => el.getAttribute('data-id'), renderHTML: (a) => ({ 'data-id': a.id }) },
  authorId: { default: null, parseHTML: (el) => el.getAttribute('data-author-id'), renderHTML: (a) => ({ 'data-author-id': a.authorId }) },
  author: { default: null, parseHTML: (el) => el.getAttribute('data-author'), renderHTML: (a) => ({ 'data-author': a.author }) },
  color: {
    default: null,
    parseHTML: (el) => el.getAttribute('data-color'),
    renderHTML: (a) => ({ 'data-color': a.color, style: a.color ? `--suggest-color: ${a.color}` : null }),
  },
  at: { default: null, parseHTML: (el) => el.getAttribute('data-at'), renderHTML: (a) => ({ 'data-at': a.at }) },
});

// Text someone suggested adding (suggesting mode).
export const SuggestInsert = Mark.create({
  name: 'suggestInsert',
  inclusive: false,
  excludes: 'suggestDelete',
  addAttributes: suggestionAttributes,
  parseHTML() {
    return [{ tag: 'ins[data-id]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['ins', mergeAttributes(HTMLAttributes, { class: 'suggest-insert' }), 0];
  },
});

// Text someone suggested removing (suggesting mode). It stays until accepted.
export const SuggestDelete = Mark.create({
  name: 'suggestDelete',
  inclusive: false,
  excludes: 'suggestInsert',
  addAttributes: suggestionAttributes,
  parseHTML() {
    return [{ tag: 'del[data-id]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['del', mergeAttributes(HTMLAttributes, { class: 'suggest-delete' }), 0];
  },
});
