import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { Logo } from '../components/Logo.jsx';
import { useSocket } from '../lib/socket.js';

const LINKS = [
  { to: '/ngo/dashboard', icon: '▦', label: 'Dashboard' },
  { to: '/ngo/alerts', icon: '🔔', label: 'Alerts' },
  { to: '/ngo/dispatches', icon: '🚒', label: 'Dispatches' },
  { to: '/ngo/team-status', icon: '📍', label: 'Team Status' },
  { to: '/ngo/profile', icon: '🏢', label: 'Profile' },
];

function NgoSidebar({ onNavigate }) {
  const { session, logout } = useAuth();
  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-base-800 bg-base-900 text-base-200">
      <div className="border-b border-base-800 px-5 py-4">
        <Logo onDark />
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {LINKS.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive ? 'bg-base-800 text-white' : 'text-base-300 hover:bg-base-800/60 hover:text-white'
              }`
            }
          >
            <span aria-hidden>{l.icon}</span>
            {l.label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-base-800 p-4">
        <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-teal-400">NGO / Rescue Team</div>
        <p className="truncate text-sm text-base-200">{session?.name || 'NGO Console'}</p>
        <button
          onClick={logout}
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-base-700 px-3 py-2 text-sm font-medium text-base-300 transition-colors hover:border-base-500 hover:text-white"
        >
          <span aria-hidden>⏻</span>
          Sign out
        </button>
      </div>
    </aside>
  );
}

export function NgoLayout() {
  const { session } = useAuth();
  const { connected } = useSocket({ role: 'ngo' });
  return (
    <div className="flex min-h-screen bg-base-50">
      <div className="hidden lg:block">
        <NgoSidebar />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileBar />
        <header className="flex items-center justify-between border-b border-base-200 bg-white px-6 py-3">
          <h1 className="text-lg font-bold text-base-900">NGO Console</h1>
          <span className="inline-flex items-center gap-1.5 text-xs text-base-500">
            <span className={`h-2 w-2 rounded-full ${connected ? 'bg-safe-500' : 'bg-base-300'}`} />
            {connected ? 'Live connection ready' : 'Connecting…'}
          </span>
        </header>
        <main className="flex-1 p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

// Simple mobile nav — same links, shown only on small screens.
function MobileBar() {
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-base-200 bg-white px-2 py-2 lg:hidden">
      {LINKS.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          className={({ isActive }) =>
            `whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ${
              isActive ? 'bg-base-900 text-white' : 'text-base-600 hover:bg-base-100'
            }`
          }
        >
          {l.label}
        </NavLink>
      ))}
    </nav>
  );
}