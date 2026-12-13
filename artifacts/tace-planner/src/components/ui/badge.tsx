import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "whitespace-nowrap shrink-0 inline-flex items-center rounded-none border px-2 py-0.5 text-xs font-medium transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-[#1D4ED8]/20 bg-[#EFF6FF] text-[#1D4ED8]",
        secondary:
          "border-[#E2E8F0] bg-[#F8F9FA] text-[#64748B]",
        destructive:
          "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]",
        outline: "border-[#E2E8F0] bg-white text-[#111827]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
