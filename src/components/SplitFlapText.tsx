import type { CSSProperties } from "react";

type SplitFlapTextProps = {
  value: string;
  tone?: "gold" | "ink";
  className?: string;
};

export default function SplitFlapText({
  value,
  tone = "gold",
  className = "",
}: SplitFlapTextProps) {
  const characters = Array.from(value.toLocaleUpperCase("en-US"));

  return (
    <span aria-label={value} className={`split-flap-display split-flap-${tone} ${className}`} role="img">
      {characters.map((character, index) => (
        <span
          aria-hidden="true"
          className={`split-flap-tile${character === " " ? " split-flap-space" : ""}`}
          key={`${index}-${character}`}
          style={{ "--flap-index": index } as CSSProperties}
        >
          <span>{character === " " ? "\u00a0" : character}</span>
        </span>
      ))}
    </span>
  );
}
