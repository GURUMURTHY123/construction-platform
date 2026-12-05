/**
 * Decorative construction-themed artwork for the login brand panel: a faint blueprint grid,
 * scaffolding cross-braces, and a skyline with a tower crane. Drawn in code, no external images.
 * Everything uses currentColor so the parent controls the tint.
 */
export function LoginArt() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="absolute inset-0 h-full w-full text-hero-ink"
      viewBox="0 0 600 800"
      preserveAspectRatio="xMidYMax slice"
    >
      <defs>
        <pattern id="blueprint-grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M40 0H0V40" fill="none" stroke="currentColor" strokeWidth="0.6" opacity="0.07" />
        </pattern>
        <pattern id="scaffold" width="80" height="80" patternUnits="userSpaceOnUse">
          <path
            d="M0 0H80V80H0Z M0 0L80 80 M80 0L0 80"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            opacity="0.06"
          />
        </pattern>
        <linearGradient id="fade-up" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.9" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
        <mask id="scaffold-mask">
          <rect width="600" height="800" fill="url(#fade-up)" />
        </mask>
      </defs>

      <rect width="600" height="800" fill="url(#blueprint-grid)" />
      <rect width="600" height="800" fill="url(#scaffold)" mask="url(#scaffold-mask)" />

      {/* Tower crane */}
      <g fill="none" stroke="currentColor" strokeWidth="2" opacity="0.18" strokeLinejoin="round">
        <path d="M430 800V250M450 800V250M430 330H450M430 410H450M430 490H450M430 570H450M430 650H450M430 730H450" />
        <path d="M430 330L450 410M430 410L450 490M430 490L450 570M430 570L450 650M430 650L450 730" />
        <path d="M250 250H590M430 200L450 250M440 190V250M440 190L270 250M440 190L560 250" />
        <path d="M280 250V310M276 310H284V322H276Z" />
        <path d="M555 250V270H585V250" />
      </g>
      <circle cx="440" cy="190" r="4" className="fill-brand" />

      {/* Skyline */}
      <g fill="currentColor" opacity="0.07">
        <rect x="30" y="610" width="70" height="190" />
        <rect x="110" y="540" width="90" height="260" />
        <rect x="210" y="650" width="60" height="150" />
        <rect x="290" y="590" width="80" height="210" />
        <rect x="470" y="620" width="70" height="180" />
        <rect x="550" y="680" width="50" height="120" />
      </g>
      <g stroke="currentColor" strokeWidth="1" opacity="0.1">
        <path d="M0 800H600" />
      </g>
    </svg>
  );
}
