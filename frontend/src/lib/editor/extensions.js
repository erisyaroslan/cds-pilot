import { generateHTML } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import { Color, FontSize, TextStyle } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import { CommentMark, SuggestDelete, SuggestInsert } from './marks';
import { WorkspaceImage } from './images';
import { Suggesting, cleanJSON } from './suggesting';
import { Search } from './search';
import { PageBreak, Pagination } from './pagination';

export const TEXT_COLORS = ['#30343b', '#6b7280', '#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#0891b2', '#2563eb', '#7c3aed', '#db2777'];
export const HIGHLIGHT_COLORS = ['#fef08a', '#bbf7d0', '#bae6fd', '#fbcfe8', '#fed7aa', '#ddd6fe'];
export const FONT_SIZES = ['12px', '14px', '16px', '18px', '24px', '30px', '36px'];

/** The document model shared by the editor, version previews and exports. */
export const documentExtensions = () => [
  StarterKit.configure({
    undoRedo: false, // the collaboration extension provides a shared-aware undo
    link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' } },
  }),
  TextStyle,
  Color,
  FontSize,
  Highlight.configure({ multicolor: true }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  TableKit.configure({ table: { resizable: false } }),
  WorkspaceImage,
  CommentMark,
  SuggestInsert,
  SuggestDelete,
  PageBreak,
];

/** Extra behaviour only the live editor needs. modeRef.current = { enabled, user } for suggesting mode. */
export const editingExtensions = (modeRef) => [Suggesting.configure({ mode: modeRef }), Search, Pagination];

/** HTML of the document without pending suggestions or comment highlights (for filing and download). */
export const cleanHTML = (editor) => generateHTML(cleanJSON(editor.getJSON()), documentExtensions());

/** Count of words and characters, leaving out text suggested for deletion. */
export const countWords = (doc) => {
  let text = '';
  doc.descendants((node) => {
    if (node.isText && !node.marks.some((m) => m.type.name === 'suggestDelete')) text += node.text;
    else if (node.isBlock) text += ' ';
    return true;
  });
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return { words, characters: text.replace(/\s+/g, ' ').trim().length };
};
