import { redirect } from "next/navigation";

export default function LegacyDecideRedirect() {
  redirect("/app/decisions");
}
