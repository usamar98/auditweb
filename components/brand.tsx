export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="pa-brand">
      <svg
        width="35"
        height="35"
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
      >
        <rect width="36" height="36" rx="9" fill="#0B785D" />
        <path d="m7.5 23.4 9.3-16.1h5.9l-9.3 16.1z" fill="#E2FFAB" />
        <path d="m16.8 24.1 6-10.4h5.8l-6 10.4z" fill="white" />
        <path d="M11 28.4h14.2l2-3.5H13z" fill="#80DDAF" />
      </svg>
      {!compact && <span>SiteToPitch</span>}
    </span>
  );
}
