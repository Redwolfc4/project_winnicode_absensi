"use client";

import { FormEvent, useRef, useState } from "react";
import { z } from "zod";
import { getDictionary } from "../../languages";
import { backendToIso, isoToBackend } from "../../lib/dates";
import { focusFirstError } from "../../lib/forms";
import { useLanguage } from "../../lib/useLanguage";
import { strongPasswordSchema, toFieldErrors } from "../../lib/validation";
import type { User } from "../../models";
import BaseModal from "../ui/BaseModal";
import FormField, { fieldInputClass } from "../ui/FormField";
import PeriodPicker from "../ui/PeriodPicker";
import SelectField from "../ui/SelectField";

export interface UserFormValues {
  name: string;
  email: string;
  password: string;
  jobTitle: string;
  department: string;
  /** Format backend, mis. "01 December 2026". */
  startDate: string;
  endDate: string;
  nik: string;
  phone: string;
  address: string;
  school: string;
  /** Format backend "08.00" (titik). */
  workStartTime: string;
  workEndTime: string;
}

const FORM_ID = "user-form";
const ORDER = ["name", "email", "password", "jobTitle", "department", "period"];

/**
 * Satu modal untuk tambah dan ubah akun (beda judul dan data awal). Field disusun vertikal:
 * label, kontrol, catatan; error tampil di bawah field dan fokus pindah ke field error pertama.
 */
const toTimeInput = (v: string) => v.replace(".", ":");
const fromTimeInput = (v: string) => v.replace(":", ".");

