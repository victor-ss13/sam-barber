// The barber pole of DESIGN.md, the only thing with color. One drawing in the three places, hidden
// from screen readers. The movement is in BarberPole.module.scss
import type { CSSProperties } from "react";
import styles from "./BarberPole.module.scss";

// The header has fewer and wider stripes, to be read at 44px
const variants = {
  header: { period: 30, turns: 7 }, // 3 on load and 4 while a booking button is hovered
  large: { period: 18, turns: 4 },
  button: { period: 30, turns: 1 }, // one turn, repeated until the answer
} as const;

const body = { x: 6, y: 18, width: 28, height: 76 };
const slant = 16; // how much a stripe rises from one side to the other

export function BarberPole({ variant }: { variant: keyof typeof variants }) {
  const { period, turns } = variants[variant];
  const band = period / 4;
  // From one period above the window to what the longest turn brings into it
  const count = Math.ceil((body.height + slant + period * (turns + 2)) / period);
  const stripes = Array.from({ length: count }, (_, i) => body.y + (i - 1) * period);
  const points = (y: number) =>
    `${body.x},${y} ${body.x + body.width},${y - slant} ` +
    `${body.x + body.width},${y - slant + band} ${body.x},${y + band}`;
  const move = (n: number) => ({ "--turn": `${-n * period}px` }) as CSSProperties;

  return (
    <svg
      className={`${styles.pole} ${styles[variant]}`}
      viewBox="0 0 40 112"
      aria-hidden="true"
      focusable="false"
    >
      <rect className={styles.white} {...body} />
      {/* A nested svg cuts the stripes to the body, without an id that could repeat */}
      <svg {...body} viewBox={`${body.x} ${body.y} ${body.width} ${body.height}`}>
        {/* Two groups, so that the hover does not start the turn of the load again */}
        <g className={styles.first} style={move(variant === "header" ? 3 : turns)}>
          <g className={styles.again} style={move(4)}>
            {stripes.map((y) => (
              <g key={y}>
                <polygon className={styles.red} points={points(y)} />
                <polygon className={styles.blue} points={points(y + period / 2)} />
              </g>
            ))}
          </g>
        </g>
      </svg>
      <rect className={styles.cap} width="40" height="14" rx={variant === "large" ? 1.2 : 3} />
      <rect className={styles.cap} x="3" y="14" width="34" height="4" />
      <rect className={styles.cap} x="3" y="94" width="34" height="4" />
      <rect
        className={styles.cap}
        y="98"
        width="40"
        height="14"
        rx={variant === "large" ? 1.2 : 3}
      />
    </svg>
  );
}
