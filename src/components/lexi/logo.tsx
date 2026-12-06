export function LogoSymbol({
  className = "",
  decorative = true,
}: {
  className?: string;
  decorative?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 96 96"
      className={`logo-symbol ${className}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "LEXI BRIDGE logo"}
      aria-hidden={decorative ? true : undefined}
    >
      <path d="M12 17v59h29v-7H19V17h-7Z" fill="currentColor" />
      <path
        d="M27 22c8 0 14 3 21 8 10-7 21-10 36-8v38c-14-2-25 1-36 9-6-5-13-8-21-9V22Z"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinejoin="miter"
      />
      <path
        d="M48 30v30M27 53c8 0 14 3 21 8 11-8 22-11 36-9M31 46h49M34 46c3-15 34-15 43 0M37 46v8M73 46v8"
        stroke="currentColor"
        strokeWidth="3"
      />
    </svg>
  );
}
export function HeroLogo() {
  return (
    <div className="hero-logo">
      <LogoSymbol decorative={false} />
      <p className="logo-name">LEXI BRIDGE</p>
      <span className="logo-divider" />
    </div>
  );
}
