// Style preview SVG components for the 12 illustration styles.
// Each renders a 64x64 decorative SVG thumbnail.

export function WatercolorPreview({ className = "" }: { className?: string }) {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" className={className}>
      <circle cx="32" cy="32" r="24" fill="#B8D4E3" opacity="0.4" />
      <circle cx="28" cy="28" r="18" fill="#8BB8D0" opacity="0.3" />
      <circle cx="36" cy="34" r="16" fill="#A7C7D8" opacity="0.35" />
      <path d="M20 44c4-8 12-16 24-12" stroke="#5A9AB5" strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.6" />
    </svg>
  );
}

export function StorybookPreview({ className = "" }: { className?: string }) {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" className={className}>
      <rect x="12" y="8" width="40" height="48" rx="4" fill="#F5E6C8" stroke="#C48E3B" strokeWidth="1.5" />
      <rect x="16" y="12" width="32" height="24" rx="2" fill="#E8D5B0" />
      <circle cx="28" cy="22" r="4" fill="#C48E3B" opacity="0.6" />
      <path d="M16 30l8-6 6 4 10-8 8 10" fill="#4A7C59" opacity="0.3" />
      <line x1="18" y1="42" x2="46" y2="42" stroke="#C48E3B" strokeWidth="1" opacity="0.5" />
      <line x1="18" y1="46" x2="38" y2="46" stroke="#C48E3B" strokeWidth="1" opacity="0.5" />
    </svg>
  );
}

export function ShowaRetroPreview({ className = "" }: { className?: string }) {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" className={className}>
      <rect x="8" y="8" width="48" height="48" rx="2" fill="#F0E0C0" />
      <rect x="12" y="12" width="40" height="40" rx="1" fill="none" stroke="#8B6914" strokeWidth="1" opacity="0.4" />
      <circle cx="32" cy="28" r="10" fill="none" stroke="#C0392B" strokeWidth="1.5" opacity="0.6" />
      <line x1="16" y1="44" x2="48" y2="44" stroke="#8B6914" strokeWidth="0.8" opacity="0.3" />
    </svg>
  );
}

export function UkiyoePreview({ className = "" }: { className?: string }) {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" className={className}>
      <rect x="6" y="6" width="52" height="52" rx="2" fill="#F5ECD7" />
      <path d="M16 48c8-12 16-30 32-36" stroke="#2D4A22" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <circle cx="44" cy="16" r="8" fill="#C0392B" opacity="0.3" />
      <path d="M12 52c6-4 14-20 20-28" stroke="#1A3A12" strokeWidth="1.5" fill="none" opacity="0.5" />
    </svg>
  );
}

export function MangaPreview({ className = "" }: { className?: string }) {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" className={className}>
      <rect x="6" y="6" width="52" height="52" rx="1" fill="#FFF" stroke="#222" strokeWidth="2" />
      <line x1="32" y1="6" x2="32" y2="58" stroke="#222" strokeWidth="1.5" />
      <line x1="6" y1="32" x2="58" y2="32" stroke="#222" strokeWidth="1.5" />
      <circle cx="20" cy="20" r="6" fill="#EEE" stroke="#222" strokeWidth="1" />
      <path d="M40 40l10 10" stroke="#222" strokeWidth="2" strokeLinecap="round" />
      <rect x="38" y="10" width="16" height="8" rx="4" fill="#222" opacity="0.1" />
    </svg>
  );
}

export function OilPaintingPreview({ className = "" }: { className?: string }) {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" className={className}>
      <rect x="4" y="4" width="56" height="56" rx="3" fill="#3D2B1F" />
      <rect x="8" y="8" width="48" height="48" rx="2" fill="#6B4423" opacity="0.6" />
      <ellipse cx="32" cy="30" rx="18" ry="14" fill="#8B6914" opacity="0.5" />
      <ellipse cx="28" cy="28" rx="12" ry="10" fill="#C4A035" opacity="0.4" />
      <path d="M14 44c8-4 20-8 36-2" stroke="#DAA520" strokeWidth="3" fill="none" opacity="0.5" strokeLinecap="round" />
    </svg>
  );
}

