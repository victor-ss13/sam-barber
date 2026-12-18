import type { ReactNode } from "react";

// The region exists before the message does, so screen readers announce it.
export function ErrorMessage({ children }: { children?: ReactNode }) {
  return (
    <div role="alert" className="error-message">
      {children ? (
        <>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="2" />
            <path d="M10 5.5v5.5M10 13.5v1" stroke="currentColor" strokeWidth="2" />
          </svg>
          {children}
        </>
      ) : null}
    </div>
  );
}
