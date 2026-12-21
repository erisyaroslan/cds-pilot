import { useEffect, useRef, useState } from 'react';
import { useEditorState } from '@tiptap/react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  Code2,
  Eye,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  LoaderCircle,
  MessageSquarePlus,
  Minus,
  PencilLine,
  Quote,
  Redo2,
  Search,
  SeparatorHorizontal,
  Strikethrough,
  Table as TableIcon,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  Unlink,
  X,
} from 'lucide-react';
import { FONT_SIZES, HIGHLIGHT_COLORS, TEXT_COLORS } from '../../lib/editor/extensions';
import { IMAGE_ACCEPT, MAX_IMAGE_MB, uploadWorkspaceImage } from '../../lib/editor/images';

const keepSelection = (e) => e.preventDefault();

export const ToolButton = ({ onClick, active, disabled, label, children, className = '' }) => (
  <button
    type="button"
    onMouseDown={keepSelection}
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    aria-pressed={active}
    title={label}
    className={`flex h-8 min-w-8 shrink-0 items-center justify-center rounded-lg px-1.5 transition-colors disabled:opacity-35 ${
      active ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground'
    } ${className}`}
  >
    {children}
  </button>
);

const Divider = () => <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />;

/** A toolbar button that opens a small panel below it. */
const Popover = ({ label, icon, active, disabled, children, swatch }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <ToolButton label={label} active={active || open} disabled={disabled} onClick={() => setOpen((o) => !o)}>
        <span className="flex flex-col items-center">
          {icon}
          {swatch && <span className="mt-px h-[3px] w-4 rounded-full" style={{ background: swatch }} />}
        </span>
      </ToolButton>
      {open && (
        <div className="animate-fade-in absolute left-0 top-full z-30 mt-1.5 rounded-xl border border-border bg-surface p-3 shadow-xl">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
};

const Swatches = ({ colors, onPick, onClear, clearLabel }) => (
  <div className="w-44">
    <div className="grid grid-cols-5 gap-1.5">
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          onMouseDown={keepSelection}
          onClick={() => onPick(c)}
          className="h-7 w-7 rounded-md border border-black/10 transition-transform hover:scale-110"
          style={{ background: c }}
          aria-label={c}
          title={c}
        />
      ))}
    </div>
    <button
      type="button"
      onMouseDown={keepSelection}
      onClick={onClear}
      className="mt-2 w-full rounded-md px-2 py-1 text-left text-xs font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground"
    >
      {clearLabel}
    </button>
  </div>
);

const LinkForm = ({ editor, close }) => {
  const [url, setUrl] = useState(editor.getAttributes('link').href || '');
  const apply = (e) => {
    e.preventDefault();
    const value = url.trim();
    if (!value) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      const href = /^(https?:|mailto:|tel:)/i.test(value) ? value : `https://${value}`;
      const chain = editor.chain().focus().extendMarkRange('link');
      if (editor.state.selection.empty && !editor.isActive('link')) {
        chain.insertContent({ type: 'text', text: value, marks: [{ type: 'link', attrs: { href } }] }).run();
      } else {
        chain.setLink({ href }).run();
      }
    }
    close();
  };
  return (
    <form onSubmit={apply} className="flex w-72 items-center gap-2">
      <input
        autoFocus
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="Paste or type a link"
        className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 text-sm outline-none focus:border-muted-foreground/60"
      />
      <button type="submit" className="btn btn-primary h-9 px-3 py-0">
        Apply
      </button>
      {editor.isActive('link') && (
        <button
          type="button"
          onClick={() => {
            editor.chain().focus().extendMarkRange('link').unsetLink().run();
            close();
          }}
          className="btn-icon h-9 w-9"
          aria-label="Remove link"
          title="Remove link"
        >
          <Unlink size={15} />
        </button>
      )}
    </form>
  );
};

const selectClass =
  'h-8 shrink-0 cursor-pointer rounded-lg border border-transparent bg-transparent px-1.5 text-[13px] font-medium text-foreground outline-none hover:bg-surface-hover focus:border-border disabled:opacity-40';

