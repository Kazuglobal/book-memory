type PageTurnBookProps = {
  testId: string;
  className?: string;
  variant?: "hero" | "compact" | "cta";
  eyebrow: string;
  title: string;
  lines: string[];
};

export default function PageTurnBook({
  testId,
  className = "",
  variant = "hero",
  eyebrow,
  title,
  lines,
}: PageTurnBookProps) {
  return (
    <div
      data-testid={testId}
      className={`lp-book lp-book--${variant} ${className}`.trim()}
      aria-hidden="true"
    >
      <div className="lp-book__shadow" />
      <div className="lp-book__stack lp-book__stack--back" />
      <div className="lp-book__stack lp-book__stack--middle" />
      <div className="lp-book__spread">
        <div className="lp-book__page lp-book__page--left">
          <div className="lp-book__page-illustration lp-book__page-illustration--scene" />
          <div className="lp-book__caption">
            <span className="lp-book__eyebrow">{eyebrow}</span>
            <strong className="lp-book__title">{title}</strong>
          </div>
        </div>
        <div className="lp-book__page lp-book__page--right">
          <div className="lp-book__page-illustration lp-book__page-illustration--lines">
            {lines.map((line) => (
              <span key={line} className="lp-book__line">
                {line}
              </span>
            ))}
          </div>
        </div>
        <div className="lp-book__turning-page">
          <div className="lp-book__turning-front">
            <span className="lp-book__eyebrow">{eyebrow}</span>
            <strong className="lp-book__title">{title}</strong>
          </div>
          <div className="lp-book__turning-back">
            {lines.slice(0, 3).map((line) => (
              <span key={line} className="lp-book__line">
                {line}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
