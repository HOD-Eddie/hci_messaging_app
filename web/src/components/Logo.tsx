interface LogoProps {
  className?: string
  wordmark?: boolean
}

export function Logo({ className, wordmark = true }: LogoProps) {
  return (
    <a href="/" className={className} aria-label="HCI Messenger home">
      <svg
        width="36"
        height="36"
        viewBox="0 0 36 36"
        aria-hidden="true"
        focusable="false"
      >
        <rect width="36" height="36" rx="10" fill="var(--accent)" />
        <path
          d="M9 12.5A3.5 3.5 0 0112.5 9h11A3.5 3.5 0 0127 12.5v7a3.5 3.5 0 01-3.5 3.5H17l-5.2 4v-4H12a3 3 0 01-3-3v-7.5z"
          fill="var(--on-accent)"
        />
        <circle cx="14.5" cy="16" r="1.4" fill="var(--accent)" />
        <circle cx="18" cy="16" r="1.4" fill="var(--accent)" />
        <circle cx="21.5" cy="16" r="1.4" fill="var(--accent)" />
      </svg>
      {wordmark && <span>HCI Messenger</span>}
    </a>
  )
}
