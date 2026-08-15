import { Link } from 'react-router-dom';

export function Logo({ onDark = false }) {
  return (
    <Link to="/" className="flex items-center gap-2">
      <span className="grid h-9 w-9 place-items-center rounded-lg bg-alert-600 text-lg font-extrabold text-white">
        S
      </span>
      <span className={`text-lg font-extrabold tracking-tight ${onDark ? 'text-white' : 'text-base-900'}`}>
        Suraksha
        <span className="text-teal-600"> AI</span>
      </span>
    </Link>
  );
}