import type { TravelMode } from "@/lib/trip-types";

type IllustrationProps = {
  className?: string;
};

export function ScrollBanner({
  title,
  subtitle,
  className,
}: {
  title: string;
  subtitle: string;
} & IllustrationProps) {
  const formattedTitle = title.toUpperCase();
  const displayTitle = formattedTitle.length > 28
    ? `${formattedTitle.slice(0, 25).trimEnd()}...`
    : formattedTitle;

  return (
    <svg
      aria-label={`${title}${subtitle ? `: ${subtitle}` : ""}`}
      className={["retro-scroll-banner", className].filter(Boolean).join(" ")}
      role="img"
      viewBox="0 0 440 110"
    >
      <path d="M26 30 4 20 9 55 4 88 34 78Z" fill="#E7363C" stroke="#090A0F" strokeWidth="2.2" />
      <path d="M414 30 436 20 431 55 436 88 406 78Z" fill="#F56438" stroke="#090A0F" strokeWidth="2.2" />
      <path d="M20 24 48 32 48 77 19 84 27 55Z" fill="#F56438" stroke="#090A0F" strokeWidth="2.2" />
      <path d="M420 24 392 32 392 77 421 84 413 55Z" fill="#E7363C" stroke="#090A0F" strokeWidth="2.2" />
      <path d="M48 13 Q220 2 392 13 L383 23 392 32 383 42 392 52 383 62 392 72 383 82 392 93 Q220 104 48 93 L57 82 48 72 57 62 48 52 57 42 48 32 57 23Z" fill="#FCAB20" stroke="#090A0F" strokeLinejoin="round" strokeWidth="2.2" />
      <path d="M62 20 Q220 11 378 20 L371 29 378 38 371 47 378 56 371 65 378 74 371 83 Q220 92 62 83 L69 74 62 65 69 56 62 47 69 38 62 29Z" fill="#181A22" stroke="#090A0F" strokeLinejoin="round" strokeWidth="2.2" />
      <path d="M57 30 65 35M383 30 375 35M57 73 65 68M383 73 375 68" fill="none" stroke="#F4EFE6" strokeLinecap="round" strokeOpacity=".78" strokeWidth="2.2" />
      <text
        fill="#F4EFE6"
        fontFamily="var(--font-space-grotesk), sans-serif"
        fontSize={displayTitle.length > 21 ? 16 : 21}
        fontWeight="800"
        letterSpacing="1.1"
        textAnchor="middle"
        x="220"
        y="52"
      >
        {displayTitle}
      </text>
      {subtitle && (
        <text
          fill="#FCAB20"
          fontFamily="var(--font-space-mono), monospace"
          fontSize={subtitle.length > 34 ? 8 : 9}
          fontWeight="700"
          letterSpacing="1.1"
          textAnchor="middle"
          x="220"
          y="69"
        >
          {subtitle.toUpperCase()}
        </text>
      )}
    </svg>
  );
}

export function AtlasCornerClouds({ className }: IllustrationProps) {
  return (
    <svg aria-hidden="true" className={className} preserveAspectRatio="none" viewBox="0 0 1000 500">
      {[0, 1, 2, 3].map((corner) => {
        const transform = [
          "translate(8 8)",
          "translate(992 8) scale(-1 1)",
          "translate(8 492) scale(1 -1)",
          "translate(992 492) scale(-1 -1)",
        ][corner];
        return (
          <g key={corner} transform={transform}>
            <path
              d="M3 62 C-1 48 8 37 22 37 C23 22 35 13 48 18 C58 1 82 4 89 21 C106 12 125 23 123 40 C139 42 146 55 140 68 L10 68Z"
              fill="#262B4A"
              stroke="#090A0F"
              strokeLinejoin="round"
              strokeWidth="2.2"
            />
            <path
              d="M8 55 C5 44 14 35 26 37 C27 24 39 17 49 22 C59 7 78 9 85 25 C101 17 117 26 117 41 C130 42 137 52 133 62"
              fill="#3E446E"
              stroke="#090A0F"
              strokeLinejoin="round"
              strokeWidth="2.2"
            />
            <path d="M29 34 Q33 22 45 24M61 21 Q75 15 83 29M91 36 Q105 30 112 42" fill="none" stroke="#59AC99" strokeLinecap="round" strokeOpacity=".3" strokeWidth="3" />
          </g>
        );
      })}
    </svg>
  );
}

