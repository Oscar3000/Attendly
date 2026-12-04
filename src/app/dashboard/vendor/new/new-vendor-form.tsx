"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { slugify } from "@/lib/slug";
import { cn } from "@/lib/utils";
import { VENDOR_CATEGORIES } from "@/lib/vendor-categories";
import {
  DEFAULT_VENDOR_COUNTRY,
  VENDOR_COUNTRIES,
  countryName,
  vendorCountry,
  type VendorBusinessKind,
} from "@/lib/vendor-countries";
import { LEGAL } from "@/lib/legal";
import { DESCRIPTION_MAX } from "@/lib/vendor-profile";
import { useCreateVendorMutation, type CreateVendorForm } from "@/store/vendorApi";
import { FormError } from "@/components/auth/auth-card";
import { fieldErrorsFrom, selectClass } from "@/components/events/event-form";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/text-field";

type Field = keyof CreateVendorForm;
type FieldErrors = Partial<Record<Field, string>>;

const KINDS: { value: VendorBusinessKind; label: string; hint: string }[] = [
  { value: "REGISTERED", label: "Registered business", hint: "Registered with the CAC" },
  { value: "SOLE_TRADER", label: "Sole trader", hint: "Working under your own name" },
];

const EVENT_TYPES: { value: CreateVendorForm["eventTypes"][number]; label: string }[] = [
  { value: "WEDDING", label: "Weddings" },
  { value: "BIRTHDAY", label: "Birthdays" },
  { value: "CORPORATE", label: "Corporate events" },
  { value: "OTHER", label: "Other events" },
];

const labelClass = "mb-1.5 block text-[15px] font-semibold text-ink";

function FieldError({ id, message }: { id: string; message?: string | undefined }) {
  return message ? (
    <p id={id} className="mt-1 text-sm text-danger">
      {message}
    </p>
  ) : null;
}

/**
 * The "Become a vendor" form (T-803). Creates a draft profile; everything else about the
 * business is added in the profile editor (T-804) before it's verified and published
 */
