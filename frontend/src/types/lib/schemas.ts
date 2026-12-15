import type { PASSWORD_RULES } from "../../lib/validation";
import type {
  AskRequestDto,
  ChangePasswordRequestDto,
  ForgetRequestDto,
  ResetPasswordRequestDto,
  SignInRequestDto,
  SignUpRequestDto,
} from "../../dto";

export type PasswordRuleId = (typeof PASSWORD_RULES)[number]["id"];

/** First Zod message per form field, for inline field errors instead of one banner. */
export type FieldErrors = Record<string, string>;

export type SignInPayload = SignInRequestDto;
export type SignUpPayload = SignUpRequestDto;
export type ForgetRequestPayload = ForgetRequestDto;
export type ResetPasswordPayload = ResetPasswordRequestDto;
export type AskPayload = AskRequestDto;
export type ChangePasswordPayload = ChangePasswordRequestDto;
