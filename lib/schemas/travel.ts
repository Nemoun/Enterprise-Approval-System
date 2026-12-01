import { z } from "zod";

export const budget = z.string().trim().regex(/^\d{1,10}(?:\.\d{1,2})?$/);
export const applicationStatus = z.enum(["DRAFT", "PENDING", "APPROVED", "REJECTED", "WITHDRAWN"]);
export const travelThresholdKey = "TRAVEL_HIGH_AMOUNT_CENTS";
export const defaultTravelThresholdCents = "500000";

const localTime = z.iso.datetime({ local: true, precision: -1 })
  .refine((value) => /^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(value));

export const travelDraft = z.strictObject({
  title: z.string().trim().min(1).max(100),
  origin: z.string().trim().min(1).max(100),
  destination: z.string().trim().min(1).max(100),
  startTime: localTime,
  endTime: localTime,
  purpose: z.string().trim().min(1).max(2000),
  companions: z.string().trim().max(500).default(""),
  transport: z.string().trim().max(50).default(""),
  budget,
}).refine(({ startTime, endTime }) => endTime >= startTime, { path: ["endTime"] });

export const approval = z.strictObject({ comment: z.string().trim().max(500).optional() });
export const rejection = z.strictObject({ comment: z.string().trim().min(1).max(500) });
export const withdrawal = z.strictObject({ revision: z.coerce.number<string>().int().min(0).max(2147483647) });
export const thresholdChange = z.union([z.strictObject({ travelThreshold: budget }), z.strictObject({ purchaseThreshold: budget })]);

export function toCents(amount: string) {
  const [whole, fraction = ""] = amount.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function formatCents(cents: bigint) {
  return `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
}

export function travelDetails(input: z.infer<typeof travelDraft>) {
  const startTime = new Date(input.startTime + ":00+08:00");
  const endTime = new Date(input.endTime + ":00+08:00");
  const fromDay = Date.parse(input.startTime.slice(0, 10));
  const toDay = Date.parse(input.endTime.slice(0, 10));
  return {
    origin: input.origin, destination: input.destination, startTime, endTime, purpose: input.purpose,
    companions: input.companions || null, transport: input.transport || null, budgetCents: toCents(input.budget),
    durationDays: (toDay - fromDay) / 86_400_000 + 1, durationBasis: "NATURAL_DAY",
  };
}

export function shanghaiInput(date: Date) {
  return new Date(date.getTime() + 8 * 3_600_000).toISOString().slice(0, 16);
}