export function CartoonCompassRose({ className }: IllustrationProps) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 128 158">
      <circle cx="64" cy="58" r="44" fill="#181A22" fillOpacity=".92" stroke="#090A0F" strokeWidth="2.2" />
      <circle cx="64" cy="58" r="38" fill="none" stroke="#FCAB20" strokeWidth="2.2" />
      <path d="M64 20 74 54 64 48 54 54Z" fill="#FCAB20" stroke="#090A0F" strokeLinejoin="round" strokeWidth="2.2" />
      <path d="M64 96 54 62 64 68 74 62Z" fill="#F4EFE6" stroke="#090A0F" strokeLinejoin="round" strokeWidth="2.2" />
      <path d="M26 58 60 48 54 58 60 68Z" fill="#F4EFE6" stroke="#090A0F" strokeLinejoin="round" strokeWidth="2.2" />
      <path d="M102 58 68 68 74 58 68 48Z" fill="#F56438" stroke="#090A0F" strokeLinejoin="round" strokeWidth="2.2" />
      <circle cx="64" cy="58" r="5" fill="#E7363C" stroke="#090A0F" strokeWidth="2.2" />
      <g fill="#FCAB20" fontFamily="var(--font-space-mono), monospace" fontSize="9" fontWeight="700" textAnchor="middle">
        <text x="64" y="10">N</text>
        <text x="116" y="61">E</text>
        <text x="64" y="112">S</text>
        <text x="12" y="61">W</text>
      </g>
      <path d="M27 137 Q48 130 68 137 T111 137" fill="none" stroke="#59AC99" strokeLinecap="round" strokeWidth="3" />
      <path d="M38 129 57 129 55 143 41 143Z" fill="#F56438" stroke="#090A0F" strokeLinejoin="round" strokeWidth="2.2" />
      <path d="M56 128 56 111 70 128Z" fill="#F4EFE6" stroke="#090A0F" strokeLinejoin="round" strokeWidth="2.2" />
      <path d="M57 131 69 131" stroke="#FCAB20" strokeWidth="2.2" />
    </svg>
  );
}

export function TravelModeIcon({
  mode,
  className,
}: {
  mode: TravelMode;
} & IllustrationProps) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 48 32">
      {mode === "train" && (
        <g stroke="#090A0F" strokeLinejoin="round" strokeWidth="2.2">
          <path d="M10 4 Q10 2 14 2 H34 Q38 2 38 6 V22 H10Z" fill="#59AC99" />
          <path d="M15 7H22V14H15ZM26 7H33V14H26Z" fill="#F4EFE6" />
          <path d="M15 18H33M15 22 10 29M33 22 38 29M19 24 16 28M29 24 32 28" fill="none" strokeLinecap="round" />
          <circle cx="17" cy="20" r="2" fill="#FCAB20" />
          <circle cx="31" cy="20" r="2" fill="#E7363C" />
        </g>
      )}
      {mode === "car" && (
        <g stroke="#090A0F" strokeLinejoin="round" strokeWidth="2.2">
          <path d="M6 20 9 12 Q10 10 13 10 H31 Q34 10 36 14 L41 18 V24 H6Z" fill="#F56438" />
          <path d="M13 11 11 18H23V11ZM26 11V18H37L33 12Q32 11 30 11Z" fill="#F4EFE6" />
          <circle cx="14" cy="24" r="4" fill="#181A22" />
          <circle cx="34" cy="24" r="4" fill="#181A22" />
          <circle cx="14" cy="24" r="1.5" fill="#FCAB20" stroke="none" />
          <circle cx="34" cy="24" r="1.5" fill="#FCAB20" stroke="none" />
        </g>
      )}
      {mode === "bus" && (
        <g stroke="#090A0F" strokeLinejoin="round" strokeWidth="2.2">
          <rect fill="#FCAB20" height="22" rx="4" width="36" x="6" y="5" />
          <path d="M11 9H19V16H11ZM22 9H30V16H22ZM33 9H37V16H33Z" fill="#F4EFE6" />
          <path d="M11 21H37" fill="none" />
          <circle cx="14" cy="25" r="3" fill="#181A22" />
          <circle cx="34" cy="25" r="3" fill="#181A22" />
        </g>
      )}
      {mode === "flight" && (
        <g stroke="#090A0F" strokeLinejoin="round" strokeWidth="2.2">
          <path d="M22 3 Q24 1 26 3 L29 13 42 19 Q44 21 41 22 L29 20 27 27 32 29 32 31 24 29 16 31 16 29 21 27 19 20 7 22 Q4 21 6 19 L19 13Z" fill="#E7363C" />
          <path d="m23 6 2 10M24 24l-1 3" fill="none" stroke="#FCAB20" strokeLinecap="round" />
        </g>
      )}
      {mode === "bike" && (
        <g stroke="#090A0F" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2">
          <circle cx="11" cy="23" r="6" fill="#181A22" />
          <circle cx="37" cy="23" r="6" fill="#181A22" />
          <path d="m11 23 8-11 8 11H11l6-8h12l8 8M16 12h5m8 0h5" fill="none" stroke="#59AC99" />
          <circle cx="19" cy="12" r="2" fill="#FCAB20" />
        </g>
      )}
      {mode === "walking" && (
        <g stroke="#090A0F" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2">
          <circle cx="25" cy="6" r="4" fill="#FCAB20" />
          <path d="m23 12 7 5-4 5m-4-8-5 7 6 3-3 6m10-8 5 5m-15-13 8 2" fill="none" stroke="#F4EFE6" />
          <path d="m13 29 3-1m16 2 4-1" fill="none" stroke="#F56438" />
        </g>
      )}
    </svg>
  );
}

