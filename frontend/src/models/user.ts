export interface AttendanceCounts {
  present: number;
  late: number;
  absent: number;
  leave: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  department: string;
  jobTitle: string;
  role: number;
  photoUrl: string;
  nip: string;
  nik: string;
  phone: string;
  address: string;
  school: string;
  startDate: string;
  endDate: string;
  workStartTime: string;
  workEndTime: string;
  attendance: AttendanceCounts;
  faceEnrolled: boolean;
  faceEnrolledAt?: string | null;
}

export interface FaceTemplate {
  id: string;
  label: string;
  photoUrl: string;
  createdAt: string;
}
