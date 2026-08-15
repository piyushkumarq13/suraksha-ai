import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

/** Lookup page — enter a tracking code to open the live report. Fully public. */
export function TrackPage() {
  const navigate = useNavigate();
  const [token, setToken] = useState('');

  const onSearch = (e) => {
    e.preventDefault();
    const t = token.trim();
    if (!t) return;
    navigate(`/track/${t.startsWith('trk_') ? t : `trk_${t}`}`);
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-teal-600 text-xl text-white" aria-hidden>📍</span>
        <div>
          <h1 className="text-2xl font-bold text-base-900">Track My Report</h1>
          <p className="mt-0.5 text-sm text-base-600">
            Enter the tracking code from your report (or open the shareable link). No account needed.
          </p>
        </div>
      </div>

      <form onSubmit={onSearch} className="card mt-6 flex flex-col gap-2 p-4 sm:flex-row sm:items-center">
        <input
          className="input flex-1"
          placeholder="e.g. trk_ab12cd34ef56"
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
        <button type="submit" className="btn btn-md btn-primary w-full shrink-0 sm:w-auto">Track</button>
      </form>
      <p className="mt-4 text-sm text-base-500">
        If you just reported, you were redirected to your live tracking page automatically.
      </p>
    </div>
  );
}