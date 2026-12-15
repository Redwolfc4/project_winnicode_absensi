export type ShowcaseTab = "signin" | "signup";

export type ShowcaseDir = 1 | -1;

export interface AuthShowcaseProps {
  activeTab: ShowcaseTab;
}
