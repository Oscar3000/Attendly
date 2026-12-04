"use server";

/**
 * Deciding a report (T-707): resolve (acted on it) or dismiss (nothing wrong), with a note for
 * staff; or, for a review report, resolve by hiding the review (T-817d, owners and admins),
 * the note becoming the reason the review's author sees. The decision and its audit rows are
 * written together by reportRepo.decide(); the reporter, when they left an address, is emailed
 * after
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
  decision: z.enum(["RESOLVED", "DISMISSED", "HIDE_REVIEW"], {
    message: "Choose Resolve or Dismiss.",
  }),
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
  "not-review": "Only a report about a review can hide one.",
  "review-missing": "The review no longer exists. Resolve or dismiss the report instead.",
} as const;

export async function decideReport(
  reportId: string,
  _state: ReportFormState,
  formData: FormData,
): Promise<ReportFormState> {
  let operator = await requireOperator({ report: ["resolve"] });
  const input = inputSchema.safeParse({
    decision: formData.get("decision"),
    resolution: formData.get("resolution") ?? "",
  });
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Check the form." };

  const { decision, resolution } = input.data;
  const hide = decision === "HIDE_REVIEW";
  // Hiding is moderation, like suspending: owners and admins only
  if (hide) operator = await requireOperator({ vendor: ["suspend"] });
  const result = await reportRepo.decide(
    operator,
    reportId,
    hide ? "RESOLVED" : decision,
    resolution,
    hide,
  );
  if (!result.ok) return { error: ERRORS[result.reason] };

  if (result.reporterEmail) {
    await sendVendorEmails(
      reportDecidedEmail(
        result.reporterEmail,
        result.businessName,
        decision !== "DISMISSED",
        result.targetType,
      ),
    );
  }
  revalidatePath("/dashboard/operator/reports");
  return {
    done: hide
      ? "Review hidden, report resolved."
      : decision === "RESOLVED"
        ? "Resolved."
        : "Dismissed.",
  };
}
