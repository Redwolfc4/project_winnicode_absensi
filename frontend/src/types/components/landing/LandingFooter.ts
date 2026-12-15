import type { Dictionary } from "../../languages";

export type FooterText = Dictionary["landing"]["footer"];

export interface LandingFooterProps {
  text: FooterText;
}
