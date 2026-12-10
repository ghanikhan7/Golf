"use client";

import type { ReactNode } from "react";

export interface TabOption {
  id: string;
  label: string;
  badge?: string | number;
}

interface TabsProps {
  tabs: TabOption[];
  activeTab: string;
  onChange: (id: string) => void;
  rightSlot?: ReactNode;
}

export function Tabs({ tabs, activeTab, onChange, rightSlot }: TabsProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6DFD3]">
      <div
        className="flex max-w-full flex-nowrap gap-1 overflow-x-auto whitespace-nowrap"
        role="tablist"
      >
        {tabs.map((tab) => {
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(tab.id)}
              className={`relative inline-flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-xs font-medium transition-colors sm:gap-2 sm:px-4 sm:py-3 sm:text-sm ${
                active
                  ? "text-[#0B1628]"
                  : "text-[#526072] hover:text-[#132033]"
              }`}
            >
              <span>{tab.label}</span>
              {tab.badge !== undefined ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    active
                      ? "bg-[#0B1628] text-[#F7F4EE]"
                      : "bg-[#ECE6DA] text-[#526072]"
                  }`}
                >
                  {tab.badge}
                </span>
              ) : null}
              {active ? (
                <span className="absolute right-0 bottom-0 left-0 h-0.5 bg-[#B89652]" />
              ) : null}
            </button>
          );
        })}
      </div>
      {rightSlot ? <div className="pb-2">{rightSlot}</div> : null}
    </div>
  );
}
