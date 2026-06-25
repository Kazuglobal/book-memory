// Shared decorative SVG components for storybook pages

// Ornate vine filigree corner decoration for storybook pages
export const FiligreeCorner = ({ className }: { className?: string }) => (
  <svg
    className={className}
    viewBox="0 0 100 100"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M 12,12 L 85,12 M 12,12 L 12,85" strokeWidth="2.5" />
    <path d="M 12,12 Q 35,35 65,15 T 85,45" />
    <path d="M 12,12 Q 35,35 15,65 T 45,85" />
    <path d="M 12,12 C 28,28 38,48 28,68" />
    <path d="M 12,12 C 28,28 48,38 68,28" />
    <circle cx="12" cy="12" r="3.5" fill="currentColor" />
    <circle cx="85" cy="12" r="2.5" fill="currentColor" />
    <circle cx="12" cy="85" r="2.5" fill="currentColor" />
  </svg>
);
