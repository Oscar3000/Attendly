/**
 * Delete vendor verification documents past their retention: npm run vendors:purge-documents
 * (docs/decisions/vendors.md, Retention). Run it weekly against the app's DATABASE_URL until
 * T-904's job runner schedules it; the verification queue shows how many are overdue
 */
import { DOCUMENT_RETENTION_DAYS } from "@/lib/vendor-documents";
import { prisma } from "@/server/db/client";
import { vendorDocumentRepo } from "@/server/repositories/vendor-document.repo";

async function main() {
  const deleted = await vendorDocumentRepo.deleteExpired(new Date(), DOCUMENT_RETENTION_DAYS);
  console.log(
    `Deleted ${deleted} vendor ${deleted === 1 ? "document" : "documents"} reviewed more than ${DOCUMENT_RETENTION_DAYS} days ago.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
