"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  MAX_SECONDARY_CATEGORIES,
  PRICE_BANDS,
  VENDOR_CATEGORIES,
  type VendorCategory,
} from "@/lib/vendor-categories";
import { VENDOR_COUNTRIES, countryName, vendorCountry } from "@/lib/vendor-countries";
import {
  BUSINESS_NAME_MAX,
  DESCRIPTION_MAX,
  DESCRIPTION_PUBLISH_MIN,
  SERVICE_AREA_MAX,
  SLUG_MAX,
  SPECIALTY_MAX,
  changeNeedsReview,
  changedReviewedFields,
  needsRegistrationNumber,
  type ReviewedFields,
} from "@/lib/vendor-profile";
import {
  useUpdateVendorProfileMutation,
  type GalleryPhoto,
  type OwnVendorProfile,
  type VendorProfileForm,
} from "@/store/vendorApi";
import { FormError } from "@/components/auth/auth-card";
import { EVENT_TYPES, fieldErrorsFrom, selectClass } from "@/components/events/event-form";
import { vendorProfileForm } from "@/components/vendor/vendor-profile-form";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/text-field";
import { PhotosCard } from "./photos-card";
import { PublishCard } from "./publish-card";

type Field = keyof VendorProfileForm;
type FieldErrors = Partial<Record<Field, string>>;
// The fields typed into a TextField
type TextFieldName =
  | "businessName"
  | "registrationNumber"
  | "slug"
  | "specialty"
  | "serviceArea"
  | "phone"
  | "whatsapp"
  | "website"
  | "instagram"
  | "contactEmail";

const KINDS = [
  { value: "REGISTERED", label: "Registered business" },
  { value: "SOLE_TRADER", label: "Sole trader" },
] as const;

const REVIEWED_LABELS: Record<keyof ReviewedFields, string> = {
  businessName: "business name",
  businessKind: "business type",
  registrationNumber: "registration number",
  country: "country",
};

const labelClass = "mb-1.5 block text-[15px] font-semibold text-ink";
const cardClass = "rounded-[22px] bg-card p-6";
const headingClass = "mb-4 font-display text-2xl font-extrabold tracking-tight";

function FieldError({ id, message }: { id: string; message?: string | undefined }) {
  return message ? (
    <p id={id} className="mt-1 text-sm text-danger">
      {message}
    </p>
  ) : null;
}

// What the server compares to decide on a new review, from the form's values
const reviewed = (form: VendorProfileForm): ReviewedFields => ({
  businessName: form.businessName.trim(),
  businessKind: form.businessKind,
  // Normalised on the server ("rc 123" -> "RC123"); compare the same way
  registrationNumber: needsRegistrationNumber(form)
    ? form.registrationNumber.replace(/[\s.-]/g, "").toUpperCase() || null
    : null,
  country: form.country,
});

const list = (words: string[]) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

interface ProfileFormProps {
  initial: OwnVendorProfile;
  photos: GalleryPhoto[];
  // Where inquiries go when the contact email is empty
  accountEmail: string;
}

/**
 * Every field of the vendor's public profile with one Save (T-804), next to the card that
 * publishes it. A change to what verification checked warns before saving, and the server
 * asks again (409) if the warning wasn't seen
 */
