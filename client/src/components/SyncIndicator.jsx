import { useEffect, useState } from 'react';
import { listQueued, syncQueue } from '../lib/offline.js';

/**
 * Offline sync indicator + automatic replay.
 * Shows "N queued · offline" when reports are buffered on the device, and
 * pushes them to the server the moment the connection is restored.
 */
export function SyncIndicator() {
  const [queued, setQueued] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const [syncing, setSyncing] = useState(false);
  const [done, setDone] = useState(false);

  const refresh = async () => setQueued((await listQueued()).length);

  useEffect(() => {
    refresh();

    const trySync = async () => {
      if (!navigator.onLine) return;
      setSyncing(true);
      const n = await syncQueue();
      await refresh();
      setSyncing(false);
      if (n > 0) {
        setDone(true);
        setTimeout(() => setDone(false), 5000);
      }
    };

    const onOnline = () => {
      setOnline(true);
      trySync();
    };
    const onOffline = () => setOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    // Replay anything left in the queue as soon as the app loads online.
    trySync();

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (queued === 0) {
    if (done) {
      return (
        <div className="sticky bottom-0 z-30 border-t border-safe-200 bg-safe-100 px-4 py-1.5 text-center text-xs font-medium text-safe-800">
          ✅ Queued report(s) sent — you're back online.
        </div>
      );
    }
    if (!online) {
      return (
        <div className="sticky bottom-0 z-30 border-t border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-xs text-amber-800">
          📶 You're offline — reports will be queued and sent automatically when reconnected.
        </div>
      );
    }
    return null;
  }

  return (
    <div className="sticky bottom-0 z-30 border-t border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-xs font-medium text-amber-800">
      {syncing
        ? 'Syncing queued reports…'
        : `📶 ${queued} report${queued > 1 ? 's' : ''} queued offline — will send automatically when reconnected`}
    </div>
  );
}