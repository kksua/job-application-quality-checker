import type { ReactNode } from "react";

export function Navigation({ children }: { children?: ReactNode }) {
  return (
    <header className="site-bar">
      <div className="site-inner">
        <a href="#analyse" className="wordmark">
          Joblyst
        </a>
        {children}
      </div>
    </header>
  );
}
