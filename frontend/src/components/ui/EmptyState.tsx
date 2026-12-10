import type { ReactNode } from "react";
import { Compass } from "lucide-react";

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="rounded-xl border border-dashed border-[#D8CEBE] bg-[#FDFCF9] px-6 py-10 text-center">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#F3ECDC] text-[#8A7344]">
        <Compass className="h-5 w-5" />
      </div>
      <h3 className="font-editorial mt-3 text-xl font-semibold text-[#132033]">
        {title}
      </h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-[#526072]">
        {description}
      </p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}
