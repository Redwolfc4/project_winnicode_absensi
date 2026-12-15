import type { ReactNode } from "react";
import type { UserPublic } from "../../lib/schemas";

export interface AppShellProps {
  children: ReactNode;
  user: UserPublic | null;
  title: string;
}
