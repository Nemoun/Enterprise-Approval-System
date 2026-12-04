"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import type { FieldErrors, ResolverResult } from "react-hook-form";
import { dynamicValues } from "@/lib/schemas/templates";
import type { Field } from "@/lib/schemas/templates";

type Inputs = { title: string; values: Record<string, string> };

export function DynamicForm({ fields, versionId, title = "", values = {}, applicationId }: {
  fields: Field[]; versionId: string; title?: string; values?: Record<string, string>; applicationId?: string;
}) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const { register, handleSubmit, formState } = useForm<Inputs>({
    defaultValues: { title, values },
    resolver: (input): ResolverResult<Inputs> => {
      const errors: FieldErrors<Inputs> = {};
      if (!input.title.trim() || input.title.trim().length > 100) {
        errors.title = { type: "validate", message: "标题须填写，且不能超过 100 字。" };
      }
      const result = dynamicValues(fields, false).safeParse(input.values);
      if (!result.success) {
        const fieldErrors: Record<string, { type: string; message: string }> = {};
        for (const issue of result.error.issues) fieldErrors[String(issue.path[0])] = { type: "validate", message: issue.message };
        errors.values = fieldErrors;
      }
      return result.success && !errors.title
        ? { values: { title: input.title.trim(), values: input.values }, errors: {} }
        : { values: {}, errors };
    },
  });
  async function save(input: Inputs) {
    setFeedback(undefined);
    try {
      const response = await fetch(applicationId ? `/api/applications/${applicationId}` : "/api/applications", {
        method: applicationId ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "CUSTOM", templateVersionId: versionId, ...input }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setFeedback({ error: true, text: body?.error?.message ?? "保存失败，请重试。" });
        return;
      }
      if (!applicationId) {
        const { id } = await response.json();
        router.push(`/applications/${id}`);
      } else setFeedback({ error: false, text: "草稿已保存。" });
      router.refresh();
    } catch {
      setFeedback({ error: true, text: "连接中断，请稍后重试。" });
    }
  }

  return <form onSubmit={handleSubmit(save)} className="space-y-3">
    <fieldset disabled={formState.isSubmitting} className="space-y-4">
      <label className="account-field">申请标题<input {...register("title")} maxLength={100} required />
        {formState.errors.title && <span role="alert" className="text-red-800">{formState.errors.title.message}</span>}
      </label>
      {fields.map((field) => {
        if (field.type === "attachment") return <p key={field.key} className="text-sm text-slate-600">
          {field.label}{field.required ? "（必填）" : "（选填）"}：{applicationId ? "在下方附件区上传。" : "保存草稿后上传。"}
        </p>;
        const control = register(`values.${field.key}`);
        const hint = field.validation;
        return <div key={field.key}>
          <label className="account-field">{field.label}{field.required && "（提交时必填）"}
            {field.type === "textarea" ? <textarea {...control} rows={3} maxLength={hint?.maxLength ?? 4000} />
              : field.type === "radio" ? <select {...control}><option value="">请选择</option>
                {field.options?.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
                : <input {...control}
                  type={field.type === "date" ? "date" : field.type === "number" || field.type === "amount" ? "number" : "text"}
                  step={field.type === "amount" ? "0.01" : field.type === "number" ? "any" : undefined}
                  min={hint?.min ?? (field.type === "amount" ? 0 : undefined)} max={hint?.max}
                  maxLength={field.type === "text" ? hint?.maxLength ?? 4000 : undefined} />}
          </label>
          {formState.errors.values?.[field.key]?.message && <p role="alert" className="text-sm text-red-800">{formState.errors.values[field.key]?.message}</p>}
        </div>;
      })}
      <button type="submit" className="account-button">{formState.isSubmitting ? "保存中…" : "保存草稿"}</button>
    </fieldset>
    {feedback && <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "text-sm text-red-800" : "text-sm text-teal-800"}>{feedback.text}</p>}
  </form>;
}