export function NewVendorForm() {
  const router = useRouter();
  const [form, setForm] = useState<CreateVendorForm>({
    businessName: "",
    businessKind: "REGISTERED",
    category: "",
    country: DEFAULT_VENDOR_COUNTRY,
    region: "",
    description: "",
    eventTypes: [],
    acceptTerms: false,
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const [createVendor, { isLoading }] = useCreateVendorMutation();
  const country = vendorCountry(form.country);

  // Editing a field clears its error, so it doesn't complain about something already fixed
  const set = <F extends Field>(field: F, value: CreateVendorForm[F]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const toggleEventType = (type: CreateVendorForm["eventTypes"][number]) =>
    set(
      "eventTypes",
      form.eventTypes.includes(type)
        ? form.eventTypes.filter((value) => value !== type)
        : [...form.eventTypes, type],
    );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setFormError(undefined);
    try {
      await createVendor(form).unwrap();
      router.push("/dashboard/vendor");
    } catch (error) {
      // Already a vendor (another tab, a double click): their dashboard is where they want to be
      if ((error as { status?: number }).status === 409) {
        router.push("/dashboard/vendor");
        return;
      }
      const fieldErrors = fieldErrorsFrom<Field>(error);
      if (fieldErrors) setErrors(fieldErrors);
      else setFormError("Couldn't create your vendor profile. Please try again.");
    }
  };

  return (
    <main className="px-6 pt-7 pb-12">
      <div className="mx-auto max-w-[600px]">
        <Link href="/dashboard" className="inline-flex min-h-11 items-center font-medium">
          Back to your events
        </Link>
        <h1 className="mt-6 font-display text-[clamp(2.25rem,5vw,3.125rem)] leading-[1.02] font-extrabold tracking-tight">
          Become a vendor
        </h1>
        <p className="mt-3 mb-8 text-[17px] text-slate">
          List your business in the Attendly vendor directory. Start with the basics; you&apos;ll
          add photos and contacts, and verify your business, before your profile goes live.
        </p>

        <form onSubmit={handleSubmit} noValidate>
          <TextField
            id="businessName"
            label="Business name"
            placeholder="e.g. Mama T's Kitchen"
            maxLength={80}
            value={form.businessName}
            onChange={(e) => set("businessName", e.target.value)}
            error={errors.businessName}
            hint={
              form.businessName.trim() && (
                <p className="mt-1.5 font-mono text-[13px] text-slate">
                  Your page: /vendors/{slugify(form.businessName, "vendor")}
                </p>
              )
            }
          />

          <fieldset className="mb-4">
            <legend className={labelClass}>How is your business set up?</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {KINDS.map(({ value, label, hint }) => (
                <label
                  key={value}
                  className={cn(
                    "flex min-h-11 cursor-pointer flex-col rounded-[18px] border-2 p-4 has-focus-visible:outline-2 has-focus-visible:outline-ink",
                    form.businessKind === value
                      ? "border-ink bg-ink text-paper"
                      : "border-line bg-card",
                  )}
                >
                  <input
                    type="radio"
                    name="businessKind"
                    value={value}
                    checked={form.businessKind === value}
                    onChange={() => set("businessKind", value)}
                    className="sr-only"
                  />
                  <span className="font-semibold">{label}</span>
                  <span className="text-[15px]">{hint}</span>
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-sm text-slate">
              This decides which documents we&apos;ll ask for to verify your business.
            </p>
            <FieldError id="businessKind-error" message={errors.businessKind} />
          </fieldset>

          <div className="mb-4">
            <label htmlFor="category" className={labelClass}>
              What do you do?
            </label>
            <select
              id="category"
              value={form.category}
              onChange={(e) => set("category", e.target.value as CreateVendorForm["category"])}
              aria-invalid={errors.category ? true : undefined}
              aria-describedby={errors.category ? "category-error" : undefined}
              className={selectClass}
            >
              <option value="">Choose your main category</option>
              {VENDOR_CATEGORIES.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <FieldError id="category-error" message={errors.category} />
          </div>

          <div className="grid gap-x-3.5 sm:grid-cols-2">
            <div className="mb-4">
              <label htmlFor="country" className={labelClass}>
                Country
              </label>
              <select
                id="country"
                value={form.country}
                onChange={(e) => {
                  set("country", e.target.value);
                  set("region", "");
                }}
                aria-invalid={errors.country ? true : undefined}
                aria-describedby="country-hint"
                className={selectClass}
              >
                {VENDOR_COUNTRIES.map(({ code }) => (
                  <option key={code} value={code}>
                    {countryName(code)}
                  </option>
                ))}
              </select>
              <FieldError id="country-error" message={errors.country} />
            </div>
            <div className="mb-4">
              <label htmlFor="region" className={labelClass}>
                {country?.regionLabel ?? "Region"}
              </label>
              <select
                id="region"
                value={form.region}
                onChange={(e) => set("region", e.target.value)}
                aria-invalid={errors.region ? true : undefined}
                aria-describedby={errors.region ? "region-error" : undefined}
                className={selectClass}
              >
                <option value="">Where you&apos;re based</option>
                {country?.regions.map(({ code, name }) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
              <FieldError id="region-error" message={errors.region} />
            </div>
          </div>
          <p id="country-hint" className="-mt-2 mb-4 text-sm text-slate">
            Attendly is open to vendors in Nigeria for now. Somewhere else? Write to{" "}
            <a href={`mailto:${LEGAL.contactEmail}`} className="underline">
              {LEGAL.contactEmail}
            </a>
            .
          </p>

          <div className="mb-4">
            <label htmlFor="description" className={labelClass}>
              About your business
            </label>
            <textarea
              id="description"
              rows={4}
              maxLength={DESCRIPTION_MAX}
              placeholder="What you do and what makes you good at it. A sentence or two is enough for now."
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              aria-invalid={errors.description ? true : undefined}
              aria-describedby={`description-count${errors.description ? " description-error" : ""}`}
              className="w-full resize-y rounded-[14px] border-[1.5px] border-line bg-card px-4 py-3 text-base text-ink"
            />
            <p id="description-count" className="mt-1 text-right font-mono text-[13px] text-slate">
              {form.description.length} / {DESCRIPTION_MAX}
            </p>
            <FieldError id="description-error" message={errors.description} />
          </div>

          <fieldset className="mb-6">
            <legend className={labelClass}>Events you work</legend>
            <div className="grid gap-x-3 sm:grid-cols-2">
              {EVENT_TYPES.map(({ value, label }) => (
                <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={form.eventTypes.includes(value)}
                    onChange={() => toggleEventType(value)}
                    className="size-5 accent-ink"
                  />
                  {label}
                </label>
              ))}
            </div>
            <FieldError id="eventTypes-error" message={errors.eventTypes} />
          </fieldset>

          <label className="mb-2 flex min-h-11 cursor-pointer items-start gap-3 rounded-[14px] bg-card p-4">
            <input
              type="checkbox"
              checked={form.acceptTerms}
              onChange={(e) => set("acceptTerms", e.target.checked)}
              aria-invalid={errors.acceptTerms ? true : undefined}
              aria-describedby={errors.acceptTerms ? "acceptTerms-error" : undefined}
              className="mt-0.5 size-5 shrink-0 accent-ink"
            />
            <span className="text-[15px]">
              I accept the{" "}
              <Link href="/terms#vendors" target="_blank" className="underline">
                terms of service
              </Link>{" "}
              and confirm that what I tell Attendly about my business is true. The{" "}
              <Link href="/privacy" target="_blank" className="underline">
                privacy policy
              </Link>{" "}
              explains how we handle your details.
            </span>
          </label>
          <FieldError id="acceptTerms-error" message={errors.acceptTerms} />

          <div className="mt-6">
            <FormError message={formError} />
          </div>
          <Button type="submit" loading={isLoading} className="w-full sm:w-auto">
            Create vendor profile
          </Button>
        </form>
      </div>
    </main>
  );
}
