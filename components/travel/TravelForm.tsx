import { AccountForm } from "@/components/accounts/AccountForm";

type Values = {
  title: string; origin: string; destination: string; startTime: string; endTime: string; purpose: string;
  budget: string; transport: string | null; companions: string | null;
};

export function TravelForm({ endpoint, values }: { endpoint: string; values?: Values }) {
  return <AccountForm endpoint={endpoint} method={values ? "PUT" : "POST"} label="保存草稿"
    next={values ? undefined : "/applications"} nextWithId={!values}>
    <label className="account-field">申请标题<input name="title" required maxLength={100} defaultValue={values?.title} /></label>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="account-field">出发地<input name="origin" required maxLength={100} defaultValue={values?.origin} /></label>
      <label className="account-field">目的地<input name="destination" required maxLength={100} defaultValue={values?.destination} /></label>
      <label className="account-field">出发时间<input name="startTime" type="datetime-local" min="2000-01-01T00:00" max="2099-12-31T23:59" required defaultValue={values?.startTime} /></label>
      <label className="account-field">结束时间<input name="endTime" type="datetime-local" min="2000-01-01T00:00" max="2099-12-31T23:59" required defaultValue={values?.endTime} /></label>
      <label className="account-field">交通方式（选填）<input name="transport" maxLength={50} defaultValue={values?.transport ?? ""} /></label>
      <label className="account-field">预算（元）<input name="budget" type="number" inputMode="decimal" min="0" max="9999999999.99" step="0.01" required defaultValue={values?.budget} /></label>
    </div>
    <p className="text-sm text-slate-600">时间按北京时间填写，差旅天数包含出发和结束当天。</p>
    <label className="account-field">出差目的<textarea name="purpose" rows={3} required maxLength={2000} defaultValue={values?.purpose} /></label>
    <label className="account-field">同行人员（选填）<input name="companions" maxLength={500} defaultValue={values?.companions ?? ""} /></label>
  </AccountForm>;
}
