import type { ReactNode } from "react";

type BadgeVariant = "navy" | "gold" | "pine" | "neutral";

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  navy: "bg-[#0B1628] text-[#F7F4EE] border-[#0B1628]",
  gold: "bg-[#F3ECDC] text-[#7A6234] border-[#DFCFA9]",
  pine: "bg-[#E8F0EC] text-[#234B3A] border-[#C5DAD0]",
  neutral: "bg-[#F2EFE8] text-[#526072] border-[#E6DFD3]",
};

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

export function Badge({
  children,
  variant = "neutral",
  className = "",
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