export function PencilSketchPreview({ className = "" }: { className?: string }) {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" className={className}>
      <rect x="4" y="4" width="56" height="56" rx="2" fill="#FAFAFA" />
      <path d="M16 48c4-8 8-20 16-28s12-8 16-4" stroke="#666" strokeWidth="1.5" fill="none" strokeLinecap="round" />
      <path d="M20 44c2-6 6-14 12-20" stroke="#999" strokeWidth="1" fill="none" opacity="0.5" />
      <circle cx="44" cy="18" r="6" fill="none" stroke="#888" strokeWidth="1" strokeDasharray="2 2" />
    </svg>
  );
}

export function PixelArtPreview({ className = "" }: { className?: string }) {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" className={className}>
      <rect x="0" y="0" width="64" height="64" fill="#1A1A2E" />
      {[0, 1, 2, 3].map((row) =>
        [0, 1, 2, 3].map((col) => (
          <rect
            key={`${row}-${col}`}
            x={16 + col * 8}
            y={16 + row * 8}
            width="7"
            height="7"
            fill={
              (row + col) % 3 === 0 ? "#E94560" :
              (row + col) % 3 === 1 ? "#0F3460" : "#16213E"
            }
          />
        ))
      )}
    </svg>
  );
}

export function AnimeFantasyPreview({ className = "" }: { className?: string }) {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" className={className}>
      <rect x="0" y="0" width="64" height="64" fill="#E8F4FD" rx="4" />
      <ellipse cx="32" cy="48" rx="28" ry="12" fill="#7BC67E" opacity="0.4" />
      <circle cx="24" cy="20" r="10" fill="#B5D8EB" opacity="0.6" />
      <circle cx="40" cy="16" r="8" fill="#D4E8F5" opacity="0.5" />
      <path d="M20 36c4-4 8-8 12-6s8 6 12 4" stroke="#5DAE5F" strokeWidth="2" fill="none" strokeLinecap="round" />
      <circle cx="48" cy="12" r="3" fill="#FFD93D" opacity="0.7" />
    </svg>
  );
}

export function InkWashPreview({ className = "" }: { className?: string }) {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" className={className}>
      <rect x="0" y="0" width="64" height="64" fill="#F5F0E8" rx="2" />
      <path d="M12 52c8-16 16-32 24-36s12 4 16 12" stroke="#333" strokeWidth="2.5" fill="none" strokeLinecap="round" opacity="0.7" />
      <circle cx="40" cy="18" r="6" fill="#333" opacity="0.15" />
      <path d="M8 56c10-8 24-20 32-24" stroke="#555" strokeWidth="1" fill="none" opacity="0.3" />
    </svg>
  );
}

export function CrayonPreview({ className = "" }: { className?: string }) {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" className={className}>
      <rect x="0" y="0" width="64" height="64" fill="#FFFBF0" rx="4" />
      <circle cx="24" cy="24" r="12" fill="#FF6B6B" opacity="0.5" />
      <circle cx="40" cy="28" r="10" fill="#4ECDC4" opacity="0.5" />
      <circle cx="32" cy="40" r="11" fill="#FFE66D" opacity="0.5" />
      <path d="M10 54c8-4 20-8 44-6" stroke="#FF6B6B" strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.6" />
    </svg>
  );
}

export function PopArtPreview({ className = "" }: { className?: string }) {
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" className={className}>
      <rect x="0" y="0" width="64" height="64" fill="#FFE500" />
      <circle cx="32" cy="32" r="20" fill="#FF1744" />
      <circle cx="32" cy="32" r="14" fill="#FFE500" />
      <circle cx="32" cy="32" r="8" fill="#2979FF" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <circle key={i} cx={12 + i * 9} cy={8} r="2" fill="#333" opacity="0.3" />
      ))}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <circle key={`b-${i}`} cx={12 + i * 9} cy={56} r="2" fill="#333" opacity="0.3" />
      ))}
    </svg>
  );
}
