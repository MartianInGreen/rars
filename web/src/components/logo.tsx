export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label="RARS logo">
      <defs>
        <linearGradient id="rars-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366f1"/>
          <stop offset="1" stopColor="#a855f7"/>
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="url(#rars-g)"/>
      <g stroke="#fff" strokeWidth="3.2" strokeLinecap="round" opacity=".85">
        <path d="M22 9v8M32 9v8M42 9v8M22 47v8M32 47v8M42 47v8M9 22h8M9 32h8M9 42h8M47 22h8M47 32h8M47 42h8"/>
      </g>
      <rect x="17" y="17" width="30" height="30" rx="6" fill="#fff" fillOpacity=".18" stroke="#fff" strokeWidth="3"/>
      <path d="M28 25.5v13a1.5 1.5 0 0 0 2.3 1.3l10-6.5a1.5 1.5 0 0 0 0-2.6l-10-6.5A1.5 1.5 0 0 0 28 25.5z" fill="#fff"/>
    </svg>
  )
}
