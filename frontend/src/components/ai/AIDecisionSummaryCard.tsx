"use client";

import { useState } from "react";
import { Lock, Sparkles } from "lucide-react";
import { api, ApiClientError } from "@/lib/api";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";

interface AIDecisionSummaryCardProps {
  decisionId: string;
  canViewOrganizerBrief: boolean;
  onApplyRationale?: (draft: string) => void;
}

export function AIDecisionSummaryCard({
  decisionId,
  canViewOrganizerBrief,
  onApplyRationale,
}: AIDecisionSummaryCardProps) {
  const [loadingAudience, setLoadingAudience] = useState<"group" | "organizer" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<
    Awaited<ReturnType<typeof api.generateAIDecisionSummary>> | null
  >(null);

  const runSummary = async (audience: "group" | "organizer") => {
    setLoadingAudience(audience);
    setError(null);
    try {
      const res = await api.generateAIDecisionSummary(decisionId, audience);
      setSummary(res);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Could not generate AI decision summary.",
      );
    } finally {
      setLoadingAudience(null);
    }
  };

  return (
    <Card className="border-2 border-[#B89652]/40">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B1628] text-[#B89652]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <CardTitle>AI Decision Summary</CardTitle>
              <CardDescription>
                Synthesize voting results, top reasons, trade-offs, and blockers without exposing
                private notes to the group.
              </CardDescription>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              loading={loadingAudience === "group"}
              onClick={() => void runSummary("group")}
            >
              <Sparkles className="h-3.5 w-3.5 text-[#8A7344]" />
              Group-Safe Summary
            </Button>
            {canViewOrganizerBrief ? (
              <Button
                size="sm"
                variant="primary"
                loading={loadingAudience === "organizer"}
                onClick={() => void runSummary("organizer")}
              >
                <Lock className="h-3.5 w-3.5 text-[#B89652]" />
                Private Organizer Brief
              </Button>
            ) : null}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-xs">
        {error ? (
          <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-[#991B1B]">
            {error}
          </div>
        ) : null}

        {summary ? (
          <div className="space-y-3 rounded-xl border border-[#E6DFD3] bg-[#F7F4EE]/70 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={summary.audience === "organizer" ? "gold" : "pine"}>
                {summary.audience === "organizer"
                  ? "Private Organizer Brief (Unattributed Themes)"
                  : "Group-Safe Summary (No Private Notes)"}
              </Badge>
            </div>

            <div>
              <p className="font-semibold text-[#0B1628]">Result &amp; Participation</p>
              <p className="mt-0.5 text-[#132033]">{summary.decision_result}</p>
              <p className="mt-0.5 text-[#526072]">{summary.participation_summary}</p>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <p className="font-semibold text-[#234B3A]">Strongest Reasons</p>
                <ul className="mt-1 space-y-1 text-[#526072]">
                  {summary.strongest_reasons.map((r) => (
                    <li key={r}>• {r}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="font-semibold text-[#8A7344]">Key Trade-offs</p>
                <ul className="mt-1 space-y-1 text-[#526072]">
                  {summary.trade_offs.map((t) => (
                    <li key={t}>• {t}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="font-semibold text-[#991B1B]">Blockers &amp; Constraints</p>
                <ul className="mt-1 space-y-1 text-[#526072]">
                  {summary.blockers.map((b) => (
                    <li key={b}>• {b}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="rounded-lg border border-[#DFCFA9] bg-[#FDFCF9] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-[#0B1628]">Suggested Organizer Rationale Draft</p>
                {canViewOrganizerBrief && onApplyRationale ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onApplyRationale(summary.organizer_rationale_draft)}
                  >
                    Use as Draft Rationale
                  </Button>
                ) : null}
              </div>
              <p className="mt-1 leading-relaxed text-[#526072]">
                {summary.organizer_rationale_draft}
              </p>
            </div>

            <p className="text-[11px] text-[#7C8DA3]">{summary.disclaimer}</p>
          </div>
        ) : (
          <p className="text-[#526072]">
            Click a summary button above to generate a grounded AI synthesis of this decision. AI
            never casts votes or finalizes decisions automatically.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
