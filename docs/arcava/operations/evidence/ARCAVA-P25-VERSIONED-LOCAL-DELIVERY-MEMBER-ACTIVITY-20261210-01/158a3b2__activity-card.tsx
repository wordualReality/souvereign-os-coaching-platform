import type { HTMLAttributes, ReactNode } from "react";

export type ActivityCardKind = "context" | "messages" | "material" | "progress" | "delivery";

type ActivityCardProps = {
  kind: ActivityCardKind;
  title?: string;
  children: ReactNode;
  as?: "article" | "fieldset" | "div";
} & HTMLAttributes<HTMLElement>;

export function ActivityCard({
  kind,
  title,
  children,
  as: Tag = "article",
  className,
  ...attrs
}: ActivityCardProps) {
  return (
    <Tag
      className={["client360-card", "activity-card", className].filter(Boolean).join(" ")}
      data-activity-card={kind}
      {...attrs}
    >
      {title ? (Tag === "fieldset" ? <legend>{title}</legend> : <h3>{title}</h3>) : null}
      {children}
    </Tag>
  );
}
