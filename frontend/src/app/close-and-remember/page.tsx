import { redirect } from "next/navigation";

export default function LegacyCloseRedirect() {
  redirect("/app/memories");
}
