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
  photoUrl?: string | null;
  faceVerified?: boolean;
  faceScore?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  accuracyM?: number | null;
  distanceM?: number | null;
  locationStatus?: string;
  locationName?: string;
  dateIso?: string | null;
  checkoutNoteText?: string;
}
