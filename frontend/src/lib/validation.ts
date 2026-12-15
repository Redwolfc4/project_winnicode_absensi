import { z } from "zod";
import type { FieldErrors, PasswordRuleId } from "../types/lib/schemas";

/** Single source of truth for password rules — shared by Zod validation, the live checklist UI, and mirrored by `validate_password_policy` in backend `absensi_core`. */
export const PASSWORD_RULES = [
  { id: "length", test: (pw: string) => pw.length >= 8 },
  { id: "uppercase", test: (pw: string) => /[A-Z]/.test(pw) },
  { id: "lowercase", test: (pw: string) => /[a-z]/.test(pw) },
  { id: "number", test: (pw: string) => /[0-9]/.test(pw) },
  { id: "symbol", test: (pw: string) => /[^A-Za-z0-9]/.test(pw) },
] as const;

const PASSWORD_RULE_MESSAGES: Record<PasswordRuleId, string> = {
  length: "Password minimal 8 karakter",
  uppercase: "Password harus mengandung huruf besar (A-Z)",
  lowercase: "Password harus mengandung huruf kecil (a-z)",
  number: "Password harus mengandung angka (0-9)",
  symbol: "Password harus mengandung simbol (!@#$%^&*)",
};

/** Password for any form that creates a new password (change, reset). Sign-in stays lenient so legacy accounts keep working. */
export const strongPasswordSchema = z.string().superRefine((pw, ctx) => {
  for (const rule of PASSWORD_RULES) {
    if (!rule.test(pw)) {
      ctx.addIssue({ code: "custom", message: PASSWORD_RULE_MESSAGES[rule.id] });
    }
  }
});

/** First Zod message per field, for inline field errors instead of one banner. */
export function toFieldErrors(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!errors[key]) errors[key] = issue.message;
  }
  return errors;
}
