import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';

/** District shelter management — live occupancy / capacity control. */
export function DistrictSheltersPage() {
  const { session } = useAuth();
  const [shelters, setShelters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // shelter id
  const [occupancy, setOccupancy] = useState('');
  const [capacity, setCapacity] = useState('');
  const [flash, setFlash] = useState('');

  const load = async () => {
    try {
      const res = await fetch('/api/public/shelters');
      setShelters(await res.json());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const save = async (id) => {
    const body = {};
    if (occupancy !== '') body.current_occupancy = Number(occupancy);
    if (capacity !== '') body.capacity = Number(capacity);
    try {
      const res = await fetch(`/api/district/shelters/${id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Update failed');
      setShelters((prev) => prev.map((s) => (s.id === id ? { ...s, ...d } : s)));
      setEditing(null);
      setOccupancy('');
      setCapacity('');
      setFlash(`Shelter #${id} updated.`);
      setTimeout(() => setFlash(''), 2500);
    } catch (err) {
      setFlash(err.message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="border-b border-base-200 px-5 py-4">
          <h2 className="flex items-center gap-2 font-semibold text-base-900">
            <span aria-hidden>🏠</span> Shelter management
          </h2>
          <p className="text-xs text-base-500">Live occupancy / capacity control across district shelters.</p>
        </div>
        {flash && <p className="border-b border-base-200 bg-safe-50 px-5 py-2 text-xs font-medium text-safe-700">{flash}</p>}

        {loading ? (
          <p className="px-5 py-6 text-sm text-base-400">Loading shelters…</p>
        ) : (
          <div className="grid gap-4 p-4 md:grid-cols-2 md:p-5">
            {shelters.map((s) => {
              const pct = s.capacity > 0 ? Math.round((s.current_occupancy / s.capacity) * 100) : 0;
              const isFull = pct >= 85;
              return (
                <div key={s.id} className="card p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-base-900">{s.name}</h3>
                      <p className="mt-0.5 text-xs text-base-500">📍 {s.location_lat?.toFixed(4)}, {s.location_lng?.toFixed(4)}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${isFull ? 'bg-alert-100 text-alert-800' : 'bg-safe-100 text-safe-700'}`}>
                      {pct}% full
                    </span>
                  </div>
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-base-100">
                    <div className={`h-full rounded-full ${isFull ? 'bg-alert-500' : 'bg-teal-500'}`} style={{ width: `${Math.min(100, pct)}%` }} />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-sm text-base-600">
                    <span>{s.current_occupancy} / {s.capacity} occupied</span>
                    <span className="font-medium text-teal-700">{s.available_capacity} free</span>
                  </div>

                  {editing === s.id ? (
                    <div className="mt-4 rounded-xl bg-base-50 p-3">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="label">Occupancy</label>
                          <input className="input" type="number" min="0" placeholder={String(s.current_occupancy)} value={occupancy} onChange={(e) => setOccupancy(e.target.value)} />
                        </div>
                        <div>
                          <label className="label">Capacity</label>
                          <input className="input" type="number" min="0" placeholder={String(s.capacity)} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
                        </div>
                      </div>
                      <div className="mt-3 flex gap-2">
                        <button onClick={() => save(s.id)} className="btn btn-md btn-teal flex-1">Save</button>
                        <button onClick={() => { setEditing(null); setOccupancy(''); setCapacity(''); }} className="btn btn-md btn-outline flex-1">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <button onClick={() => setEditing(s.id)} className="btn btn-md btn-outline mt-4 w-full">
                      Update occupancy
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}