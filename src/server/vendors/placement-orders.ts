/**
 * Buying placements (T-814a): the bank account vendors pay into, placing an order (with its
 * emails), and what the API returns about one. Confirming a payment is the operator's, in
 * placementOrderRepo.confirm()
 */
import "server-only";
import type { PlacementOrder, VendorCategory } from "@prisma/client";
import { getEnv } from "@/server/env";
import { ConflictError, ForbiddenError } from "@/server/http/errors";
import { placementOrderRepo } from "@/server/repositories/placement-order.repo";
import { vendorRepo, type VendorProfile } from "@/server/repositories/vendor.repo";
import { categoryLabel } from "@/lib/vendor-categories";
import { formatMoney, placementPrice } from "@/lib/placement-pricing";
import { PLACEMENT_TIME_ZONE } from "@/lib/placement-months";
import { formatEventDate } from "@/lib/timezones";
import {
  notifyPlacementStaff,
  orderPlacedEmail,
  sendVendorEmails,
  type OrderEmailDetails,
} from "./vendor-emails";

export interface BankDetails {
  bankName: string;
  accountName: string;
  accountNumber: string;
}

// The account to pay into, or undefined when placements aren't on sale
export function placementBankDetails(): BankDetails | undefined {
  const env = getEnv();
  if (
    !env.PLACEMENT_BANK_NAME ||
    !env.PLACEMENT_BANK_ACCOUNT_NAME ||
    !env.PLACEMENT_BANK_ACCOUNT_NUMBER
  ) {
    return undefined;
  }
  return {
    bankName: env.PLACEMENT_BANK_NAME,
    accountName: env.PLACEMENT_BANK_ACCOUNT_NAME,
    accountNumber: env.PLACEMENT_BANK_ACCOUNT_NUMBER,
  };
}

export function orderEmailDetails(order: PlacementOrder, businessName: string): OrderEmailDetails {
  return {
    businessName,
    reference: order.reference,
    category: categoryLabel(order.category),
    months: order.months,
    amount: formatMoney(order.amount, order.currency),
  };
}

// Where the vendor hears about their orders: the contact address, else the account's
export async function vendorEmailAddress(profile: VendorProfile): Promise<string | undefined> {
  return profile.contactEmail ?? (await vendorRepo.ownerEmail(profile.userId));
}

const CREATE_ERRORS = {
  "not-verified": "Placements are for verified vendors. Get verified first.",
  category: "Choose your main category or one of your extra ones (not Other).",
  "open-order": "You already have an order waiting for payment. Pay or cancel it first.",
} as const;

/**
 * Order placement months: refused with 403 before verification, 409 when not on sale, when the
 * category isn't the vendor's or another order is waiting. Emails the vendor the transfer
 * instructions and the staff who confirm payments
 */
export async function placeOrder(
  profile: VendorProfile,
  input: { category: VendorCategory; months: number; startNextMonth: boolean },
  now = new Date(),
): Promise<PlacementOrder> {
  const bank = placementBankDetails();
  const price = placementPrice(profile.currency);
  if (!bank || price === undefined) {
    throw new ConflictError("Placements aren't on sale yet.");
  }
  const result = await placementOrderRepo.create(
    profile.id,
    { ...input, monthlyPrice: price, currency: profile.currency },
    now,
  );
  if (!result.ok) {
    if (result.reason === "not-verified") throw new ForbiddenError(CREATE_ERRORS["not-verified"]);
    if (result.reason === "missing") throw new ConflictError("Vendor profile not found");
    throw new ConflictError(CREATE_ERRORS[result.reason]);
  }

  const details = orderEmailDetails(result.order, profile.businessName);
  const to = await vendorEmailAddress(profile);
  await Promise.all([
    to
      ? sendVendorEmails(
          orderPlacedEmail(
            to,
            details,
            bank,
            formatEventDate(result.order.expiresAt, PLACEMENT_TIME_ZONE),
          ),
        )
      : undefined,
    notifyPlacementStaff(details),
  ]);
  return result.order;
}

// What the vendor's API returns about one of their orders
export function orderResponse(order: PlacementOrder) {
  return {
    id: order.id,
    reference: order.reference,
    category: order.category,
    months: order.months,
    startNextMonth: order.startNextMonth,
    amount: order.amount,
    currency: order.currency,
    status: order.status,
    expiresAt: order.expiresAt.toISOString(),
    createdAt: order.createdAt.toISOString(),
  };
}
