import { Extension, Node, mergeAttributes } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

/*
 * Google Docs-style pages. The editor is one A4 sheet; after every change we
 * measure where blocks and lines fall and insert spacer widgets that push
 * content which does not fit onto the next page. Each spacer draws the grey
 * gap between two sheets. Spacers are decorations only: they are never part
 * of the shared document, so every person paginates for their own screen.
 */

export const PAGE = {
  width: 794, // A4 at 96 dpi
  height: 1123,
  margin: 96, // 1 inch on every side
  gap: 24, // space between sheets
};
const CONTENT = PAGE.height - 2 * PAGE.margin; // usable height of one page
const STRIDE = CONTENT + 2 * PAGE.margin + PAGE.gap; // from one page's content top to the next

export const paginationKey = new PluginKey('pagination');

/* ---------- manual page break (Ctrl+Enter) ---------- */

export const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,
  priority: 1000,
  parseHTML() {
    return [{ tag: 'div[data-page-break]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-page-break': 'true', class: 'manual-page-break' })];
  },
  addCommands() {
    return {
      // Like Google Docs: split at the cursor; the text after it starts the next page.
      setPageBreak:
        () =>
        ({ state, tr, dispatch }) => {
          const { $from } = state.selection;
          if (!$from.parent.isTextblock) return false;
          if (dispatch) {
            if (!state.selection.empty) tr.deleteSelection();
            const $pos = tr.doc.resolve(tr.mapping.map($from.pos));
            let at;
            if ($pos.parentOffset === 0) at = $pos.before();
            else if ($pos.parentOffset === $pos.parent.content.size) at = $pos.after();
            else {
              tr.split($pos.pos);
              at = $pos.pos + 1; // between the two halves
            }
            tr.insert(at, state.schema.nodes.pageBreak.create());
            const after = at + 1;
            if (!tr.doc.resolve(after).nodeAfter?.isTextblock) tr.insert(after, state.schema.nodes.paragraph.create());
            tr.setSelection(TextSelection.near(tr.doc.resolve(after + 1)));
            dispatch(tr.scrollIntoView());
          }
          return true;
        },
    };
  },
  addKeyboardShortcuts() {
    return { 'Mod-Enter': () => this.editor.commands.setPageBreak() };
  },
});

/* ---------- measuring ---------- */

// Units laid out top to bottom: lines of a textblock can move between pages;
// tables, images and dividers move as a whole.
const collectUnits = (doc) => {
  const units = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'pageBreak') {
      units.push({ kind: 'break', pos });
      return false;
    }
    if (node.isTextblock) {
      units.push({ kind: 'text', pos });
      return false;
    }
    if (node.isBlock && (node.isAtom || node.type.name === 'table')) {
      units.push({ kind: 'block', pos });
      return false;
    }
    return true;
  });
  return units;
};

const spacerWidget = (pos, height, gapTop, dx, pageNumber, inline, root) =>
  Decoration.widget(
    pos,
    () => {
      const el = document.createElement(inline ? 'span' : 'div');
      el.className = 'page-spacer';
      el.contentEditable = 'false';
      el.style.height = `${height}px`;
      const gap = document.createElement('span');
      gap.className = 'page-gap';
      gap.style.top = `${gapTop}px`;
      gap.style.left = `${-dx - 12}px`; // a little wider than the sheet, to cover its shadow
      gap.style.width = `${root + 24}px`;
      gap.style.height = `${PAGE.gap}px`;
      gap.setAttribute('aria-hidden', 'true');
      gap.dataset.page = String(pageNumber);
      el.appendChild(gap);
      return el;
    },
    { side: -1, key: `pg-${pos}-${Math.round(height)}-${Math.round(gapTop)}-${Math.round(dx)}`, ignoreSelection: true }
  );

const lastPageFiller = (pos, height) =>
  Decoration.widget(
    pos,
    () => {
      const el = document.createElement('div');
      el.className = 'page-spacer page-filler';
      el.contentEditable = 'false';
      el.style.height = `${Math.max(0, height)}px`;
      return el;
    },
    { side: 1, key: `pg-end-${Math.round(height)}`, ignoreSelection: true }
  );

