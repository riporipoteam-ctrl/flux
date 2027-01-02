import { SNOW_LOGO_DATA_URL } from "./snow-logo-data";

/**
 * Flux Rec lockup: exact snow logo + FLUX REC wordmark (Jost 700, stacked
 * like the rec.net REC ROOM lockup). No plate, no glow, flat on the surface.
 */
export function FluxRecLogo({
  size = 56,
  wordmark = true,
  className = "",
}: {
  size?: number;
  wordmark?: boolean;
  className?: string;
}) {
  return (
    <span className={`rn-lockup ${className}`} aria-label="Flux Rec">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={SNOW_LOGO_DATA_URL}
        alt=""
        width={size}
        height={Math.round(size * 1.07)}
        draggable={false}
        className="rn-lockup-mark"
      />
      {wordmark ? (
        <span className="rn-lockup-word" aria-hidden="true">
          <span>FLUX</span>
          <span>REC</span>
        </span>
      ) : null}
    </span>
  );
}

export { SNOW_LOGO_DATA_URL };
