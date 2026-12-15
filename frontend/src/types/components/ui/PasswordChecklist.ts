import type { PasswordRuleId } from "../../lib/schemas";

export interface PasswordChecklistProps {
  password: string;
  labels: Record<PasswordRuleId, string>;
}

export interface RuleIconProps {
  passed: boolean;
}
