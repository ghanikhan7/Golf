import { redirect } from "next/navigation";

export default function LegacyCommitRedirect() {
  redirect("/app/financials");
}
