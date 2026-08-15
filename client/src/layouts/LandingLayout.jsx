import { useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { Logo } from '../components/Logo.jsx';
import { useSocket } from '../lib/socket.js';
import { QuickSosModal, QuickSosFloatingButton } from '../components/QuickSos.jsx';
import { ChatWidget } from '../components/ChatWidget.jsx';
import { SyncIndicator } from '../components/SyncIndicator.jsx';

const NAV = [
  { to: '/call', label: 'AI Voice Call', icon: '🎙️' },
  { to: '/ngos', label: 'Nearby Rescue', icon: '🚨' },
  { to: '/report', label: 'Report an Emergency', icon: '⚠️' },
  { to: '/map', label: 'Live Map', icon: '🗺️' },
  { to: '/track', label: 'Track My Report', icon: '📍' },
  { to: '/shelters', label: 'Find a Shelter', icon: '🏠' },
];

/**
 * Public landing / citizen layout. Every link here is usable by an anonymous
 * visitor — there is NO auth guard and no login prompt on this layout.
 */
export function LandingLayout() {
  const [sosOpen, setSosOpen] = useState(false);
  return (
    <div className="flex min-h-screen flex-col bg-base-50">
      <header className="sticky top-0 z-20 border-b border-base-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Logo />
          <nav className="hidden items-center gap-6 lg:flex">
            {NAV.map((n) => (
              <Link key={n.to} to={n.to} className="text-sm font-medium text-base-700 hover:text-alert-600">
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/ngo/login" className="btn btn-md btn-outline hidden sm:inline-flex">
              NGO / Rescue Login
            </Link>
            <Link to="/district/login" className="btn btn-md btn-outline">
              District Login
            </Link>
          </div>
        </div>
        <div className="overflow-x-auto border-t border-base-100 lg:hidden">
          <div className="flex min-w-max">
            {NAV.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                className="flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium text-base-700 hover:bg-base-100 hover:text-alert-600"
              >
                <span aria-hidden>{n.icon}</span>
                {n.label}
              </Link>
            ))}
          </div>
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <Footer />
      <SocketStatus />
      <SyncIndicator />
      <ChatWidget />
      <QuickSosFloatingButton onClick={() => setSosOpen(true)} />
      <QuickSosModal open={sosOpen} onClose={() => setSosOpen(false)} />
    </div>
  );
}

function Footer() {
  return (
    <footer className="border-t border-base-800 bg-base-900 text-base-200">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-3">
        <div>
          <Logo onDark />
          <p className="mt-3 text-sm text-base-400">
            Hyperlocal disaster response coordinating evac, triage and routing for everyone, in real time.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-white">For Citizens</h4>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link to="/report" className="text-base-300 hover:text-white">Report an emergency</Link></li>
            <li><Link to="/track" className="text-base-300 hover:text-white">Track my report</Link></li>
            <li><Link to="/shelters" className="text-base-300 hover:text-white">Find a shelter</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-white">For Responders</h4>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link to="/ngo/login" className="text-base-300 hover:text-white">NGO / Rescue Team login</Link></li>
            <li><Link to="/district/login" className="text-base-300 hover:text-white">District Official login</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-base-800 py-4 text-center text-xs text-base-400">
        Suraksha AI — built to keep communities safe. No login required to report or track.
      </div>
    </footer>
  );
}

function SocketStatus() {
  const { connected, ping } = useSocket();
  return (
    <div className="sticky bottom-0 border-t border-base-200 bg-white/90 px-4 py-2 text-xs text-base-500 backdrop-blur">
      <span className="inline-flex items-center gap-1.5">
        <span className={`h-2 w-2 rounded-full ${connected ? 'bg-safe-500' : 'bg-base-300'}`} />
        {connected ? 'Live connection ready' : 'Connecting to live updates…'}
        {ping && <span className="ml-2 hidden sm:inline">ping OK</span>}
      </span>
    </div>
  );
}