export function EmptyStateIllustration({
  variant,
  className,
}: {
  variant: "trip" | "expense" | "settled";
} & IllustrationProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 180 120"
    >
      {variant === "trip" && (
        <g stroke="#090A0F" strokeLinejoin="round" strokeWidth="2.2">
          <path d="m44 40 14-14h61l17 15v55H44Z" fill="#F56438" />
          <path d="m58 26 15 15-15 14-14-14ZM119 26l-15 15 15 14 17-14Z" fill="#E7363C" />
          <path d="M58 54h61v39H58Z" fill="#FCAB20" />
          <path d="M58 54 71 42h37l11 12" fill="#F56438" />
          <path d="m70 64 10 7-5 10 12-3 8 9 2-12 12-5-11-4-3-12-7 10Z" fill="#59AC99" />
          <circle cx="90" cy="72" r="4" fill="#3E446E" />
          <path d="M73 94v8m36-8v8m-38 0h40" fill="none" strokeLinecap="round" />
          <path d="m32 47-8 5m120-5 8 5M35 89l-8 4m122-4 8 4" fill="none" stroke="#FCAB20" strokeLinecap="round" />
        </g>
      )}
      {variant === "expense" && (
        <g stroke="#090A0F" strokeLinejoin="round" strokeWidth="2.2">
          <path d="M36 55 119 28q8-3 11 5l12 38q3 8-5 11l-83 27q-8 3-11-5L31 66q-3-8 5-11Z" fill="#FCAB20" />
          <path d="m43 63 81-26 13 38-82 26Z" fill="#F4EFE6" />
          <path d="m48 64 71-23M55 73l20-7m-17 17 36-12m-32 21 25-8" fill="none" stroke="#3E446E" strokeDasharray="4 4" strokeLinecap="round" />
          <path d="m107 47 16-5 5 16" fill="none" stroke="#E7363C" strokeLinecap="round" />
          <circle cx="48" cy="61" r="3" fill="#181A22" />
          <path d="M83 29 88 18m10 7 8-10m-39 18-8-8" fill="none" stroke="#59AC99" strokeLinecap="round" />
        </g>
      )}
      {variant === "settled" && (
        <g stroke="#090A0F" strokeLinejoin="round" strokeWidth="2.2">
          <path d="m68 24 10-7 11 5 11-2 7 9 11 5 1 12 7 9-5 11 1 12-9 7-5 11-12 1-9 7-11-6-12 1-7-10-11-5-1-12-7-9 5-11-1-12 9-7 5-11Z" fill="#59AC99" />
          <path d="m67 60 12 12 30-31" fill="none" stroke="#F4EFE6" strokeLinecap="round" strokeWidth="5" />
          <path d="m42 45-9-6m100 28 10 5m-87 30-4 9m62-91 4-9" fill="none" stroke="#FCAB20" strokeLinecap="round" />
          <path d="M51 34h15m49 56h14" fill="none" stroke="#F56438" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}
