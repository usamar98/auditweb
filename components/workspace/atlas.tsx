import type { CSSProperties, ReactNode } from "react";

const imagery = {
  "--atlas-map": 'url("/maps/austin-streets.svg")',
  "--atlas-route": 'url("/maps/discovery-route.svg")',
} as CSSProperties;

export function Atlas({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  return (
    <div className={"wk-atlas " + className} style={imagery}>
      {children}
    </div>
  );
}