const Toolbar = ({ editor, docId, disabled, suggesting, onSuggestingChange, onComment, onFind, onError }) => {
  const fileInput = useRef(null);
  const [uploading, setUploading] = useState(false);
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      style: e.isActive('heading', { level: 1 })
        ? 'h1'
        : e.isActive('heading', { level: 2 })
          ? 'h2'
          : e.isActive('heading', { level: 3 })
            ? 'h3'
            : 'p',
      size: e.getAttributes('textStyle').fontSize || '',
      color: e.getAttributes('textStyle').color || null,
      highlight: e.getAttributes('highlight').color || null,
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      link: e.isActive('link'),
      align: ['center', 'right', 'justify'].find((a) => e.isActive({ textAlign: a })) || 'left',
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      quote: e.isActive('blockquote'),
      code: e.isActive('codeBlock'),
      table: e.isActive('table'),
      hasSelection: !e.state.selection.empty,
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
  const run = (fn) => () => fn(editor.chain().focus()).run();

  const setStyle = (value) => {
    const chain = editor.chain().focus();
    if (value === 'p') chain.setParagraph().run();
    else chain.setHeading({ level: Number(value.slice(1)) }).run();
  };

  const handleImage = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
      onError(`Images can be up to ${MAX_IMAGE_MB} MB.`);
      return;
    }
    setUploading(true);
    try {
      const src = await uploadWorkspaceImage(docId, file);
      editor.chain().focus().setImage({ src, alt: file.name }).run();
    } catch (err) {
      onError(err.response?.data?.detail || 'Could not add the image.');
    } finally {
      setUploading(false);
    }
  };

  const off = disabled;
  return (
    <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 border-b border-border px-3 py-1.5">
      <ToolButton label="Undo (Ctrl+Z)" disabled={off || !s.canUndo} onClick={run((c) => c.undo())}>
        <Undo2 size={16} />
      </ToolButton>
      <ToolButton label="Redo (Ctrl+Y)" disabled={off || !s.canRedo} onClick={run((c) => c.redo())}>
        <Redo2 size={16} />
      </ToolButton>
      <Divider />
      <select aria-label="Text style" value={s.style} disabled={off} onChange={(e) => setStyle(e.target.value)} className={`${selectClass} w-[7.5rem]`}>
        <option value="p">Normal text</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
      </select>
      <select
        aria-label="Font size"
        value={s.size}
        disabled={off}
        onChange={(e) =>
          e.target.value ? editor.chain().focus().setFontSize(e.target.value).run() : editor.chain().focus().unsetFontSize().run()
        }
        className={`${selectClass} w-[4.5rem]`}
      >
        <option value="">Size</option>
        {FONT_SIZES.map((size) => (
          <option key={size} value={size}>
            {parseInt(size, 10)}
          </option>
        ))}
      </select>
      <Divider />
      <ToolButton label="Bold (Ctrl+B)" active={s.bold} disabled={off} onClick={run((c) => c.toggleBold())}>
        <Bold size={16} />
      </ToolButton>
      <ToolButton label="Italic (Ctrl+I)" active={s.italic} disabled={off} onClick={run((c) => c.toggleItalic())}>
        <Italic size={16} />
      </ToolButton>
      <ToolButton label="Underline (Ctrl+U)" active={s.underline} disabled={off} onClick={run((c) => c.toggleUnderline())}>
        <UnderlineIcon size={16} />
      </ToolButton>
      <ToolButton label="Strikethrough" active={s.strike} disabled={off} onClick={run((c) => c.toggleStrike())}>
        <Strikethrough size={16} />
      </ToolButton>
      <Popover label="Text colour" icon={<Baseline size={16} />} swatch={s.color || 'currentColor'} disabled={off}>
        {(close) => (
          <Swatches
            colors={TEXT_COLORS}
            clearLabel="Default colour"
            onPick={(c) => {
              editor.chain().focus().setColor(c).run();
              close();
            }}
            onClear={() => {
              editor.chain().focus().unsetColor().run();
              close();
            }}
          />
        )}
      </Popover>
      <Popover label="Highlight" icon={<Highlighter size={16} />} swatch={s.highlight || 'transparent'} disabled={off}>
        {(close) => (
          <Swatches
            colors={HIGHLIGHT_COLORS}
            clearLabel="No highlight"
            onPick={(c) => {
              editor.chain().focus().setHighlight({ color: c }).run();
              close();
            }}
            onClear={() => {
              editor.chain().focus().unsetHighlight().run();
              close();
            }}
          />
        )}
      </Popover>
      <Popover label="Link" icon={<Link2 size={16} />} active={s.link} disabled={off}>
        {(close) => <LinkForm editor={editor} close={close} />}
      </Popover>
      <Divider />
      {[
        ['left', AlignLeft, 'Align left'],
        ['center', AlignCenter, 'Align centre'],
        ['right', AlignRight, 'Align right'],
        ['justify', AlignJustify, 'Justify'],
      ].map(([value, Icon, label]) => (
        <ToolButton key={value} label={label} active={s.align === value} disabled={off} onClick={run((c) => c.setTextAlign(value))}>
          <Icon size={16} />
        </ToolButton>
      ))}
      <Divider />
      <ToolButton label="Bullet list" active={s.bullet} disabled={off} onClick={run((c) => c.toggleBulletList())}>
        <List size={16} />
      </ToolButton>
      <ToolButton label="Numbered list" active={s.ordered} disabled={off} onClick={run((c) => c.toggleOrderedList())}>
        <ListOrdered size={16} />
      </ToolButton>
      <ToolButton label="Quote" active={s.quote} disabled={off} onClick={run((c) => c.toggleBlockquote())}>
        <Quote size={16} />
      </ToolButton>
      <ToolButton label="Code block" active={s.code} disabled={off} onClick={run((c) => c.toggleCodeBlock())}>
        <Code2 size={16} />
      </ToolButton>
      <ToolButton label="Divider line" disabled={off} onClick={run((c) => c.setHorizontalRule())}>
        <Minus size={16} />
      </ToolButton>
      <ToolButton label="Page break (Ctrl+Enter)" disabled={off} onClick={run((c) => c.setPageBreak())}>
        <SeparatorHorizontal size={16} />
      </ToolButton>
      <ToolButton label="Insert image" disabled={off || uploading} onClick={() => fileInput.current?.click()}>
        {uploading ? <LoaderCircle size={16} className="animate-spin" /> : <ImagePlus size={16} />}
      </ToolButton>
      <input ref={fileInput} type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={handleImage} />
      <ToolButton
        label="Insert table"
        disabled={off || s.table}
        onClick={run((c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }))}
      >
        <TableIcon size={16} />
      </ToolButton>
      <Divider />
      <ToolButton label="Add comment (Ctrl+Alt+M)" disabled={off || !s.hasSelection} onClick={onComment}>
        <MessageSquarePlus size={16} />
      </ToolButton>
      <ToolButton label="Find and replace (Ctrl+F)" disabled={off} onClick={onFind}>
        <Search size={16} />
      </ToolButton>

      <div className="ml-auto flex items-center pl-2">
        <label className="sr-only" htmlFor="edit-mode">
          Editing mode
        </label>
        <div className="relative">
          {suggesting ? (
            <Eye size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-emerald-600" />
          ) : (
            <PencilLine size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          )}
          <select
            id="edit-mode"
            value={suggesting ? 'suggesting' : 'editing'}
            disabled={off}
            onChange={(e) => onSuggestingChange(e.target.value === 'suggesting')}
            className={`h-8 cursor-pointer rounded-lg border pl-7 pr-2 text-[13px] font-medium outline-none ${
              suggesting
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-border bg-surface text-foreground'
            }`}
            title="Editing changes the document directly. Suggesting marks your changes for others to accept or reject."
          >
            <option value="editing">Editing</option>
            <option value="suggesting">Suggesting</option>
          </select>
        </div>
      </div>

      {s.table && !off && (
        <div className="flex w-full flex-wrap items-center gap-1 border-t border-border pt-1.5 text-xs">
          <span className="mr-1 font-medium text-muted-foreground">Table:</span>
          {[
            ['+ Row', (c) => c.addRowAfter()],
            ['+ Column', (c) => c.addColumnAfter()],
            ['− Row', (c) => c.deleteRow()],
            ['− Column', (c) => c.deleteColumn()],
          ].map(([label, fn]) => (
            <button
              key={label}
              type="button"
              onMouseDown={keepSelection}
              onClick={run(fn)}
              className="rounded-md border border-border px-2 py-1 font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground"
            >
              {label}
            </button>
          ))}
          <ToolButton label="Delete table" onClick={run((c) => c.deleteTable())}>
            <Trash2 size={14} />
          </ToolButton>
        </div>
      )}
    </div>
  );
};

export const CloseButton = ({ onClick, label = 'Close' }) => (
  <button type="button" onClick={onClick} className="btn-icon h-8 w-8" aria-label={label} title={label}>
    <X size={15} />
  </button>
);

export default Toolbar;
