import type { z } from "zod";
import type {
  AbsenRecordSchema,
  AskSchema,
  ChangePasswordSchema,
  FaqItemSchema,
  ForgetRequestSchema,
  PASSWORD_RULES,
  ResetPasswordSchema,
  SignInSchema,
  SignUpSchema,
  TaskItemSchema,
  UserPublicSchema,
} from "../../lib/schemas";

export type PasswordRuleId = (typeof PASSWORD_RULES)[number]["id"];

/** First Zod message per form field, for inline field errors instead of one banner. */
export type FieldErrors = Record<string, string>;

export type UserPublic = z.infer<typeof UserPublicSchema>;
export type AbsenRecord = z.infer<typeof AbsenRecordSchema>;
export type TaskItem = z.infer<typeof TaskItemSchema>;
export type FaqItem = z.infer<typeof FaqItemSchema>;

export type SignInPayload = z.infer<typeof SignInSchema>;
export type SignUpPayload = z.infer<typeof SignUpSchema>;
export type ForgetRequestPayload = z.infer<typeof ForgetRequestSchema>;
export type ResetPasswordPayload = z.infer<typeof ResetPasswordSchema>;
export type AskPayload = z.infer<typeof AskSchema>;
export type ChangePasswordPayload = z.infer<typeof ChangePasswordSchema>;
