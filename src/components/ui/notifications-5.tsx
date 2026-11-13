"use client"

import type { ReactNode } from "react"
import {
  CircleAlert,
  CircleCheck,
  Info,
  LoaderCircle,
  TriangleAlert,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"

export type NotificationVariant =
  | "loading"
  | "success"
  | "info"
  | "warning"
  | "error"

const config = {
  loading: { icon: LoaderCircle, accent: "text-foreground" },
  success: { icon: CircleCheck, accent: "text-success" },
  info: { icon: Info, accent: "text-foreground" },
  warning: { icon: TriangleAlert, accent: "text-warning" },
  error: { icon: CircleAlert, accent: "text-destructive" },
} satisfies Record<
  NotificationVariant,
  { icon: typeof CircleCheck; accent: string }
>

type NotificationsBlockProps = {
  variant: NotificationVariant
  title: string
  body: ReactNode
  dismissible?: boolean
  onDismiss?: () => void
  actions?: ReactNode
}

export default function NotificationsBlock({
  variant,
  title,
  body,
  dismissible = false,
  onDismiss,
  actions,
}: NotificationsBlockProps) {
  const { icon: Icon, accent } = config[variant]

  return (
    <section
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="flex items-start gap-3 rounded-lg border border-border bg-background p-4 text-foreground shadow-sm"
    >
      <Icon
        className={cn(
          "mt-0.5 size-5 shrink-0",
          variant === "loading" && "animate-spin",
          accent
        )}
        aria-hidden="true"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold">{title}</span>
          <div className="text-xs leading-relaxed text-muted-foreground">
            {body}
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2 pt-1">{actions}</div>}
      </div>
      {dismissible && onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="关闭提示"
          className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </section>
  )
}
