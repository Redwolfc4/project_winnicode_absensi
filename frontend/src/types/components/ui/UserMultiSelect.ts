export interface UserMultiSelectProps {
  selectedEmails: string[];
  placeholder: string;
  selectAllLabel: string;
  clearLabel: string;
  enabled?: boolean;
  onChange: (emails: string[]) => void;
}