export function ProfileForm({ initial, photos: initialPhotos, accountEmail }: ProfileFormProps) {
  const router = useRouter();
  const [saved, setSavedProfile] = useState<OwnVendorProfile>(initial);
  // The gallery saves on its own; the publish card counts what's there
  const [photos, setPhotos] = useState<GalleryPhoto[]>(initialPhotos);
  const [form, setForm] = useState<VendorProfileForm>(() => vendorProfileForm(initial));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const [savedMessage, setSavedMessage] = useState<string>();
  // The server asked for the review to be acknowledged, though the form didn't expect one
  const [reviewAsked, setReviewAsked] = useState(false);
  const [updateProfile, { isLoading }] = useUpdateVendorProfileMutation();
  const formElement = useRef<HTMLFormElement>(null);

  const country = vendorCountry(form.country);
  const registration = country?.businessKinds[form.businessKind].registrationNumber;
  const savedForm = vendorProfileForm(saved);
  const reviewChanges = changedReviewedFields(reviewed(savedForm), reviewed(form));
  const needsReview =
    reviewAsked || changeNeedsReview(saved.status, reviewed(savedForm), reviewed(form));
  const dirty = JSON.stringify(form) !== JSON.stringify(savedForm);
  const canEditSlug = !saved.slugChangedAt;

  // Editing a field clears its error, so it doesn't complain about something already fixed
  const set = <F extends Field>(field: F, value: VendorProfileForm[F]) => {
    setSavedMessage(undefined);
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };
  const text = (field: TextFieldName) => ({
    id: field,
    value: form[field],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(field, e.target.value),
    disabled: isLoading,
    error: errors[field],
  });

  const toggle = <T extends string>(values: T[], value: T) =>
    values.includes(value) ? values.filter((v) => v !== value) : [...values, value];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setFormError(undefined);
    setSavedMessage(undefined);
    try {
      const { vendor } = await updateProfile({ ...form, acknowledgeReview: needsReview }).unwrap();
      setSavedProfile(vendor);
      setForm(vendorProfileForm(vendor));
      setReviewAsked(false);
      setSavedMessage(
        vendor.status === "PENDING_REVIEW" && saved.status !== "PENDING_REVIEW"
          ? "Saved. Your profile is back under review."
          : "Profile saved.",
      );
      router.refresh();
    } catch (error) {
      const data = (error as { status?: number; data?: { error?: string; details?: unknown } })
        ?.data;
      const status = (error as { status?: number }).status;
      if (status === 409 && (data?.details as { requiresReview?: boolean })?.requiresReview) {
        setReviewAsked(true);
        return;
      }
      const fieldErrors = fieldErrorsFrom<Field>(error);
      if (fieldErrors) {
        setErrors(fieldErrors);
        requestAnimationFrame(() =>
          formElement.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
        );
      } else {
        setFormError(
          status === 409 && data?.error
            ? data.error
            : "Couldn't save your profile. Please try again.",
        );
      }
    }
  };

  return (
    <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="lg:sticky lg:top-6 lg:order-2">
        <PublishCard
          profile={saved}
          imageCount={photos.length}
          unsavedChanges={dirty}
          onChange={(vendor) => {
            setSavedProfile(vendor);
            router.refresh();
          }}
        />
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <PhotosCard photos={photos} published={saved.status === "PUBLISHED"} onChange={setPhotos} />
        <form
          ref={formElement}
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          // The scroll margin keeps a focused field clear of the sticky Save bar
          className="flex flex-col gap-4 [&_input]:scroll-mb-32 [&_select]:scroll-mb-32 [&_textarea]:scroll-mb-32"
        >
          <section aria-labelledby="business-heading" className={cardClass}>
            <h2 id="business-heading" className={headingClass}>
              Your business
            </h2>
            <TextField
              label="Business name"
              maxLength={BUSINESS_NAME_MAX}
              {...text("businessName")}
            />

            <fieldset className="mb-4">
              <legend className={labelClass}>How is your business set up?</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {KINDS.map(({ value, label }) => (
                  <label
                    key={value}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center rounded-[18px] border-2 px-4 py-3 font-semibold has-focus-visible:outline-2 has-focus-visible:outline-ink",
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
                      disabled={isLoading}
                      className="sr-only"
                    />
                    {label}
                  </label>
                ))}
              </div>
              <FieldError id="businessKind-error" message={errors.businessKind} />
            </fieldset>

            {registration && (
              <TextField
                label={registration.label}
                placeholder={`e.g. ${registration.example}`}
                autoComplete="off"
                hint={
                  <p className="mt-1.5 text-slate">
                    We check it against the registry when we verify your business. Never shown
                    publicly.
                  </p>
                }
                {...text("registrationNumber")}
              />
            )}

            {canEditSlug ? (
              <TextField
                label="Page address"
                maxLength={SLUG_MAX}
                autoCapitalize="none"
                spellCheck={false}
                hint={
                  <p className="mt-1.5 text-slate">
                    <span className="font-mono text-[13px]">/vendors/{form.slug || "…"}</span>. You
                    can change it once; links to the old address stop working.
                  </p>
                }
                {...text("slug")}
              />
            ) : (
              <div className="mb-4">
                <p className={labelClass}>Page address</p>
                <p className="font-mono text-[15px]">/vendors/{saved.slug}</p>
                <p className="mt-1 text-sm text-slate">
                  You&apos;ve changed it once already, so it stays as it is.
                </p>
              </div>
            )}
          </section>

          <section aria-labelledby="work-heading" className={cardClass}>
            <h2 id="work-heading" className={headingClass}>
              What you do
            </h2>
            <div className="mb-4">
              <label htmlFor="category" className={labelClass}>
                Main category
              </label>
              <select
                id="category"
                value={form.category}
                onChange={(e) => {
                  const category = e.target.value as VendorCategory;
                  set("category", category);
                  // The main category can't also be a secondary one
                  set(
                    "secondaryCategories",
                    form.secondaryCategories.filter((value) => value !== category),
                  );
                }}
                disabled={isLoading}
                aria-invalid={errors.category ? true : undefined}
                aria-describedby={`category-hint${errors.category ? " category-error" : ""}`}
                className={selectClass}
              >
                {VENDOR_CATEGORIES.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <p id="category-hint" className="mt-1.5 text-sm text-slate">
                Shown on your card in the directory.
              </p>
              <FieldError id="category-error" message={errors.category} />
            </div>

            <fieldset className="mb-4" aria-describedby="secondaryCategories-hint">
              <legend className={labelClass}>Also offer (up to {MAX_SECONDARY_CATEGORIES})</legend>
              <p id="secondaryCategories-hint" className="mb-2 text-sm text-slate">
                Hosts filtering by these find you too.
              </p>
              <div className="grid gap-x-3 sm:grid-cols-2">
                {VENDOR_CATEGORIES.filter(({ value }) => value !== form.category).map(
                  ({ value, label }) => {
                    const checked = form.secondaryCategories.includes(value);
                    const full = form.secondaryCategories.length >= MAX_SECONDARY_CATEGORIES;
                    return (
                      <label
                        key={value}
                        className={cn(
                          "flex min-h-11 cursor-pointer items-center gap-3",
                          !checked && full && "cursor-not-allowed text-slate",
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={isLoading || (!checked && full)}
                          onChange={() =>
                            set("secondaryCategories", toggle(form.secondaryCategories, value))
                          }
                          className="size-5 accent-ink"
                        />
                        {label}
                      </label>
                    );
                  },
                )}
              </div>
              <FieldError id="secondaryCategories-error" message={errors.secondaryCategories} />
            </fieldset>

            <TextField
              label="Specialty (optional)"
              placeholder="e.g. Small chops, drone footage"
              maxLength={SPECIALTY_MAX}
              {...text("specialty")}
            />

            <fieldset className="mb-4">
              <legend className={labelClass}>Events you work</legend>
              <div className="grid gap-x-3 sm:grid-cols-2">
                {EVENT_TYPES.map(({ value, label }) => (
                  <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={form.eventTypes.includes(value)}
                      onChange={() => set("eventTypes", toggle(form.eventTypes, value))}
                      disabled={isLoading}
                      className="size-5 accent-ink"
                    />
                    {label}
                  </label>
                ))}
              </div>
              <FieldError id="eventTypes-error" message={errors.eventTypes} />
            </fieldset>

            <fieldset aria-describedby="priceBand-hint">
              <legend className={labelClass}>Price range (optional)</legend>
              <p id="priceBand-hint" className="mb-2 text-sm text-slate">
                Compared with other vendors in your category, not an amount.
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {[{ band: null, label: "Don't show" }, ...PRICE_BANDS].map(({ band, label }) => (
                  <label
                    key={label}
                    className={cn(
                      "flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-[14px] border-2 px-2 py-2 text-center has-focus-visible:outline-2 has-focus-visible:outline-ink",
                      form.priceBand === band ? "border-ink bg-ink text-paper" : "border-line",
                    )}
                  >
                    <input
                      type="radio"
                      name="priceBand"
                      checked={form.priceBand === band}
                      onChange={() => set("priceBand", band)}
                      disabled={isLoading}
                      className="sr-only"
                    />
                    {band && (
                      <span aria-hidden className="font-mono text-[13px]">
                        {(country?.currencySymbol ?? "$").repeat(band)}
                      </span>
                    )}
                    <span className="text-[15px] font-semibold">{label}</span>
                  </label>
                ))}
              </div>
              <FieldError id="priceBand-error" message={errors.priceBand} />
            </fieldset>
          </section>

          <section aria-labelledby="where-heading" className={cardClass}>
            <h2 id="where-heading" className={headingClass}>
              Where you work
            </h2>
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
                  disabled={isLoading}
                  aria-invalid={errors.country ? true : undefined}
                  aria-describedby={errors.country ? "country-error" : undefined}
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
                  disabled={isLoading}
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
            <TextField
              label="Areas you cover (optional)"
              placeholder="e.g. Lagos, Ogun and destination weddings"
              maxLength={SERVICE_AREA_MAX}
              {...text("serviceArea")}
            />
          </section>

          <section aria-labelledby="about-heading" className={cardClass}>
            <h2 id="about-heading" className={headingClass}>
              About your business
            </h2>
            <label htmlFor="description" className="sr-only">
              About your business
            </label>
            <textarea
              id="description"
              rows={7}
              maxLength={DESCRIPTION_MAX}
              placeholder="What you do, who you've worked with, and what hosts can expect when they book you."
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              disabled={isLoading}
              aria-invalid={errors.description ? true : undefined}
              aria-describedby={`description-count${errors.description ? " description-error" : ""}`}
              className={cn(
                "w-full resize-y rounded-[14px] border-[1.5px] bg-card px-4 py-3 text-base text-ink",
                errors.description ? "border-danger" : "border-line",
              )}
            />
            <p
              id="description-count"
              className="mt-1 flex justify-between gap-3 text-sm text-slate"
            >
              <span>At least {DESCRIPTION_PUBLISH_MIN} characters to publish.</span>
              <span className="font-mono text-[13px]">
                {form.description.length} / {DESCRIPTION_MAX}
              </span>
            </p>
            <FieldError id="description-error" message={errors.description} />
          </section>

          <section aria-labelledby="contacts-heading" className={cardClass}>
            <h2
              id="contacts-heading"
              className="font-display text-2xl font-extrabold tracking-tight"
            >
              How hosts reach you
            </h2>
            <p className="mt-1 mb-4 text-slate">
              Add at least one before you publish. Hosts can also send you an inquiry through
              Attendly.
            </p>
            <div className="grid gap-x-3.5 sm:grid-cols-2">
              <TextField
                label="WhatsApp"
                type="tel"
                autoComplete="tel"
                placeholder="0801 234 5678"
                {...text("whatsapp")}
              />
              <TextField
                label="Phone"
                type="tel"
                autoComplete="tel"
                placeholder="0801 234 5678"
                {...text("phone")}
              />
            </div>
            <label className="mb-4 flex min-h-11 cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={form.showPhonePublicly}
                onChange={(e) => set("showPhonePublicly", e.target.checked)}
                disabled={isLoading}
                className="mt-0.5 size-5 shrink-0 accent-ink"
              />
              <span>
                Show my phone and WhatsApp numbers on my page
                <span className="block text-sm text-slate">
                  Off: hosts contact you through Attendly instead.
                </span>
              </span>
            </label>
            <div className="grid gap-x-3.5 sm:grid-cols-2">
              <TextField
                label="Website"
                type="url"
                inputMode="url"
                placeholder="https://example.com"
                {...text("website")}
              />
              <TextField
                label="Instagram"
                placeholder="@yourbusiness"
                autoCapitalize="none"
                spellCheck={false}
                {...text("instagram")}
              />
            </div>
            <TextField
              label="Email for inquiries (optional)"
              type="email"
              autoComplete="email"
              placeholder={accountEmail}
              hint={
                <p className="mt-1.5 text-slate">
                  Never shown on your page. Empty: inquiries go to {accountEmail}.
                </p>
              }
              {...text("contactEmail")}
            />
          </section>

          <div className="sticky bottom-0 -mx-1 flex flex-col gap-3 bg-paper px-1 py-3">
            {needsReview && (
              <div role="alert" className="rounded-[14px] border-[1.5px] border-ember bg-card p-4">
                <p className="font-semibold">Saving sends your profile back for verification</p>
                <p className="mt-1 text-[15px]">
                  {reviewChanges.length > 0
                    ? `You changed your ${list(reviewChanges.map((field) => REVIEWED_LABELS[field]))}. `
                    : ""}
                  We&apos;ll check your business again before it can be published
                  {saved.status === "PUBLISHED" &&
                    ", and your page comes off the directory until then"}
                  . You may need to upload your documents again.
                </p>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-end gap-3">
              <div className="min-w-0 flex-1 [&>div]:mb-0">
                <FormError message={formError} />
              </div>
              <span role="status" className="font-medium">
                {savedMessage}
              </span>
              <Button type="submit" loading={isLoading} disabled={!dirty && !reviewAsked}>
                {needsReview ? "Save and send for review" : "Save profile"}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
