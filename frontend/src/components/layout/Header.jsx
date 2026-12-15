import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, Menu, Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const departmentName = (id) => (id ? id.charAt(0).toUpperCase() + id.slice(1) : null);

/** Top bar: menu button (small screens), global document search, department. */
const Header = ({ onMenu }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);

  // Press "/" anywhere to jump to the search box.
  useEffect(() => {
    const onKey = (e) => {
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if (e.key === '/' && !typing) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    navigate(`/search?q=${encodeURIComponent(q)}`);
    setQuery('');
    inputRef.current?.blur();
  };

  const department = departmentName(user?.department_id);

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-surface/85 px-4 backdrop-blur-md sm:px-8">
      <button type="button" onClick={onMenu} className="btn-icon lg:hidden" aria-label="Open menu">
        <Menu size={19} />
      </button>

      <form onSubmit={handleSubmit} className="relative w-full max-w-md" role="search">
        <Search
          size={16}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search your documents…"
          aria-label="Search your documents"
          className="h-10 w-full rounded-xl border border-border bg-background pl-10 pr-10 text-sm outline-none transition-all placeholder:text-muted-foreground/80 focus:border-muted-foreground/60 focus:bg-surface focus:ring-4 focus:ring-primary/5"
        />
        <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-border bg-surface px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground sm:block">
          /
        </kbd>
      </form>

      {department && (
        <div className="ml-auto hidden items-center gap-2 rounded-xl border border-border bg-surface px-3 py-1.5 text-sm md:flex">
          <Building2 size={15} className="text-muted-foreground" />
          <span className="text-muted-foreground">Department</span>
          <span className="font-semibold">{department}</span>
        </div>
      )}
    </header>
  );
};

export default Header;
