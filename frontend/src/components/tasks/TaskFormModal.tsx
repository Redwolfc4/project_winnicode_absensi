"use client";

import { FormEvent, useRef, useState } from "react";
import { z } from "zod";
import { getDictionary } from "../../languages";
import { focusFirstError } from "../../lib/forms";
import { useLanguage } from "../../lib/useLanguage";
import { toFieldErrors } from "../../lib/validation";
import BaseModal from "../ui/BaseModal";
import FormField, { fieldInputClass } from "../ui/FormField";
import LinkOrUploadField from "../ui/LinkOrUploadField";
import UserNameSelect from "../ui/UserNameSelect";
import type { TaskFormValues } from "../../types/components/tasks/TaskFormModal";

export type { TaskFormValues } from "../../types/components/tasks/TaskFormModal";

const FORM_ID = "task-form";
const ORDER = ["name", "sendToUser", "deadline", "inputLink", "description"];
const URL_OK = /^(https?:\/\/|\/api\/uploads\/document\/)/i;

/** Modal tambah tugas: field vertikal, error inline, fokus ke error pertama. */
export default function TaskFormModal({
  open,
  title,
  loading,
  onSubmit,
  onClose,
}: {
  open: boolean;
  title: string;
  loading: boolean;
  onSubmit: (v: TaskFormValues) => void;
  onClose: () => void;
}) {
  const dict = getDictionary(useLanguage());
  const t = dict.forms;
  const formRef = useRef<HTMLFormElement>(null);
  const [v, setV] = useState<TaskFormValues>({ name: "", sendToUser: "", deadline: "", inputLink: "", description: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const schema = z.object({
    name: z.string().trim().min(1, t.err.required).max(150, t.err.tooLong.replace("{max}", "150")),
    sendToUser: z.string().trim().min(1, t.err.required).email(t.err.email),
    deadline: z.string().min(1, t.err.required),
    inputLink: z.string().trim().max(500).refine((s) => !s || URL_OK.test(s), t.err.url),
    description: z.string().trim().min(1, t.err.required).max(2000, t.err.tooLong.replace("{max}", "2000")),
  });

  const set = (key: keyof TaskFormValues, value: string) => {
    setV((p) => ({ ...p, [key]: value }));
    setErrors((p) => ({ ...p, [key]: "" }));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = schema.safeParse(v);
    if (!parsed.success) {
      const next = toFieldErrors(parsed.error);
      setErrors(next);
      focusFirstError(formRef.current, ORDER, next);
      return;
    }
    onSubmit({ ...v, name: v.name.trim(), sendToUser: v.sendToUser.trim(), description: v.description.trim() });
  };

  const id = (k: string) => `${FORM_ID}-${k}`;
  const ctl = (k: keyof TaskFormValues) => ({
    id: id(k),
    name: k,
  });

  return (
    <BaseModal
      id="task-form-modal"
      overlay
      open={open}
      onClose={onClose}
      title={title}
      closeLabel={dict.common.close}
      actions={[
        { label: dict.common.cancel, variant: "secondary", onClick: onClose },
        { label: dict.common.save, form: FORM_ID, loading },
      ]}
    >
      <form id={FORM_ID} ref={formRef} onSubmit={submit} noValidate className="space-y-4">
        <FormField label={t.label.taskName} htmlFor={id("name")} hint={t.help.taskName} error={errors.name} required>
          <input {...ctl("name")} value={v.name} maxLength={150} onChange={(e) => set("name", e.target.value)} className={fieldInputClass(!!errors.name)} />
        </FormField>
        <FormField label={t.label.recipient} htmlFor={id("sendToUser")} hint={t.help.recipient} error={errors.sendToUser} required>
          <UserNameSelect
            {...ctl("sendToUser")}
            value={v.sendToUser}
            placeholder={dict.rbac.selectUser}
            enabled={open}
            hasError={!!errors.sendToUser}
            describedBy={`${id("sendToUser")}-helper${errors.sendToUser ? ` ${id("sendToUser")}-error` : ""}`}
            onChange={(email) => set("sendToUser", email)}
          />
        </FormField>
        <FormField label={t.label.deadline} htmlFor={id("deadline")} hint={t.help.deadline} error={errors.deadline} required>
          <input {...ctl("deadline")} type="datetime-local" value={v.deadline} onChange={(e) => set("deadline", e.target.value)} className={fieldInputClass(!!errors.deadline)} />
        </FormField>
        <FormField label={t.label.link} htmlFor={id("inputLink")} hint={t.help.link} error={errors.inputLink}>
          <LinkOrUploadField
            id={id("inputLink")}
            name="inputLink"
            invalid={!!errors.inputLink}
            describedBy={`${id("inputLink")}-helper${errors.inputLink ? ` ${id("inputLink")}-error` : ""}`}
            value={v.inputLink}
            onChange={(val) => set("inputLink", val)}
          />
        </FormField>
        <FormField label={t.label.description} htmlFor={id("description")} hint={t.help.description} error={errors.description} required>
          <textarea {...ctl("description")} rows={4} value={v.description} maxLength={2000} onChange={(e) => set("description", e.target.value)} className={fieldInputClass(!!errors.description)} />
        </FormField>
      </form>
    </BaseModal>
  );
}
