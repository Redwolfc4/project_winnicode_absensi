export interface AttendanceRecord {
  id: string;
  userId: string;
  name: string;
  jobTitle: string;
  department: string;
  status: number | string;
  checkInTime: string;
  checkOutTime: string;
  checkOutNote: number | string;
  date: string;
}
