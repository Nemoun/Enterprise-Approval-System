import { z } from "zod";
import { id } from "@/lib/schemas/accounts";
import { applicationType } from "@/lib/schemas/finance";
import { applicationStatus } from "@/lib/schemas/travel";

const localDate = z.iso.date().refine((value) => /^20\d{2}-/.test(value));
const dateRange = z.object({
  from: localDate.or(z.literal("")).optional(),
  to: localDate.or(z.literal("")).optional(),
});
const validateRange = ({ from, to }: { from?: string; to?: string }) => !from || !to || from <= to;
const page = z.coerce.number().int().min(1).max(1_000_000).default(1);

export const applicationQuery = dateRange.extend({
  page,
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(["newest", "oldest"]).default("newest"),
  view: z.enum(["mine", "all"]).optional(),
  type: applicationType.or(z.literal("")).optional(),
  status: applicationStatus.or(z.literal("")).optional(),
  keyword: z.string().trim().max(100).optional(),
}).refine(validateRange, { path: ["from"] });

export const statsQuery = dateRange.extend({
  scope: z.enum(["personal", "department", "enterprise"]).default("personal"),
  departmentId: id.or(z.literal("")).optional(),
}).refine(validateRange, { path: ["from"] });

export type ApplicationQuery = z.infer<typeof applicationQuery>;
export type StatsQuery = z.infer<typeof statsQuery>;

export function shanghaiDateRange(from?: string, to?: string) {
  if (!from && !to) return undefined;
  return {
    gte: from ? new Date(from + "T00:00:00+08:00") : undefined,
    lt: to ? new Date(new Date(to + "T00:00:00+08:00").getTime() + 86_400_000) : undefined,
  };
}
