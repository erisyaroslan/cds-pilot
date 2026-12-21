import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { clearSearch, goToMatch, setSearch } from "../../lib/editor/search";
import { suggestReplace } from "../../lib/editor/suggesting";

const inputClass =
  "h-8 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 text-sm outline-none focus:border-muted-foreground/60";

/** Find & replace bar. In suggesting mode replacements become suggestions. */
const FindBar = ({ editor, suggesting, user, onClose, readOnly = false }) => {
  const [term, setTerm] = useState(() => {
    const { from, to, empty } = editor.state.selection;
    return empty
      ? ""
      : editor.state.doc.textBetween(from, to, " ").slice(0, 100);
  });
  const [replacement, setReplacement] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [info, setInfo] = useState({ current: 0, total: 0 });
  const findRef = useRef(null);

  // Keep highlights and the count in step with the search box and document edits.
  useEffect(() => {
    const sync = () => {
      const s = editor.storage.search;
      if (!s) return;
      setInfo({
        current: s.results.length ? s.current + 1 : 0,
        total: s.results.length,
      });
    };
    editor.on("transaction", sync);
    setSearch(editor, term, caseSensitive); // dispatches a transaction, which runs sync
    return () => editor.off("transaction", sync);
  }, [editor, term, caseSensitive]);

  useEffect(() => {
    findRef.current?.select();
    return () => clearSearch(editor);
  }, [editor]);

  const replaceRange = (tr, from, to) => {
    if (suggesting) suggestReplace(tr, from, to, replacement, user);
    else if (replacement) tr.insertText(replacement, from, to);
    else tr.delete(from, to);
  };

  const replaceOne = () => {
    const s = editor.storage.search;
    const match = s.results[s.current];
    if (!match) return;
    const tr = editor.state.tr;
    replaceRange(tr, match.from, match.to);
    editor.view.dispatch(tr);
    goToMatch(editor, 0);
  };

  const replaceAll = () => {
    const matches = [...editor.storage.search.results].reverse();
    if (!matches.length) return;
    const tr = editor.state.tr;
    matches.forEach((m) => replaceRange(tr, m.from, m.to));
    editor.view.dispatch(tr);
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      goToMatch(editor, e.shiftKey ? -1 : 1);
    } else if (e.key === "Escape") {
      onClose();
    }
  };

  return (
    <div
      role="search"
      aria-label={readOnly ? "Find" : "Find and replace"}
      className="animate-fade-in flex flex-wrap items-center gap-2 border-b border-border bg-surface-hover/40 px-3 py-2"
    >
      <div className="flex min-w-[14rem] flex-1 items-center gap-2">
        <input
          ref={findRef}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Find in document"
          aria-label="Find"
          className={inputClass}
        />
        <span
          className="w-16 shrink-0 text-center text-xs tabular-nums text-muted-foreground"
          aria-live="polite"
        >
          {term ? `${info.current} of ${info.total}` : ""}
        </span>
        <button
          type="button"
          onClick={() => goToMatch(editor, -1)}
          disabled={!info.total}
          className="btn-icon h-8 w-8"
          aria-label="Previous match"
        >
          <ChevronUp size={16} />
        </button>
        <button
          type="button"
          onClick={() => goToMatch(editor, 1)}
          disabled={!info.total}
          className="btn-icon h-8 w-8"
          aria-label="Next match"
        >
          <ChevronDown size={16} />
        </button>
        <button
          type="button"
          onClick={() => setCaseSensitive((c) => !c)}
          aria-pressed={caseSensitive}
          title="Match case"
          className={`h-8 shrink-0 rounded-lg px-2 text-xs font-semibold ${
            caseSensitive
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:bg-surface-hover"
          }`}
        >
          Aa
        </button>
      </div>
      {readOnly ? (
        <button
          type="button"
          onClick={onClose}
          className="btn-icon h-8 w-8"
          aria-label="Close find"
        >
          <X size={15} />
        </button>
      ) : (
        <div className="flex min-w-[14rem] flex-1 items-center gap-2">
          <input
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && onClose()}
            placeholder={
              suggesting ? "Replace with (as a suggestion)" : "Replace with"
            }
            aria-label="Replace with"
            className={inputClass}
          />
          <button
            type="button"
            onClick={replaceOne}
            disabled={!info.total}
            className="btn btn-secondary h-8 px-3 py-0 text-xs"
          >
            Replace
          </button>
          <button
            type="button"
            onClick={replaceAll}
            disabled={!info.total}
            className="btn btn-secondary h-8 px-3 py-0 text-xs"
          >
            Replace all
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn-icon h-8 w-8"
            aria-label="Close find and replace"
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
};

export default FindBar;
