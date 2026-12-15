import { PASSWORD_RULES } from "../../lib/validation";
import type {
  PasswordChecklistProps,
  RuleIconProps,
} from "../../types/components/ui/PasswordChecklist";

function RuleIcon({ passed }: RuleIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5 shrink-0"
      aria-hidden="true"
    >
      {passed ? <path d="M4 12.5 9.5 18 20 6.5" /> : <path d="M6 6l12 12M18 6L6 18" />}
    </svg>
  );
}

/** Live per-rule checklist under a new-password field; ticks green as each rule is satisfied while typing. */
export default function PasswordChecklist({ password, labels }: PasswordChecklistProps) {
  return (
    <ul aria-live="polite" className="mt-2 space-y-1">
      {PASSWORD_RULES.map((rule) => {
        const passed = rule.test(password);
        return (
          <li
            key={rule.id}
            className={`flex items-center gap-1.5 text-xs ${
              passed ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-slate-500"
            }`}
          >
            <RuleIcon passed={passed} />
            {labels[rule.id]}
          </li>
        );
      })}
    </ul>
  );
}
