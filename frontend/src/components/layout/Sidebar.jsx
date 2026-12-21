import { NavLink, Link } from 'react-router-dom';
import {
  Home,
  Users,
  FileText,
  Search,
  MessageSquare,
  LogOut,
  Sun,
  Moon,
  Layers3,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useChatStatus } from '../../context/ChatContext';
import { FEATURE_TONES } from '../../lib/tones';

// Overview first, then where documents live, then the AI tools that work across them.
const NAV_SECTIONS = [
  {
    title: null,
    items: [{ path: '/', icon: Home, label: 'Dashboard', tone: FEATURE_TONES.dashboard }],
  },
  {
    title: 'Documents',
    items: [
      { path: '/documents', icon: FileText, label: 'All Documents', tone: FEATURE_TONES.documents },
      { path: '/workspace', icon: Users, label: 'Shared Workspace', tone: FEATURE_TONES.workspace },
    ],
  },
  {
    title: 'Tools',
    items: [
      { path: '/chat', icon: MessageSquare, label: 'AI Assistant', tone: FEATURE_TONES.chat },
      { path: '/search', icon: Search, label: 'Semantic Search', tone: FEATURE_TONES.search },
    ],
  },
];

/**
 * App navigation. Always visible on large screens; on smaller screens it is a
 * drawer controlled by `open` / `onClose`.
 */
const Sidebar = ({ open = false, onClose }) => {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const chat = useChatStatus();

  return (
    <>
      {/* Backdrop for the mobile drawer */}
      <div
        className={`fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px] transition-opacity lg:hidden ${
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-border bg-surface transition-transform duration-300 lg:z-30 lg:translate-x-0 ${
          open ? 'translate-x-0 shadow-xl' : '-translate-x-full'
        }`}
        aria-label="Sidebar"
      >
        {/* Branding */}
        <div className="flex h-16 items-center justify-between gap-3 border-b border-border px-5">
          <Link to="/" className="flex min-w-0 items-center gap-3" onClick={onClose}>
            <div className="btn-gradient flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
              <Layers3 size={18} strokeWidth={1.9} />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold leading-tight">Cognitive Document</p>
              <p className="truncate text-[11px] text-muted-foreground">Document Workspace</p>
            </div>
          </Link>
          <button type="button" onClick={onClose} className="btn-icon lg:hidden" aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="Main navigation">
          {NAV_SECTIONS.map((section) => (
            <div key={section.title || 'home'} className="mb-5 last:mb-0">
              {section.title && (
                <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                  {section.title}
                </p>
              )}
              <ul className="space-y-1">
                {section.items.map(({ path, icon: Icon, label, tone }) => (
                  <li key={path}>
                    <NavLink
                      to={path}
                      end={path === '/'}
                      onClick={onClose}
                      className={({ isActive }) =>
                        `group relative flex items-center gap-3 rounded-xl px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                          isActive
                            ? 'bg-surface-hover text-foreground'
                            : 'text-muted-foreground hover:bg-surface-hover/70 hover:text-foreground'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && (
                            <span className="absolute -left-3 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-foreground" />
                          )}
                          <span
                            className={`${tone} tone-tile flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-105`}
                          >
                            <Icon size={16} strokeWidth={1.9} />
                          </span>
                          <span className="flex-1">{label}</span>
                          {path === '/chat' && chat?.loading && (
                            <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground" title="The AI assistant is answering">
                              <span className="relative flex h-2 w-2">
                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                              </span>
                              Answering
                            </span>
                          )}
                        </>
                      )}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        {/* Account */}
        <div className="border-t border-border p-3">
          <div className="flex items-center gap-3 rounded-xl p-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-hover text-sm font-semibold">
              {user?.name?.charAt(0)?.toUpperCase() || 'U'}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{user?.name || 'User'}</p>
              <p className="truncate text-xs text-muted-foreground">{user?.email || ''}</p>
            </div>
          </div>

          <div className="mt-1 grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
              {theme === 'light' ? 'Dark mode' : 'Light mode'}
            </button>
            <button
              type="button"
              onClick={logout}
              className="flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
            >
              <LogOut size={15} />
              Log out
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
