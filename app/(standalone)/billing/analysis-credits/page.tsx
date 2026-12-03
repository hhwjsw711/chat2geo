import { redirect } from "next/navigation";

export default function AnalysisCreditsRedirectPage() {
  redirect("/billing/renew");
}
