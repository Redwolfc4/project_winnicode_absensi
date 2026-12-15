import type { ReactNode } from "react";
import type { User } from "../../models";

export interface AppShellProps {
  children: ReactNode;
  user: User | null;
  title: string;
}
