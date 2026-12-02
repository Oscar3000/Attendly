import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/current-user";
import { canSendEmail } from "@/server/email/send-email";
import { AppHeader } from "@/components/admin/app-header";
import { ImpersonationBanner } from "@/components/admin/impersonation-banner";
import { HideDashboardChrome } from "@/components/admin/hide-dashboard-chrome";
import { VerifyEmailBanner } from "@/components/admin/verify-email-banner";

/**
 * The header and the verify email banner on every dashboard page, and the impersonation
 * banner (T-703) on every one, the scanner included
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <>
      <ImpersonationBanner />
      <HideDashboardChrome>
        {/* Hidden when email isn't configured: the resend button could never succeed */}
        {!user.emailVerified && canSendEmail() && <VerifyEmailBanner email={user.email} />}
        <AppHeader />
      </HideDashboardChrome>
      {children}
    </>
  );
}
