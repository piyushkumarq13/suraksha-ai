const SEVERITY_STYLES = {
  critical: 'bg-alert-600 text-white',
  severe: 'bg-alert-500 text-white',
  moderate: 'bg-amber-400 text-base-900',
  minor: 'bg-amber-200 text-base-800',
};

const STATUS_STYLES = {
  active: 'bg-alert-100 text-alert-800',
  resolved: 'bg-safe-100 text-safe-700',
  false_alarm: 'bg-base-200 text-base-600',
  sent: 'bg-base-200 text-base-600',
  viewed: 'bg-amber-100 text-amber-800',
  claimed: 'bg-teal-100 text-teal-800',
  dismissed: 'bg-base-200 text-base-600',
  en_route: 'bg-amber-100 text-amber-800',
  on_scene: 'bg-teal-100 text-teal-800',
  completed: 'bg-safe-100 text-safe-700',
  idle: 'bg-base-200 text-base-600',
  returning: 'bg-base-200 text-base-600',
};

export function Badge({ kind, value }) {
  const label = String(value || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  const cls = (kind === 'severity' ? SEVERITY_STYLES : STATUS_STYLES)[value] || 'bg-base-200 text-base-600';
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      {label}
    </span>
  );
}

export function DisasterType({ type }) {
  const icons = {
    flood: '🌊',
    earthquake: '🏚️',
    landslide: '⛰️',
    cyclone: '🌀',
    fire: '🔥',
    other: '⚠️',
  };
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-base-700">
      <span aria-hidden>{icons[type] || icons.other}</span>
      {String(type).replace(/_/g, ' ')}
    </span>
  );
}