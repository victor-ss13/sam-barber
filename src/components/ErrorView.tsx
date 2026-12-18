"use client";

import type { Dictionary } from "@/i18n/pt";

type ErrorViewProps = {
  labels: Dictionary["errors"];
  code?: string;
  onRetry: () => void;
};

export function ErrorView({ labels, code, onRetry }: ErrorViewProps) {
  return (
    <main id="main" className="container page">
      <h1>{labels.title}</h1>
      <p>{labels.unexpected}</p>
      {code ? (
        <p>
          {labels.code} {code}
        </p>
      ) : null}
      <button type="button" className="button" onClick={onRetry}>
        {labels.retry}
      </button>
    </main>
  );
}
