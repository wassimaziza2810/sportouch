// Static, lightweight ball illustration used for weak devices, reduced-motion
// users and while the lazy 3D scene loads. Original vector artwork per sport.
export default function HeroVisualFallback({ sport = 'football', className = '' }) {
  const isBasketball = sport === 'basketball';
  const isTennis = sport === 'tennis';

  return (
    <div className={`flex h-full w-full items-center justify-center ${className}`.trim()} aria-hidden="true">
      <svg viewBox="0 0 400 400" className="h-full w-full max-w-[520px]" role="presentation">
        <defs>
          <radialGradient id={`ball-${sport}-bg`} cx="34%" cy="28%" r="80%">
            {isBasketball ? (
              <>
                <stop offset="0%" stopColor="#f8a15f" />
                <stop offset="55%" stopColor="#ee6a1c" />
                <stop offset="100%" stopColor="#ad400d" />
              </>
            ) : isTennis ? (
              <>
                <stop offset="0%" stopColor="#eef59a" />
                <stop offset="55%" stopColor="#cfdf48" />
                <stop offset="100%" stopColor="#8ea322" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#fdf8ed" />
                <stop offset="60%" stopColor="#f0e5cf" />
                <stop offset="100%" stopColor="#cbb896" />
              </>
            )}
          </radialGradient>
        </defs>

        {/* Editorial orbit + accent disc behind the ball */}
        <circle cx="276" cy="112" r="64" fill="#ee6a1c" />
        <ellipse
          cx="200"
          cy="205"
          rx="176"
          ry="96"
          fill="none"
          stroke="#166140"
          strokeOpacity="0.55"
          strokeWidth="2.5"
          strokeDasharray="3 9"
          transform="rotate(-18 200 205)"
        />
        <path d="M36 322h112" stroke="#17150f" strokeWidth="3" strokeLinecap="round" />
        <circle cx="330" cy="300" r="9" fill="#166140" />

        {/* Ball */}
        <circle cx="200" cy="200" r="120" fill={`url(#ball-${sport}-bg)`} />
        {isBasketball && (
          <>
            <path d="M80 200h240" stroke="#17150f" strokeWidth="7" strokeLinecap="round" />
            <path d="M200 80v240" stroke="#17150f" strokeWidth="7" strokeLinecap="round" />
            <ellipse cx="124" cy="200" rx="44" ry="118" fill="none" stroke="#17150f" strokeWidth="6.5" />
            <ellipse cx="276" cy="200" rx="44" ry="118" fill="none" stroke="#17150f" strokeWidth="6.5" />
          </>
        )}
        {isTennis && (
          <>
            <path d="M88 152c62 44 150 46 224 2" fill="none" stroke="#fcf8f0" strokeWidth="11" strokeLinecap="round" />
            <path d="M88 250c62-44 150-46 224-2" fill="none" stroke="#fcf8f0" strokeWidth="11" strokeLinecap="round" />
            <circle cx="163" cy="126" r="10" fill="#ffffff" fillOpacity="0.65" />
          </>
        )}
        {!isBasketball && !isTennis && (
          <>
            <path d="M200 124l38 28-14 45h-48l-14-45z" fill="#1b1812" />
            <path d="M200 124l-16-42 46-8 8 50" fill="none" stroke="#1b1812" strokeWidth="5" />
            <path d="M238 152l48-22 15 46-39 21" fill="none" stroke="#1b1812" strokeWidth="5" />
            <path d="M224 197l26 44-42 22-28-37" fill="none" stroke="#1b1812" strokeWidth="5" />
            <path d="M176 197l-44 16-6-44 34-13" fill="none" stroke="#1b1812" strokeWidth="5" />
            <path d="M184 107l-44 8-12 44" fill="none" stroke="#1b1812" strokeWidth="5" />
            <circle cx="122" cy="160" r="13" fill="#1b1812" />
            <circle cx="282" cy="190" r="13" fill="#1b1812" />
            <circle cx="196" cy="282" r="13" fill="#1b1812" />
          </>
        )}
        <circle cx="200" cy="200" r="120" fill="none" stroke="#17150f" strokeOpacity="0.22" strokeWidth="3" />
        <ellipse cx="164" cy="146" rx="36" ry="22" fill="#ffffff" fillOpacity="0.2" transform="rotate(-28 164 146)" />
      </svg>
    </div>
  );
}
