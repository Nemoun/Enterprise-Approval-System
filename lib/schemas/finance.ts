import { z } from "zod";
import { id } from "@/lib/schemas/accounts";
import { customDraft } from "@/lib/schemas/templates";
import { budget, toCents, travelDraft } from "@/lib/schemas/travel";

export const applicationType = z.enum(["TRAVEL", "PURCHASE", "EXPENSE", "CUSTOM"]);
export type ApplicationType = z.infer<typeof applicationType>;
export const applicationLabels: Record<ApplicationType, string> = { TRAVEL: "差旅", PURCHASE: "采购", EXPENSE: "报销", CUSTOM: "自定义流程" };
export const purchaseThresholdKey = "PURCHASE_HIGH_AMOUNT_CENTS";
export const defaultPurchaseThresholdCents = "500000";

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).default("");
const amount = budget.refine((value) => /^\d/.test(value) && /[1-9]/.test(value), "金额须大于零。");
const date = z.iso.date().refine((value) => /^20\d{2}-/.test(value));
export const fileUsage = z.enum(["GENERAL_ATTACHMENT", "QUOTE_ATTACHMENT", "QUOTE_SCREENSHOT", "EXPENSE_ITEM", "CUSTOM_FIELD"]);

const purchaseItem = z.strictObject({
  name: text(100), spec: optionalText(100), quantity: z.number().int().min(1).max(100000),
  unit: text(20), unitPrice: amount,
});
const supplierQuote = z.strictObject({
  id: id.optional(), supplierName: text(100), quoteDate: date,
  quoteAmount: amount.or(z.literal("")).default(""), detail: optionalText(2000),
  link: z.url({ protocol: /^https?$/ }).max(255).or(z.literal("")).default(""),
});
export const purchaseDraft = z.strictObject({
  type: z.literal("PURCHASE"), title: text(100), reason: text(2000), expectedArrivalDate: date,
  budget, project: optionalText(100), choiceReason: optionalText(2000), singleSourceReason: optionalText(2000),
  remark: optionalText(2000), items: z.array(purchaseItem).max(50), quotes: z.array(supplierQuote).max(20),
  chosenQuoteIndex: z.number().int().min(0).max(19).optional(),
});
const expenseItem = z.strictObject({
  id: id.optional(), typeId: id, occurredDate: date, purpose: text(255), amount,
  noReceipt: z.boolean().default(false), noReceiptReason: optionalText(255),
});
export const expenseDraft = z.strictObject({
  type: z.literal("EXPENSE"), title: text(100), description: text(2000), remark: optionalText(2000),
  linkedApplicationId: id.or(z.literal("")).default(""), items: z.array(expenseItem).max(50),
});
export const applicationDraft = z.union([purchaseDraft, expenseDraft, customDraft, travelDraft]);
export type FinanceDraft = z.infer<typeof purchaseDraft> | z.infer<typeof expenseDraft>;
export type Draft = z.infer<typeof applicationDraft>;

export function financeTotal(input: FinanceDraft) {
  return input.type === "PURCHASE"
    ? input.items.reduce((sum, item) => sum + BigInt(item.quantity) * toCents(item.unitPrice), 0n)
    : input.items.reduce((sum, item) => sum + toCents(item.amount), 0n);
}

export const expenseTypeChange = z.strictObject({
  code: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_]{1,29}$/),
  name: text(50), isActive: z.union([z.boolean(), z.enum(["true", "false"]).transform((value) => value === "true")]),
});

export function dateValue(date: Date) {
  return date.toISOString().slice(0, 10);
}
