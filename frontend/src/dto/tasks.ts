import { z } from "zod";
import type { Task } from "../models";

export const TaskItemDtoSchema = z.object({
  id: z.string(),
  email: z.string(),
  task_name: z.string(),
  description_task: z.string(),
  link_input: z.string(),
  deadline: z.string(),
  status: z.string(),
  step: z.number().optional(),
  total_steps: z.number().optional(),
  jobs: z.string(),
  departement: z.string(),
  progress_link: z.string(),
  progress_note: z.string(),
});
import type {
  AddTaskForm,
  AddTaskRequestDto,
  SubmitTaskForm,
  SubmitTaskRequestDto,
  TaskItemDto,
  TaskListResponseDto,
} from "../types/dto/tasks";
export type {
  AddTaskForm,
  AddTaskRequestDto,
  DeleteTaskRequestDto,
  SubmitTaskForm,
  SubmitTaskRequestDto,
  TaskItemDto,
  TaskListResponseDto,
  TaskWorkflowResponseDto,
  UpdateTaskRequestDto,
} from "../types/dto/tasks";

export const TaskListResponseDtoSchema = z.object({ items: z.array(TaskItemDtoSchema), total: z.number().default(0) });


export const fromTaskItemDto = (dto: TaskItemDto): Task => ({
  id: dto.id,
  email: dto.email,
  name: dto.task_name,
  description: dto.description_task,
  inputLink: dto.link_input,
  deadline: dto.deadline,
  status: dto.status,
  step: dto.step,
  totalSteps: dto.total_steps,
  jobTitle: dto.jobs,
  department: dto.departement,
  progressLink: dto.progress_link,
  progressNote: dto.progress_note,
});

export const fromTaskListResponse = (dto: TaskListResponseDto): Task[] =>
  dto.items.map(fromTaskItemDto);

export const AddTaskRequestDtoSchema = z.object({
  taskName: z.string(),
  description_task: z.string(),
  link_input: z.string(),
  deadline: z.string(),
  send_to_user: z.string(),
  jobs: z.string().optional(),
  departement: z.string().optional(),
});


export const toAddTaskRequest = (form: AddTaskForm): AddTaskRequestDto => ({
  taskName: form.name,
  description_task: form.description,
  link_input: form.inputLink,
  deadline: form.deadline,
  send_to_user: form.sendToUser,
});

export const UpdateTaskRequestDtoSchema = z.object({
  id: z.string(),
  status: z.string().optional(),
  task_name: z.string().optional(),
  description_task: z.string().optional(),
  deadline: z.string().optional(),
});


export const DeleteTaskRequestDtoSchema = z.object({ id: z.string() });


export const SubmitTaskRequestDtoSchema = z.object({
  id: z.string(),
  progress_link: z.string(),
  progress_note: z.string().optional(),
});


export const TaskWorkflowResponseDtoSchema = z.object({
  result: z.string(),
  msg: z.string().optional(),
  status: z.string(),
  step: z.number(),
  total_steps: z.number(),
});


export const toSubmitTaskRequest = (form: SubmitTaskForm): SubmitTaskRequestDto => ({
  id: form.id,
  progress_link: form.progressLink,
  progress_note: form.progressNote,
});
