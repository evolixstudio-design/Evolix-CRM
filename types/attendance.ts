import { UserRole } from "./index";
import { AttendanceState, AttendanceIntervalType } from "@prisma/client";

export type AttendanceStatusType = "PRESENT" | "ABSENT" | "HALF_DAY" | "LEAVE";
export type AttendanceStateType = AttendanceState;

export interface AttendanceIntervalItem {
  id: string;
  type: AttendanceIntervalType;
  startTime: string;
  endTime: string | null;
  durationMins: number | null;
  isPaid: boolean;
  isFlagged: boolean;
  flagReason: string | null;
  notes: string | null;
}

export interface AttendanceItem {
  id: string;
  userId: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
  };
  date: string; // YYYY-MM-DD
  checkIn: string | null; // ISO string or HH:MM AM/PM
  checkOut: string | null;
  status: AttendanceStatusType;
  currentState: AttendanceStateType;
  notes: string | null;
  durationMinutes: number | null;
  regularMinutes: number;
  lunchMinutes: number;
  breakMinutes: number;
  overtimeMinutes: number;
  isCutoffProcessed: boolean;
  cutoffProcessedAt: string | null;
  isNfcVerified?: boolean;
  intervals?: AttendanceIntervalItem[];
  createdAt: string;
  updatedAt: string;
}

export interface TodayAttendanceStatus {
  hasCheckedIn: boolean;
  hasCheckedOut: boolean;
  checkInTime: string | null;
  checkOutTime: string | null;
  status: AttendanceStatusType | null;
  currentState: AttendanceStateType;
  durationMinutes: number | null;
  regularMinutes: number;
  lunchMinutesUsed: number;
  lunchMinutesRemaining: number;
  hasTakenLunchToday: boolean;
  breakMinutesUsed: number;
  breakMinutesRemaining: number;
  overtimeMinutes: number;
  activeIntervalStart: string | null;
  activeIntervalType: AttendanceIntervalType | null;
  intervals?: AttendanceIntervalItem[];
  record: AttendanceItem | null;
}

export interface AttendanceSummary {
  totalRecords: number;
  totalActiveTeam?: number;
  presentToday?: number;
  absentToday?: number;
  halfDayToday?: number;
  leaveToday?: number;
  presentCount: number;
  absentCount: number;
  halfDayCount: number;
  leaveCount: number;
}

export interface AttendanceFilterOptions {
  page?: number;
  limit?: number;
  userId?: string;
  startDate?: string;
  endDate?: string;
  status?: AttendanceStatusType;
}

export interface PaginatedAttendanceResponse {
  records: AttendanceItem[];
  summary: AttendanceSummary;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
