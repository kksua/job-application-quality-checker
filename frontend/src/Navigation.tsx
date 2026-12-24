import type { ReactNode } from "react";

export function Navigation({
  children,
  onHome,
}: {
  onHome?: () => void;
  children?: ReactNode;
}) {
  return (
    <header className="site-bar">
      <div className="site-inner">
        <a href="#analyse" onClick={onHome} className="wordmark">
          Joblyst
        </a>
        {children}
      </div>
    </header>
  );
}
