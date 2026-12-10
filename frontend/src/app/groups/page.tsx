import { redirect } from "next/navigation";

export default function LegacyGroupsRedirect() {
  redirect("/app/groups");
}