/** Work out the spacers for the current layout. Returns { decorations, pages, breaks }. */
const paginate = (view) => {
  const root = view.dom;
  root.classList.add('paginating'); // hide current spacers while measuring
  try {
    const rootRect = root.getBoundingClientRect();
    const zoom = root.offsetWidth ? rootRect.width / root.offsetWidth : 1; // CSS zoom on the page
    const style = getComputedStyle(root);
    const originY = rootRect.top + parseFloat(style.paddingTop) * zoom;
    const toY = (clientY) => (clientY - originY) / zoom; // page coordinates (unzoomed)
    const toX = (clientX) => (clientX - rootRect.left) / zoom;

    const decorations = [];
    const breaks = []; // document positions where a new page starts
    let offset = 0; // space added by spacers above the current unit
    let page = 0;
    let forceNewPage = false;
    let lastBottom = 0;

    const pushBreak = (pos, fromTop, dx, inline) => {
      const nextStart = (page + 1) * STRIDE;
      const height = nextStart - fromTop;
      const gapTop = page * STRIDE + CONTENT + PAGE.margin - fromTop;
      decorations.push(spacerWidget(pos, height, gapTop, dx, page + 2, inline, root.offsetWidth));
      breaks.push(pos);
      offset += height;
      page += 1;
      return height;
    };

    for (const unit of collectUnits(view.state.doc)) {
      if (unit.kind === 'break') {
        forceNewPage = true;
        continue;
      }
      const dom = view.nodeDOM(unit.pos);
      if (!(dom instanceof HTMLElement)) continue;
      const rect = dom.getBoundingClientRect();
      if (!rect.height && !rect.width) continue;
      const dx = toX(rect.left);
      let top = toY(rect.top) + offset;
      let bottom = toY(rect.bottom) + offset;

      // content that already overflowed past this page (e.g. after a very tall image)
      while (top >= (page + 1) * STRIDE) page += 1;

      if (forceNewPage) {
        forceNewPage = false;
        if (top > page * STRIDE + 1) {
          const h = pushBreak(unit.pos, top, dx, false);
          top += h;
          bottom += h;
        }
      }

      for (let guard = 0; guard < 500; guard += 1) {
        const end = page * STRIDE + CONTENT;
        if (bottom <= end + 0.5) break; // fits on this page
        if (top >= end - 0.5) {
          // starts below the usable area: move it to the next page
          const h = pushBreak(unit.pos, top, dx, false);
          top += h;
          bottom += h;
          continue;
        }
        if (unit.kind === 'text') {
          // find the first line that crosses the bottom of the page and move it (and what follows)
          const clientY = originY + (end - offset) * zoom;
          const hit = view.posAtCoords({ left: rect.left + 2, top: clientY - 1 });
          const node = view.state.doc.nodeAt(unit.pos);
          const inside = hit && hit.pos > unit.pos + 1 && hit.pos < unit.pos + node.nodeSize - 1;
          if (inside) {
            const lineTop = toY(view.coordsAtPos(hit.pos, 1).top) + offset;
            if (lineTop > top + 2 && lineTop < end) {
              const h = pushBreak(hit.pos, lineTop, dx, true);
              bottom += h;
              continue;
            }
          }
        }
        // move the whole unit, unless it is taller than a page (then let it run over)
        if (bottom - top > CONTENT || top <= page * STRIDE + 1) {
          while (bottom > (page + 1) * STRIDE) page += 1;
          break;
        }
        const h = pushBreak(unit.pos, top, dx, false);
        top += h;
        bottom += h;
      }
      lastBottom = Math.max(lastBottom, bottom);
    }

    // stretch the last sheet to a full page
    const lastEnd = page * STRIDE + CONTENT;
    decorations.push(lastPageFiller(view.state.doc.content.size, lastEnd - lastBottom));
    return { decorations, pages: page + 1, breaks };
  } finally {
    root.classList.remove('paginating');
  }
};

/* ---------- plugin ---------- */

export const Pagination = Extension.create({
  name: 'pagination',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: paginationKey,
        state: {
          init: () => ({ decorations: DecorationSet.empty, pages: 1, breaks: [], signature: '' }),
          apply(tr, value) {
            const next = tr.getMeta(paginationKey);
            if (next) return next;
            if (!tr.docChanged) return value;
            return {
              ...value,
              decorations: value.decorations.map(tr.mapping, tr.doc),
              breaks: value.breaks.map((p) => tr.mapping.map(p)),
            };
          },
        },
        props: {
          decorations(state) {
            return paginationKey.getState(state).decorations;
          },
        },
        view(view) {
          let frame = null;
          const run = () => {
            frame = null;
            if (view.isDestroyed || !view.dom.isConnected) return;
            const { decorations, pages, breaks } = paginate(view);
            const signature = decorations.map((d) => `${d.from}:${d.spec.key}`).join('|');
            if (signature === paginationKey.getState(view.state).signature) return;
            view.dispatch(
              view.state.tr
                .setMeta(paginationKey, { decorations: DecorationSet.create(view.state.doc, decorations), pages, breaks, signature })
                .setMeta('addToHistory', false)
            );
          };
          const schedule = () => {
            if (frame == null) frame = requestAnimationFrame(run);
          };
          const resize = new ResizeObserver(schedule);
          resize.observe(view.dom);
          document.fonts?.ready.then(schedule);
          schedule();
          return {
            update(v, prev) {
              if (v.state.doc !== prev.doc) schedule();
            },
            destroy() {
              resize.disconnect();
              if (frame != null) cancelAnimationFrame(frame);
            },
          };
        },
      }),
    ];
  },
});

/** { page, pages } for the cursor position. */
export const pageInfo = (state) => {
  const value = paginationKey.getState(state);
  if (!value) return { page: 1, pages: 1 };
  const at = state.selection.from;
  return { page: value.breaks.filter((p) => p <= at).length + 1, pages: value.pages };
};
