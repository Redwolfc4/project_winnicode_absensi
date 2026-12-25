import type { User } from "../../../models";

export interface UserNameSelectProps {
  id?: string;
  name?: string;
  value: string;
  placeholder: string;
  ariaLabel?: string;
  describedBy?: string;
  hasError?: boolean;
  enabled?: boolean;
  className?: string;
  onChange: (email: string, user: User | null) => void;
}

