"use server";

/**
 * Deciding a listing report (T-707): resolve (acted on it) or dismiss (nothing wrong), with a
 * note for staff. The decision and its audit row are written together by reportRepo.decide();
 * the reporter, when they left an address, is emailed after
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOperator } from "@/server/auth/require-operator";
import { reportRepo } from "@/server/repositories/report.repo";
import { reportDecidedEmail, sendVendorEmails } from "@/server/vendors/vendor-emails";
import { REPORT_RESOLUTION_MAX } from "@/lib/vendor-reports";

export interface ReportFormState {
  error?: string;
  done?: string;
}

const inputSchema = z.object({
  decision: z.enum(["RESOLVED", "DISMISSED"], { message: "Choose Resolve or Dismiss." }),
  resolution: z
    .string()
    .trim()
    .min(1, "Say what you did, or why there's nothing to do. Only staff see it.")
    .max(REPORT_RESOLUTION_MAX, `Keep it under ${REPORT_RESOLUTION_MAX} characters.`),
});

const ERRORS = {
  missing: "This report no longer exists.",
  decided: "Someone already decided this report. Reload the queue.",
  own: "This report is about your own business. Another operator must decide it.",
} as const;

export async function decideReport(
  reportId: string,
  _state: ReportFormState,
  formData: FormData,
): Promise<ReportFormState> {
  const operator = await requireOperator({ report: ["resolve"] });
  const input = inputSchema.safeParse({
    decision: formData.get("decision"),
    resolution: formData.get("resolution") ?? "",
  });
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Check the form." };

  const { decision, resolution } = input.data;
  const result = await reportRepo.decide(operator, reportId, decision, resolution);
  if (!result.ok) return { error: ERRORS[result.reason] };

  if (result.reporterEmail) {
    await sendVendorEmails(
      reportDecidedEmail(result.reporterEmail, result.businessName, decision === "RESOLVED"),
    );
  }
  revalidatePath("/dashboard/operator/reports");
  return { done: decision === "RESOLVED" ? "Resolved." : "Dismissed." };
}
