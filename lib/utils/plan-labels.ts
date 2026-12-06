const PLAN_LABELS_ZH: Record<string, string> = {
  trial: "免费试用",
  free: "免费版",
  essential: "入门版",
  essentials: "入门版",
  starter: "入门版",
  pro: "专业版",
  team: "团队版",
  enterprise: "企业版",
};

/**
 * Format canonical backend/database plan or subscription tier codes
 * (e.g. "Trial", "Essentials", "Pro", "Enterprise") into localized Chinese UI labels
 * without altering the underlying enum values stored in Supabase or sent to billing APIs.
 */
export function formatPlanLabelZh(plan?: string | null): string {
  const trimmed = plan?.trim();
  if (!trimmed) return "—";
  const normalized = trimmed.toLowerCase();
  return PLAN_LABELS_ZH[normalized] ?? trimmed;
}
