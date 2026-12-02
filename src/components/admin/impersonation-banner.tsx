import { getImpersonation } from "@/server/operator/user-access";
import { endImpersonation } from "@/app/dashboard/operator/users/actions";

/**
 * Across the top of every signed-in page while an operator is signed in as someone else
 * (T-703), with the control that ends it. Renders nothing otherwise
 */
export async function ImpersonationBanner() {
  const impersonation = await getImpersonation();
  if (!impersonation) return null;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-ember px-6 py-1.5 text-center font-semibold text-ink"
    >
      <span>
        You&apos;re signed in as {impersonation.user.name} ({impersonation.user.email}) for support.
        Ends by itself in {impersonation.minutesLeft} min.
      </span>
      <form action={endImpersonation}>
        <button type="submit" className="min-h-11 px-3 font-semibold underline">
          End now
        </button>
      </form>
    </div>
  );
}
