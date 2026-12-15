export interface LanguageOption {
  code: string;
  label: string;
}

export interface FlagProps {
  code: string;
}

export interface LanguageSelectProps {
  value: string;
  options: LanguageOption[];
  onChange: (code: string) => void;
  label: string;
}
