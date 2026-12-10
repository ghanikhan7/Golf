import Link from "next/link";
import { ArrowLeft, CheckCircle2, Database, Layers } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";

interface ModuleShellProps {
  phase: string;
  title: string;
  subtitle: string;
  domainModels: string[];
  plannedCapabilities: string[];
  note?: string;
}

export function ModuleShell({
  phase,
  title,
  subtitle,
  domainModels,
  plannedCapabilities,
  note,
}: ModuleShellProps) {
  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[#1B3154] bg-[#0B1628] px-6 py-7 text-[#F7F4EE] sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#B89652] uppercase">
            {phase}
          </p>
          <Badge variant="gold">Foundation Ready · Next Task</Badge>
        </div>
        <h1 className="font-editorial mt-2 text-3xl font-semibold tracking-tight text-[#FDFCF9] sm:text-4xl">
          {title}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#CBD5E1]">
          {subtitle}
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-2 text-[#8A7344]">
              <Layers className="h-4 w-4" />
              <span className="text-xs font-semibold tracking-wider uppercase">
                Planned Module Capabilities
              </span>
            </div>
            <CardTitle className="mt-1">Module Scope</CardTitle>
            <CardDescription>
              The navigation route, layout shell, and underlying SQLAlchemy schema
              are wired. Interactive workflows will be implemented in an upcoming
              task.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3">
              {plannedCapabilities.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-3 rounded-lg border border-[#E6DFD3] bg-[#F7F4EE]/70 px-4 py-3 text-sm text-[#132033]"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#234B3A]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            {note ? (
              <div className="mt-4 rounded-lg border border-[#DFCFA9] bg-[#F3ECDC]/60 px-4 py-3 text-xs leading-relaxed text-[#6E5629]">
                {note}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-[#8A7344]">
              <Database className="h-4 w-4" />
              <span className="text-xs font-semibold tracking-wider uppercase">
                Backend Schema
              </span>
            </div>
            <CardTitle className="mt-1">Domain Models Ready</CardTitle>
            <CardDescription>
              ORM tables initialized and covered by Pytest model tests.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {domainModels.map((model) => (
                <Badge key={model} variant="navy">
                  {model}
                </Badge>
              ))}
            </div>
            <div className="border-t border-[#E6DFD3] pt-4">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#11223D] transition-colors hover:text-[#8A7344]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Return to Home Dashboard
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
