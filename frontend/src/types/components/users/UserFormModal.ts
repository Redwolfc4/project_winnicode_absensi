export interface UserFormValues {
  name: string;
  email: string;
  password: string;
  jobTitle: string;
  department: string;
  /** Format backend, mis. "01 December 2026". */
  startDate: string;
  endDate: string;
  nik: string;
  phone: string;
  address: string;
  school: string;
  /** Format backend "08.00" (titik). */
  workStartTime: string;
  workEndTime: string;
}

