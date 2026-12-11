"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Send, Sparkles } from "lucide-react";
import { api, ApiClientError } from "@/lib/api";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";

const STARTER_QUESTIONS = [
  "Which demo packages best fit our trip budget and walking-golf character?",
  "What trade-offs should I consider between SQUEEZ partner packages and the external alternative?",
  "What key information is still missing from our group before locking the destination?",
];

interface AITripAssistantPanelProps {
  tripId: string;
  tripTitle: string;
}

export function AITripAssistantPanel({ tripId, tripTitle }: AITripAssistantPanelProps) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Awaited<ReturnType<typeof api.getAIStatus>> | null>(null);
  const [response, setResponse] = useState<
    Awaited<ReturnType<typeof api.askAITripAssistant>> | null
  >(null);

  useEffect(() => {
    setResponse(null);
    setError(null);
    api
      .getAIStatus()
      .then(setStatus)
      .catch(() => setStatus(null));
  }, [tripId]);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.askAITripAssistant(tripId, trimmed);
      setResponse(res);
      setQuestion("");
      api.getAIStatus().then(setStatus).catch(() => {});
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "AI Planning Assistant is temporarily unavailable.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(question);
  };

  return (
    <Card className="border-2 border-[#B89652]/40">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B1628] text-[#B89652]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <CardTitle>AI Trip Planning Assistant</CardTitle>
              <CardDescription>
                Compare packages, trade-offs, and missing group inputs for{" "}
                <strong>{tripTitle}</strong>.
              </CardDescription>
            </div>
          </div>
          {status ? (
            <Badge variant={status.available ? "pine" : "gold"}>
              {status.available
                ? `AI Ready · ${status.daily_limit_user - status.daily_used_user} left today`
                : status.is_expired
                  ? "Demo Window Expired"
                  : "AI Paused"}
            </Badge>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {status && !status.available && status.reason ? (
          <div className="flex items-start gap-2 rounded-xl border border-[#DFCFA9] bg-[#F3ECDC]/70 px-3.5 py-2.5 text-xs text-[#6E5629]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{status.reason}</span>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {STARTER_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading || (status !== null && !status.available)}
              onClick={() => void ask(q)}
              className="rounded-full border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-1.5 text-left text-[11px] font-medium text-[#132033] hover:border-[#B89652] disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about budget fit, dates, package trade-offs, or missing group inputs..."
            disabled={loading || (status !== null && !status.available)}
            className="flex-1 rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2 text-xs focus:border-[#B89652] focus:outline-none disabled:opacity-50"
          />
          <Button
            type="submit"
            variant="primary"
            size="sm"
            loading={loading}
            disabled={!question.trim() || (status !== null && !status.available)}
          >
            <Send className="h-3.5 w-3.5 text-[#B89652]" />
            Ask AI
          </Button>
        </form>

        {error ? (
          <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
            {error}
          </div>
        ) : null}

        {response ? (
          <div className="space-y-3 rounded-xl border border-[#E6DFD3] bg-[#F7F4EE]/70 p-4 text-xs">
            <p className="leading-relaxed text-[#132033]">{response.answer}</p>

            {response.recommendations.length > 0 ? (
              <div>
                <p className="font-semibold text-[#0B1628]">Recommendations</p>
                <ul className="mt-1 space-y-1 text-[#526072]">
                  {response.recommendations.map((item) => (
                    <li key={item}>• {item}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {response.trade_offs.length > 0 ? (
              <div>
                <p className="font-semibold text-[#0B1628]">Trade-offs</p>
                <ul className="mt-1 space-y-1 text-[#526072]">
                  {response.trade_offs.map((item) => (
                    <li key={item}>• {item}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {response.missing_information.length > 0 ? (
              <div>
                <p className="font-semibold text-[#8A7344]">Missing Information to Confirm</p>
                <ul className="mt-1 space-y-1 text-[#6E5629]">
                  {response.missing_information.map((item) => (
                    <li key={item}>• {item}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <p className="border-t border-[#E6DFD3] pt-2 text-[11px] text-[#7C8DA3]">
              {response.disclaimer}
            </p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
