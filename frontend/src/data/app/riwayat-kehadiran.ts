export const ATTENDANCE_STATUS_VALUES = ["1", "2", "3", "4"] as const;

export type AttendanceStatusValue = (typeof ATTENDANCE_STATUS_VALUES)[number];
