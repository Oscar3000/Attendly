"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { toAuthFormErrors, type AuthFormErrors } from "@/lib/auth-errors";
import { AuthCard, FormError, SubmitButton } from "@/components/auth/auth-card";
import { TextField } from "@/components/ui/text-field";
import { PasswordField } from "@/components/auth/password-field";
import { GoogleButton } from "@/components/auth/google-button";

// next: where to go once signed up (a checked ?next=, e.g. back to a staff invite)
export function SignupForm({
  googleEnabled,
  next = "/dashboard",
}: {
  googleEnabled: boolean;
  next?: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<AuthFormErrors>({ fields: {} });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Better Auth doesn't validate the name, so check it here
    if (!name.trim()) {
      setErrors({ fields: { name: "Enter your name" } });
      return;
    }

    setErrors({ fields: {} });
    setLoading(true);

    // A network failure throws instead of returning an error; show the generic message for it
    const { error } = await authClient.signUp
      // callbackURL: where the verification email's link lands after verifying
      .email({ name: name.trim(), email, password, callbackURL: "/dashboard" })
      .catch(() => ({ error: { status: 0 } }));
    if (error) {
      setErrors(toAuthFormErrors(error));
      setLoading(false);
      return;
    }

    router.push(next);
  };

  return (
    <AuthCard title="Create your account" switcher="signup">
      {googleEnabled && <GoogleButton disabled={loading} />}
      <form onSubmit={handleSubmit} noValidate>
        <TextField
          id="name"
          label="Name"
          autoComplete="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={loading}
          error={errors.fields.name}
        />
        <TextField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={loading}
          error={errors.fields.email}
        />
        <PasswordField
          id="password"
          label="Password"
          autoComplete="new-password"
          required
          showProgress
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={loading}
          error={errors.fields.password}
        />
        <FormError message={errors.form} />
        <SubmitButton loading={loading}>Sign up</SubmitButton>
        <p className="mt-3 text-sm text-slate">
          By signing up you agree to the{" "}
          <Link href="/terms" className="underline">
            terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="underline">
            privacy policy
          </Link>
          .
        </p>
      </form>
    </AuthCard>
  );
}
