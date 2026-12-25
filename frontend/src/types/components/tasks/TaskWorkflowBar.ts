export const WORKFLOW_STAGES = ["Pending", "Submitted", "Diterima", "Selesai"] as const;

export type WorkflowStage = (typeof WORKFLOW_STAGES)[number];

export interface TaskWorkflowBarProps {
  status: string;
  step?: number;
  totalSteps?: number;
  variant?: "compact" | "full";
  onAdvance?: () => void;
  advancing?: boolean;
}

