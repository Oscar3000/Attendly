import { connection } from "next/server";
import { isGoogleEnabled } from "@/server/auth/auth";
import { safeNextPath } from "@/lib/utils";
import { SignupForm } from "./signup-form";

// Rendered per request so Google sign-in follows the runtime env, not the build's
export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  await connection();
  const { next } = await searchParams;
  return <SignupForm googleEnabled={isGoogleEnabled()} next={safeNextPath(next)} />;
}
