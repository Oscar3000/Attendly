import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db/client";
import { getAuth } from "@/server/auth/auth";
import { stubAuthEnv } from "../../../tests/helpers/auth";
import { checkInRepo } from "./check-in.repo";
import { eventRepo } from "./event.repo";
import { invitationRepo } from "./invitation.repo";
import { platformMetricsRepo } from "./platform-metrics.repo";

beforeAll(() => {
  stubAuthEnv();
});

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-02T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);

async function anEvent(email = "host@example.com") {
  await getAuth().api.signUpEmail({
    body: { email, password: "correct-horse-battery", name: "Host" },
  });
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const event = await eventRepo.create(user.id, {
    slug: `party-${user.id}`,
    type: "WEDDING",
    title: "Party",
    date: new Date("2027-05-23T14:00:00Z"),
    timezone: "Europe/London",
  });
  return { user, event };
}

const counts = async () =>
  Object.fromEntries(
    (await platformMetricsRepo.overview(NOW)).map(({ key, current, previous }) => [
      key,
      [current, previous],
    ]),
  );

describe("platformMetricsRepo.overview", () => {
  it("counts the last 30 days against the 30 before, leaving older rows out", async () => {
    const { user, event } = await anEvent();
    const other = (await anEvent("second@example.com")).user;
    await prisma.user.update({ where: { id: user.id }, data: { createdAt: daysAgo(5) } });
    await prisma.user.update({ where: { id: other.id }, data: { createdAt: daysAgo(45) } });
    await prisma.event.update({ where: { id: event.id }, data: { createdAt: daysAgo(70) } });
    await prisma.event.updateMany({
      where: { id: { not: event.id } },
      data: { createdAt: daysAgo(29) },
    });

    const guests = await Promise.all(
      [1, 2, 3].map((n) =>
        invitationRepo.createInvitation(event, {
          name: `Guest ${n}`,
          status: "pending",
          plusOne: 1,
        }),
      ),
    );
    // Created: two this period, one in the one before. Replied: one each
    await prisma.invitation.update({
      where: { id: guests[0]!.id },
      data: { createdAt: daysAgo(31), respondedAt: daysAgo(31), status: "CONFIRMED" },
    });
    await prisma.invitation.update({
      where: { id: guests[1]!.id },
      data: { createdAt: daysAgo(1), respondedAt: daysAgo(1), status: "DECLINED" },
    });
    await prisma.invitation.update({
      where: { id: guests[2]!.id },
      data: { createdAt: daysAgo(1) },
    });

    // Check-ins count people: 2 now, 1 before
    const token = guests[2]!.ticketUrl!.split("/i/")[1]!;
    await checkInRepo.checkIn(event.id, token, 2, { userId: user.id });
    await prisma.checkIn.updateMany({ data: { createdAt: daysAgo(2) } });
    await prisma.checkIn.create({
      data: {
        eventId: event.id,
        invitationId: guests[0]!.id,
        count: 1,
        createdAt: daysAgo(40),
      },
    });

    expect(await counts()).toEqual({
      signups: [1, 1],
      events: [1, 0],
      invitations: [2, 1],
      // The check-in confirmed guest 3 just now: after NOW, so in neither period
      replies: [1, 1],
      checkIns: [2, 1],
    });
  });

  it("is all zeros on an empty platform", async () => {
    expect(await counts()).toEqual({
      signups: [0, 0],
      events: [0, 0],
      invitations: [0, 0],
      replies: [0, 0],
      checkIns: [0, 0],
    });
  });
});

describe("respondedAt", () => {
  const respondedAt = async (id: string) =>
    (await prisma.invitation.findUniqueOrThrow({ where: { id } })).respondedAt;

  it("is set when the status leaves pending, kept on a save that doesn't change it, and cleared by pending", async () => {
    const { event } = await anEvent();
    const pending = await invitationRepo.createInvitation(event, { name: "A", status: "pending" });
    const confirmed = await invitationRepo.createInvitation(event, {
      name: "B",
      status: "confirmed",
    });
    expect(await respondedAt(pending.id)).toBeNull();
    expect(await respondedAt(confirmed.id)).toBeInstanceOf(Date);

    await invitationRepo.updateRsvpStatus(event.id, pending.id, "declined");
    const first = await respondedAt(pending.id);
    expect(first).toBeInstanceOf(Date);

    await invitationRepo.updateInvitation(event.id, pending.id, {
      name: "A renamed",
      status: "declined",
    });
    expect(await respondedAt(pending.id)).toEqual(first);

    await invitationRepo.updateRsvpStatus(event.id, pending.id, "pending");
    expect(await respondedAt(pending.id)).toBeNull();
  });

  it("is set by a check-in and cleared when undoing it returns the guest to pending", async () => {
    const { user, event } = await anEvent();
    const guest = await invitationRepo.createInvitation(event, { name: "A", status: "pending" });
    const token = guest.ticketUrl!.split("/i/")[1]!;

    await checkInRepo.checkIn(event.id, token, 1, { userId: user.id });
    expect(await respondedAt(guest.id)).toBeInstanceOf(Date);

    const [entry] = await checkInRepo.recent(event.id);
    await checkInRepo.undo(event.id, entry!.id);
    expect(await respondedAt(guest.id)).toBeNull();
  });
});
