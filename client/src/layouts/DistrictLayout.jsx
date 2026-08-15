import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { Logo } from '../components/Logo.jsx';
import { useSocket } from '../lib/socket.js';

const LINKS = [
  { to: '/district/overview', icon: '▦', label: 'Overview' },
  { to: '/district/incidents', icon: '🌐', label: 'Incidents' },
  { to: '/district/ngos', icon: '🤝', label: 'NGOs' },
  { to: '/district/teams', icon: '🚑', label: 'Teams' },
  { to: '/district/shelters', icon: '🏠', label: 'Shelters' },
  { to: '/district/broadcasts', icon: '📢', label: 'Broadcasts' },
  { to: '/district/audit-log', icon: '🧾', label: 'Audit Log' },
];

function DistrictSidebar({ onNavigate }) {
  const { session, logout } = useAuth();
  return (
    <aside className="flex h-screen w-64 shrink-0 flex-col border-r border-base-800 bg-base-900 text-base-200">
      <div className="border-b border-base-800 px-5 py-4">
        <Logo onDark />
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {LINKS.map((l) => (
          <NavLink key={l.to} to={l.to} onClick={onNavigate}>
            {({ isActive }) => (
              <span
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-base-800 text-white shadow-sm ring-1 ring-inset ring-base-700'
                    : 'text-base-300 hover:bg-base-800/60 hover:text-white'
                }`}
              >
                <span
                  aria-hidden
                  className={`flex h-7 w-7 items-center justify-center rounded-md text-base ${
                    isActive ? 'bg-teal-600/20 text-teal-400' : 'text-base-400'
                  }`}
                >
                  {l.icon}
                </span>
                {l.label}
              </span>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-base-800 p-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-base-800 text-sm font-bold uppercase text-teal-400">
            {(session?.name || 'D').charAt(0)}
          </span>
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wide text-teal-400">District Official</div>
            <p className="truncate text-sm text-base-200">{session?.name || 'District Console'}</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="btn btn-md btn-ghost mt-3 w-full justify-start border border-base-800 text-base-300 hover:bg-base-800 hover:text-white"
        >
          Sign out
        </button>
      </div>
    </aside>
  );
}

export function DistrictLayout() {
  const { session } = useAuth();
  const { connected } = useSocket({ role: 'district_official' });
  return (
    <div className="flex min-h-screen bg-base-50">
      <div className="sticky top-0 hidden h-screen lg:block">
        <DistrictSidebar />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileBar />
        <header className="flex items-center justify-between gap-3 border-b border-base-200 bg-white px-4 py-3 sm:px-6">
          <h1 className="truncate text-base font-bold text-base-900 sm:text-lg">
            {session?.district ? `${session.district} District` : 'District Console'}
          </h1>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-base-100 px-2.5 py-1 text-xs font-medium text-base-600">
            <span className={`h-2 w-2 rounded-full ${connected ? 'bg-safe-500' : 'bg-base-300'}`} />
            <span className="hidden sm:inline">{connected ? 'Live connection ready' : 'Connecting…'}</span>
            <span className="sm:hidden">{connected ? 'Live' : 'Offline'}</span>
          </span>
        </header>
        <main className="flex-1 p-4 md:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function MobileBar() {
  return (
    <nav className="flex gap-1.5 overflow-x-auto border-b border-base-200 bg-white px-3 py-2.5 lg:hidden">
      {LINKS.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          className={({ isActive }) =>
            `flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-semibold transition-colors ${
              isActive ? 'bg-base-900 text-white' : 'text-base-600 hover:bg-base-100'
            }`
          }
        >
          <span aria-hidden>{l.icon}</span>
          {l.label}
        </NavLink>
      ))}
    </nav>
  );
}