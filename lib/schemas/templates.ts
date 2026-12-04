import { z } from "zod";
import { id } from "@/lib/schemas/accounts";
import { budget, toCents } from "@/lib/schemas/travel";

export const fieldKey = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/).refine((key) => key !== "constructor" && key !== "prototype");
export const fieldType = z.enum(["text", "textarea", "number", "amount", "date", "radio", "attachment"]);
export const fieldLabels: Record<z.infer<typeof fieldType>, string> = {
  text: "单行文本", textarea: "多行文本", number: "数字", amount: "金额", date: "日期", radio: "单选", attachment: "附件",
};
const text = (max: number) => z.string().trim().min(1).max(max);
const numericFields = ["number", "amount"];
const textFields = ["text", "textarea"];
const validationSchema = z.strictObject({
  min: z.number().min(-1e12).max(1e12).optional(),
  max: z.number().min(-1e12).max(1e12).optional(),
  maxLength: z.number().int().min(1).max(4000).optional(),
});

export const formField = z.strictObject({
  key: fieldKey, label: text(100), type: fieldType, required: z.boolean(),
  options: z.array(text(80)).max(20).optional(),
  validation: validationSchema.optional(),
}).superRefine(({ type, options, validation }, ctx) => {
  if (type === "radio" ? !options || options.length < 2 || new Set(options).size !== options.length : options !== undefined) {
    ctx.addIssue({ code: "custom", path: ["options"], message: "单选字段需要至少两个互不重复的选项。其他字段不接受选项。" });
  }
  if (!validation) return;
  const { min, max, maxLength } = validation;
  const numeric = min !== undefined || max !== undefined;
  const bounds = [min, max].filter((value): value is number => value !== undefined);
  if ((numeric && !numericFields.includes(type)) || (maxLength !== undefined && !textFields.includes(type))
    || (min !== undefined && max !== undefined && min > max)
    || (type === "amount" && bounds.some((value) => !budget.safeParse(String(value)).success))) {
    ctx.addIssue({ code: "custom", path: ["validation"], message: "校验规则与字段类型不匹配，或最小值大于最大值。" });
  }
});

export const templateFields = z.array(formField).max(30).refine((fields) =>
  new Set(fields.map(({ key }) => key)).size === fields.length, "字段标识不能重复。");
export const approverRule = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("DEPT_MANAGER") }),
  z.strictObject({ type: z.literal("USER"), userId: id }),
]);
export const templateNode = z.strictObject({ name: text(100), rule: approverRule });
export const templateBody = z.strictObject({
  name: text(100), description: z.string().trim().max(255).default(""),
  departments: z.array(id).max(100).refine((ids) => new Set(ids).size === ids.length),
  fields: templateFields, nodes: z.array(templateNode).max(20),
});
export const templateEdit = templateBody.extend({ baseId: id, revision: z.number().int().nonnegative() });
export const templatePublish = z.strictObject({ versionId: id, revision: z.coerce.number<string>().int().nonnegative() });
export const templateEnable = z.strictObject({ enabled: z.enum(["true", "false"]).transform((value) => value === "true").or(z.boolean()) });
export const customDraft = z.strictObject({
  type: z.literal("CUSTOM"), title: text(100), templateVersionId: id,
  values: z.record(fieldKey, z.string().max(4000)).refine((values) => Object.keys(values).length <= 30),
});

export type Field = z.infer<typeof formField>;
export type TemplateBody = z.infer<typeof templateBody>;
export type CustomDraft = z.infer<typeof customDraft>;

export function dynamicValues(fields: Field[], requireComplete: boolean) {
  const shape: Record<string, z.ZodType<string | undefined>> = {};
  for (const field of fields) {
    if (field.type === "attachment") continue;
    const { min, max, maxLength } = field.validation ?? {};
    const value = z.string().trim().max(maxLength ?? 4000).refine((input) => {
      if (!input) return !requireComplete || !field.required;
      if (field.type === "date") return z.iso.date().safeParse(input).success;
      if (field.type === "radio") return field.options?.includes(input) ?? false;
      if (field.type === "amount") {
        if (!budget.safeParse(input).success) return false;
        const cents = toCents(input);
        return (min === undefined || cents >= toCents(String(min))) && (max === undefined || cents <= toCents(String(max)));
      }
      if (field.type === "number") {
        if (!/^-?\d{1,12}(?:\.\d{1,8})?$/.test(input)) return false;
        const number = Number(input);
        return (min === undefined || number >= min) && (max === undefined || number <= max);
      }
      return true;
    }, "请检查必填项或字段格式。");
    shape[field.key] = requireComplete && field.required ? value : value.optional();
  }
  return z.strictObject(shape);
}
