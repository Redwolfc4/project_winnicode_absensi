import type { z } from "zod";
import type {
  AddTaskRequestDtoSchema,
  DeleteTaskRequestDtoSchema,
  SubmitTaskRequestDtoSchema,
  TaskItemDtoSchema,
  TaskListResponseDtoSchema,
  TaskWorkflowResponseDtoSchema,
  UpdateTaskRequestDtoSchema,
} from "../../dto/tasks";

export type TaskItemDto = z.infer<typeof TaskItemDtoSchema>;
export type TaskListResponseDto = z.infer<typeof TaskListResponseDtoSchema>;
export type AddTaskRequestDto = z.infer<typeof AddTaskRequestDtoSchema>;

export interface AddTaskForm {
  name: string;
  description: string;
  inputLink: string;
  deadline: string;
  sendToUser: string;
}

export type UpdateTaskRequestDto = z.infer<typeof UpdateTaskRequestDtoSchema>;
export type DeleteTaskRequestDto = z.infer<typeof DeleteTaskRequestDtoSchema>;
export type SubmitTaskRequestDto = z.infer<typeof SubmitTaskRequestDtoSchema>;

export interface SubmitTaskForm {
  id: string;
  progressLink: string;
  progressNote: string;
}

export type TaskWorkflowResponseDto = z.infer<typeof TaskWorkflowResponseDtoSchema>;

