export interface Task {
  id: string;
  email: string;
  name: string;
  description: string;
  inputLink: string;
  deadline: string;
  status: string;
  step?: number;
  totalSteps?: number;
  jobTitle: string;
  department: string;
  progressLink: string;
  progressNote: string;
}
