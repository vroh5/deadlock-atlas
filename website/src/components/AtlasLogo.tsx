export function AtlasLogo({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <rect width="36" height="36" rx="10" fill="url(#atlas-mark-bg)" />
      <path
        d="M18 6L28 18L18 30L8 18L18 6Z"
        stroke="#5ee6b0"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M18 11.5L23.2 18L18 24.5L12.8 18L18 11.5Z"
        fill="#5ee6b0"
        fillOpacity="0.22"
        stroke="#ffd166"
        strokeWidth="1.5"
      />
      <circle cx="18" cy="18" r="2.2" fill="#e9eef5" />
      <defs>
        <linearGradient id="atlas-mark-bg" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#13222a" />
          <stop offset="1" stopColor="#090f17" />
        </linearGradient>
      </defs>
    </svg>
  )
}
