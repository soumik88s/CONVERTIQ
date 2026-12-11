export function BrandLogo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width="26"
        height="26"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="1.5"
          y="1.5"
          width="25"
          height="25"
          rx="4"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        <path
          d="M8.5 9.5H19.5M8.5 14H15.5M8.5 18.5H19.5"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="square"
        />
        <rect x="17.5" y="12.5" width="3" height="3" fill="currentColor" />
      </svg>
      <span className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
        CONVERTIQ
      </span>
    </span>
  );
}
