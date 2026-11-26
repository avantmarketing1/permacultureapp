export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <defs>
        <linearGradient id="canopy-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8fbf5a" />
          <stop offset="1" stopColor="#24503a" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill="url(#canopy-g)" />
      <path d="M24 9c-7 0-12 5.2-12 11.4 0 3.4 1.6 6.3 4.2 8.2-.3-4.6 2.6-8.6 7.8-10.4-3.7 2.7-5.7 6.2-5.6 10.6 1.7.7 3.6 1.1 5.6 1.1 7 0 12-5 12-11.4C36 14.3 31 9 24 9Z" fill="#f4f1e8" />
      <path d="M24 30v9" stroke="#f4f1e8" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M17 39h14" stroke="#f4f1e8" strokeWidth="2.6" strokeLinecap="round" opacity=".7" />
    </svg>
  );
}
