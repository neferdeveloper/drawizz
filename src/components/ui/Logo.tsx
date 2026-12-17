export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="2" y="2" width="24" height="24" rx="7" fill="var(--chrome-active)" />
      <path
        d="M9 7.5h6.2a6.5 6.5 0 0 1 0 13H9v-13Z"
        stroke="var(--text)"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="20.6" cy="8.4" r="2.1" fill="var(--accent)" />
    </svg>
  );
}
