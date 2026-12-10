import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonVariant = "primary" | "secondary" | "gold" | "forest" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "bg-[#0B1628] text-[#FDFCF9] hover:bg-[#11223D] border border-[#0B1628]",
  secondary:
    "bg-[#FDFCF9] text-[#132033] hover:bg-[#F3ECDC]/60 border border-[#E6DFD3] hover:border-[#B89652]",
  gold: "bg-[#B89652] text-[#0B1628] hover:bg-[#C6A562] border border-[#B89652] font-semibold",
  forest: "bg-[#163326] text-[#FDFCF9] hover:bg-[#234B3A] border border-[#163326]",
  ghost: "bg-transparent text-[#526072] hover:bg-[#ECE6DA]/60 hover:text-[#132033] border border-transparent",
  danger: "bg-[#991B1B] text-[#FDFCF9] hover:bg-[#7F1D1D] border border-[#991B1B]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "px-3 py-1.5 text-xs",
  md: "px-4 py-2 text-sm",
  lg: "px-5 py-2.5 text-sm",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export function Button({
  children,
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  className = "",
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B89652] disabled:cursor-not-allowed disabled:opacity-55 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {loading ? (
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : null}
      {children}
    </button>
  );
}
