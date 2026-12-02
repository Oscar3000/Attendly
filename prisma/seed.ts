/**
 * Seeds accounts: npm run db:seed (also runs after npm run db:reset). Needs the app's env vars
 * - ADMIN_EMAIL + ADMIN_PASSWORD (+ ADMIN_NAME): create that account unless it exists
 * - OPERATOR_EMAIL: make that account (created above or already existing) an operator owner
 * At least one of ADMIN_EMAIL and OPERATOR_EMAIL. All are script inputs, not app settings
 */
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { seedAdmin, seedOperatorOwner } from "@/server/auth/seed-admin";

const seedEnvSchema = z
  .object({
    ADMIN_EMAIL: z.email("ADMIN_EMAIL must be an email address").optional(),
    ADMIN_PASSWORD: z.string().min(8, "ADMIN_PASSWORD must be at least 8 characters").optional(),
    ADMIN_NAME: z.string().min(1).default("Admin"),
    OPERATOR_EMAIL: z.email("OPERATOR_EMAIL must be an email address").optional(),
  })
  .refine((env) => env.ADMIN_EMAIL || env.OPERATOR_EMAIL, "Set ADMIN_EMAIL, OPERATOR_EMAIL or both")
  .refine((env) => !env.ADMIN_EMAIL || env.ADMIN_PASSWORD, {
    message: "ADMIN_PASSWORD must be at least 8 characters",
  });

async function main() {
  // Empty variables count as unset, e.g. OPERATOR_EMAIL= in a .env file
  const input = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ""));
  const result = seedEnvSchema.safeParse(input);
  if (!result.success) {
    throw new Error(result.error.issues.map((issue) => issue.message).join("\n"));
  }
  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME, OPERATOR_EMAIL } = result.data;

  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    const outcome = await seedAdmin({
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
      name: ADMIN_NAME,
    });
    console.log(
      outcome === "created"
        ? `Created user ${ADMIN_EMAIL}`
        : `User ${ADMIN_EMAIL} already exists, left unchanged`,
    );
  }

  if (OPERATOR_EMAIL) {
    const outcome = await seedOperatorOwner(OPERATOR_EMAIL);
    console.log(
      outcome === "promoted"
        ? `${OPERATOR_EMAIL} is now an operator owner`
        : `${OPERATOR_EMAIL} is already an operator owner`,
    );
  }
}

main()
  .catch((error) => {
    console.error(`Seeding failed: ${(error as Error).message}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