export default function UserFormModal({
  open,
  mode,
  initial,
  jobOptions,
  departments,
  loading,
  onSubmit,
  onClose,
}: {
  open: boolean;
  mode: "add" | "edit";
  initial: User | null;
  jobOptions: string[];
  departments?: string[];
  loading: boolean;
  onSubmit: (values: UserFormValues) => void;
  onClose: () => void;
}) {
  const dict = getDictionary(useLanguage());
  const t = dict.forms;
  const isAdd = mode === "add";
  const formRef = useRef<HTMLFormElement>(null);

  // State awal dihitung saat modal dibuka (komponen di-remount lewat key dari pemanggil).
  const [name, setName] = useState(initial?.name ?? "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [jobTitle, setJobTitle] = useState(initial?.jobTitle ?? jobOptions[0] ?? "Magang");
  const [department, setDepartment] = useState(initial?.department ?? "");
  const [start, setStart] = useState(backendToIso(initial?.startDate ?? ""));
  const [end, setEnd] = useState(backendToIso(initial?.endDate ?? ""));
  const [nik, setNik] = useState(initial?.nik ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [address, setAddress] = useState(initial?.address ?? "");
  const [school, setSchool] = useState(initial?.school ?? "");
  const [workStart, setWorkStart] = useState(toTimeInput(initial?.workStartTime ?? ""));
  const [workEnd, setWorkEnd] = useState(toTimeInput(initial?.workEndTime ?? ""));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const text = (max: number) =>
    z.string().trim().min(1, t.err.required).max(max, t.err.tooLong.replace("{max}", String(max)));
  const schema = z
    .object({
      name: text(100),
      email: isAdd ? z.string().trim().min(1, t.err.required).email(t.err.email).max(150) : z.string(),
      password: isAdd ? strongPasswordSchema : z.string(),
      jobTitle: z.string().min(1, t.err.required),
      department: text(100),
      start: z.string().min(1, t.err.period),
      end: z.string().min(1, t.err.period),
      nik: z.string().trim().max(16),
      phone: z.string().trim().max(15),
      address: z.string().trim().max(255),
      school: z.string().trim().max(100),
      workStart: z.string(),
      workEnd: z.string(),
    })
    .superRefine((v, ctx) => {
      if (v.start && v.end && v.end < v.start) ctx.addIssue({ code: "custom", path: ["period"], message: t.err.periodOrder });
    });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = schema.safeParse({ name, email, password, jobTitle, department, start, end, nik, phone, address, school, workStart, workEnd });
    if (!parsed.success) {
      const raw = toFieldErrors(parsed.error);
      // Error rentang dipetakan ke satu field "period" (kontrol tunggal).
      const next: Record<string, string> = { ...raw };
      if (raw.start || raw.end) next.period = raw.start ?? raw.end;
      delete next.start;
      delete next.end;
      setErrors(next);
      focusFirstError(formRef.current, ORDER, next);
      return;
    }
    setErrors({});
    onSubmit({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password,
      jobTitle,
      department: department.trim(),
      startDate: isoToBackend(start),
      endDate: isoToBackend(end),
      nik: nik.trim(),
      phone: phone.trim(),
      address: address.trim(),
      school: school.trim(),
      workStartTime: workStart ? fromTimeInput(workStart) : "",
      workEndTime: workEnd ? fromTimeInput(workEnd) : "",
    });
  };

  // aria-describedby/aria-invalid disuntikkan FormField otomatis dari hint+error yang ter-render.
  const ctl = (key: string) => ({
    id: `${FORM_ID}-${key}`,
    name: key,
  });
  const clear = (key: string) => setErrors((prev) => ({ ...prev, [key]: "" }));

  return (
    <BaseModal
      id="user-form-modal"
      overlay
      open={open}
      onClose={onClose}
      title={isAdd ? dict.dashboard.addAccount : `${dict.dashboard.editAccount}: ${initial?.email ?? ""}`}
      closeLabel={dict.common.close}
      actions={[
        { label: dict.common.cancel, variant: "secondary", onClick: onClose },
        { label: dict.common.save, form: FORM_ID, loading },
      ]}
    >
      <form id={FORM_ID} ref={formRef} onSubmit={submit} noValidate className="space-y-4">
        <FormField label={t.label.name} htmlFor={`${FORM_ID}-name`} hint={t.help.name} error={errors.name} required>
          <input {...ctl("name")} value={name} maxLength={100} autoComplete="off" onChange={(e) => { setName(e.target.value); clear("name"); }} className={fieldInputClass(!!errors.name)} />
        </FormField>

        {isAdd && (
          <>
            <FormField label={t.label.email} htmlFor={`${FORM_ID}-email`} hint={t.help.email} error={errors.email} required>
              <input {...ctl("email")} type="email" value={email} maxLength={150} autoComplete="off" onChange={(e) => { setEmail(e.target.value); clear("email"); }} className={fieldInputClass(!!errors.email)} />
            </FormField>
            <FormField label={t.label.password} htmlFor={`${FORM_ID}-password`} hint={t.help.password} error={errors.password} required>
              <input {...ctl("password")} type="password" value={password} autoComplete="new-password" onChange={(e) => { setPassword(e.target.value); clear("password"); }} className={fieldInputClass(!!errors.password)} />
            </FormField>
          </>
        )}

        <FormField label={t.label.jobs} htmlFor={`${FORM_ID}-jobTitle`} hint={t.help.jobs} error={errors.jobTitle} required>
          <SelectField {...ctl("jobTitle")} value={jobTitle} hasError={!!errors.jobTitle} onChange={(e) => setJobTitle(e.target.value)}>
            {jobOptions.map((j) => (
              <option key={j} value={j}>
                {j}
              </option>
            ))}
          </SelectField>
        </FormField>

        <FormField label={t.label.department} htmlFor={`${FORM_ID}-department`} hint={t.help.department} error={errors.department} required>
          {departments && departments.length > 0 ? (
            <SelectField
              {...ctl("department")}
              value={department}
              hasError={!!errors.department}
              onChange={(e) => {
                setDepartment(e.target.value);
                clear("department");
              }}
            >
              {department && !departments.includes(department) ? <option value={department}>{department}</option> : null}
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </SelectField>
          ) : (
            <input {...ctl("department")} value={department} maxLength={100} onChange={(e) => { setDepartment(e.target.value); clear("department"); }} className={fieldInputClass(!!errors.department)} />
          )}
        </FormField>

        <FormField label={t.label.period} htmlFor={`${FORM_ID}-period`} hint={t.help.period} error={errors.period} required>
          <PeriodPicker
            id={`${FORM_ID}-period`}
            name="period"
            invalid={!!errors.period}
            describedBy={`${FORM_ID}-period-helper${errors.period ? ` ${FORM_ID}-period-error` : ""}`}
            start={start}
            end={end}
            onChange={(s, e) => { setStart(s); setEnd(e); clear("period"); }}
          />
        </FormField>

        <FormField label={dict.profile.nik} htmlFor={`${FORM_ID}-nik`} hint={t.help.nik} error={errors.nik}>
          <input {...ctl("nik")} type="text" inputMode="numeric" maxLength={16} value={nik} onChange={(e) => { setNik(e.target.value.replace(/\D/g, "")); clear("nik"); }} className={fieldInputClass(!!errors.nik)} />
        </FormField>

        <FormField label={dict.profile.phone} htmlFor={`${FORM_ID}-phone`} hint={t.help.phone} error={errors.phone}>
          <input {...ctl("phone")} type="tel" inputMode="numeric" maxLength={15} value={phone} onChange={(e) => { setPhone(e.target.value.replace(/\D/g, "")); clear("phone"); }} className={fieldInputClass(!!errors.phone)} />
        </FormField>

        <FormField label={dict.profile.school} htmlFor={`${FORM_ID}-school`} hint={t.help.school} error={errors.school}>
          <input {...ctl("school")} type="text" maxLength={100} value={school} onChange={(e) => { setSchool(e.target.value); clear("school"); }} className={fieldInputClass(!!errors.school)} />
        </FormField>

        <FormField label={dict.profile.address} htmlFor={`${FORM_ID}-address`} hint={t.help.address} error={errors.address}>
          <textarea {...ctl("address")} maxLength={255} rows={2} value={address} onChange={(e) => { setAddress(e.target.value); clear("address"); }} className={fieldInputClass(!!errors.address)} />
        </FormField>

        <FormField label={dict.dashboard.workHours} htmlFor={`${FORM_ID}-workStart`} hint={t.help.workHours} error={errors.workStart}>
          <div className="flex items-center gap-2">
            <input {...ctl("workStart")} type="time" value={workStart} aria-invalid={!!errors.workStart} aria-describedby={`${FORM_ID}-workStart-helper${errors.workStart ? ` ${FORM_ID}-workStart-error` : ""}`} onChange={(e) => { setWorkStart(e.target.value); clear("workStart"); }} className={fieldInputClass(!!errors.workStart)} />
            <span aria-hidden="true">–</span>
            <input {...ctl("workEnd")} type="time" value={workEnd} aria-invalid={!!errors.workEnd} aria-describedby={`${FORM_ID}-workStart-helper${errors.workStart ? ` ${FORM_ID}-workStart-error` : ""}`} onChange={(e) => { setWorkEnd(e.target.value); clear("workEnd"); }} className={fieldInputClass(!!errors.workEnd)} />
            <span className="text-xs text-slate-500">WIB</span>
          </div>
        </FormField>
      </form>
    </BaseModal>
  );
}
