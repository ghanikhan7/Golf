"use client";

import { useState } from "react";
import Link from "next/link";
import { Compass } from "lucide-react";
import { Modal } from "@/components/ui/Modal";

type LegalDocKey = "privacy" | "terms" | "financial" | null;

export function PublicFooter() {
  const [legalModal, setLegalModal] = useState<LegalDocKey>(null);

  return (
    <footer className="border-t border-[#1B3154] bg-[#0B1628] text-[#CBD5E1]">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#B89652]/60 bg-[#11223D] text-[#B89652]">
                <Compass className="h-4.5 w-4.5" />
              </span>
              <div>
                <span className="font-editorial block text-xl font-semibold tracking-wider text-[#FDFCF9]">
                  SQUEEZ Golf Trips
                </span>
                <span className="block text-[10px] tracking-[0.2em] text-[#B89652] uppercase">
                  Decide · Plan · Commit · Play · Pay · Remember
                </span>
              </div>
            </div>
            <p className="mt-4 max-w-md text-xs leading-relaxed text-[#9FB0C4]">
              A golfer-centered trip management system built to replace fragmented
              chats, ad-hoc spreadsheets, and forgotten compromises with explainable
              group decisions and transparent obligations.
            </p>
            <p className="mt-4 inline-block rounded-md border border-[#1B3154] bg-[#11223D] px-3 py-1.5 text-[11px] text-[#B89652]">
              Evaluation Preview · SQUEEZ never holds group funds · Sample golf &amp; destination inventory
            </p>
          </div>

          <div>
            <p className="text-[11px] font-semibold tracking-[0.18em] text-[#B89652] uppercase">
              Platform
            </p>
            <ul className="mt-4 space-y-2.5 text-xs">
              <li>
                <Link href="/#how-it-works" className="hover:text-[#FDFCF9]">
                  How SQUEEZ Works
                </Link>
              </li>
              <li>
                <Link href="/#discover" className="hover:text-[#FDFCF9]">
                  Featured Destinations
                </Link>
              </li>
              <li>
                <Link href="/#experiences" className="hover:text-[#FDFCF9]">
                  Product Benefits
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-[#FDFCF9]">
                  Demo Login &amp; Roles
                </Link>
              </li>
              <li>
                <Link href="/app" className="hover:text-[#FDFCF9]">
                  Open Trip Workspace
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-[11px] font-semibold tracking-[0.18em] text-[#B89652] uppercase">
              Contact &amp; Legal
            </p>
            <ul className="mt-4 space-y-2.5 text-xs">
              <li>Concierge: concierge@squeez.example</li>
              <li>Pinehurst Desk · North Carolina</li>
              <li>St Andrews Desk · Fife, Scotland</li>
              <li className="pt-2">
                <button
                  type="button"
                  onClick={() => setLegalModal("privacy")}
                  className="underline decoration-[#B89652]/50 underline-offset-4 hover:text-[#FDFCF9]"
                >
                  Privacy &amp; Note Scoping
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setLegalModal("terms")}
                  className="underline decoration-[#B89652]/50 underline-offset-4 hover:text-[#FDFCF9]"
                >
                  Prototype Terms of Use
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setLegalModal("financial")}
                  className="underline decoration-[#B89652]/50 underline-offset-4 hover:text-[#FDFCF9]"
                >
                  Non-Custodial Financial Policy
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[#1B3154] pt-6 text-[11px] text-[#8A99AE]">
          <p>© 2026–2027 SQUEEZ Golf Trips (Technical Evaluation Prototype).</p>
          <p>Grounded in BRD + PRD v2.0 · Local Luxury Architecture</p>
        </div>
      </div>

      <Modal
        open={legalModal !== null}
        onClose={() => setLegalModal(null)}
        title={
          legalModal === "privacy"
            ? "Privacy & Note Visibility Policy"
            : legalModal === "financial"
              ? "Direct-Pay Financial Disclosure"
              : "Evaluation Prototype Terms"
        }
      >
        <div className="space-y-3 text-sm leading-relaxed text-[#526072]">
          {legalModal === "privacy" ? (
            <>
              <p>
                Organizer-only voting notes are scoped strictly to authorized Group Owners and
                Admins, and are excluded from group exports and recap drafts.
              </p>
              <p>
                Uninvited visitors and guests cannot view private travel details, email addresses,
                voting notes, or any personal financial records.
              </p>
            </>
          ) : legalModal === "financial" ? (
            <>
              <p>
                SQUEEZ Golf Trips does not hold, move, or take custody of participant trip funds.
              </p>
              <p>
                Payment records describe transactions completed externally (e.g., Zelle,
                Venmo, wire, or direct resort payment) and prohibit storing raw card or
                bank account credentials.
              </p>
            </>
          ) : (
            <p>
              This application is a technical evaluation prototype built against the
              SQUEEZ Golf Trips BRD + PRD v2.0. Simulated course scoring, demo inventory,
              and demo authentication sessions are labeled clearly throughout the UI.
            </p>
          )}
        </div>
      </Modal>
    </footer>
  );
}
