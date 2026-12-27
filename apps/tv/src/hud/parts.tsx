import type { ButtonHTMLAttributes, ReactNode } from "react";

export { Art, Deed, Face, Money, baht, useSecondsLeft } from "@siamsetthi/shared/src/ui";

export function Btn({
  children,
  tone,
  auto,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "go" | "no" | "quiet"; auto?: boolean; children: ReactNode }) {
  return (
    <button type="button" className={`btn ${tone ?? ""} ${className ?? ""}`} data-autofocus={auto ? "" : undefined} {...rest}>
      <span>{children}</span>
    </button>
  );
}
