export function BrandLogo({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <rect width="64" height="64" rx="14" fill="rgba(255,255,255,0.16)" stroke="rgba(255,255,255,0.34)" strokeWidth="2" />
      <path
        d="M14 21L34 14L50 25L45 48L18 46L14 21Z"
        fill="rgba(255,255,255,0.18)"
        stroke="#ffffff"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M29 15.8L38 47.4"
        stroke="#f7b067"
        strokeWidth="2.6"
        strokeDasharray="4 3"
        strokeLinecap="round"
      />
      <circle cx="14" cy="21" r="4" fill="#ffffff" />
      <circle cx="34" cy="14" r="4" fill="#f7b067" />
      <circle cx="50" cy="25" r="4" fill="#ffffff" />
      <circle cx="45" cy="48" r="4" fill="#ffffff" />
      <circle cx="18" cy="46" r="4" fill="#ffffff" />
    </svg>
  );
}

export function CompassRose({ size = 76 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label="Compass rose indicating North, South, East, West"
    >
      <circle cx="50" cy="50" r="32" fill="none" stroke="#145c43" strokeWidth="1" strokeDasharray="3 3" opacity="0.55" />
      <line x1="50" y1="14" x2="50" y2="86" stroke="#15221c" strokeWidth="1.2" />
      <line x1="18" y1="50" x2="82" y2="50" stroke="#15221c" strokeWidth="1.2" />
      <polygon points="50,15 44,44 50,39 56,44" fill="#145c43" />
      <polygon points="50,85 45,56 50,61 55,56" fill="#4f635a" />
      <text x="50" y="11" textAnchor="middle" fontSize="11" fontWeight="700" fill="#103c2c" fontFamily="serif">
        N
      </text>
      <text x="50" y="96" textAnchor="middle" fontSize="10" fontWeight="700" fill="#3a4c44" fontFamily="serif">
        S
      </text>
      <text x="90" y="53.5" textAnchor="middle" fontSize="10" fontWeight="700" fill="#3a4c44" fontFamily="serif">
        E
      </text>
      <text x="10" y="53.5" textAnchor="middle" fontSize="10" fontWeight="700" fill="#3a4c44" fontFamily="serif">
        W
      </text>
    </svg>
  );
}
