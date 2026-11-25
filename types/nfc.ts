import { NfcTagAction, NfcScanStatus, AttendanceState } from "@prisma/client";

export { NfcTagAction, NfcScanStatus, AttendanceState };

export interface NfcTagItem {
  id: string;
  name: string;
  token: string;
  action: NfcTagAction;
  assignedUserId: string | null;
  assignedUser?: {
    id: string;
    name: string;
    email: string;
    role: string;
  } | null;
  location?: string | null;
  isActive: boolean;
  description: string | null;
  lastScannedAt: string | null;
  createdAt: string;
  updatedAt: string;
  ndefText?: string;
  url?: string;
  _count?: {
    scanLogs: number;
  };
}

export interface NfcScanLogItem {
  id: string;
  tagId: string | null;
  tagName?: string | null;
  userId: string;
  userName?: string;
  userEmail?: string;
  action: NfcTagAction;
  status: NfcScanStatus;
  reason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  attendanceId: string | null;
  createdAt: string;
}

export type NfcTapActionType =
  | "CHECK_IN"
  | "CHECK_OUT"
  | "LUNCH_START"
  | "LUNCH_END"
  | "BREAK_START"
  | "BREAK_END"
  | "OVERTIME_START"
  | "OVERTIME_END"
  | "CHOICE_REQUIRED";

export interface NfcTapResponse {
  success: boolean;
  status: NfcScanStatus;
  action: NfcTapActionType;
  message: string;
  warning?: string | null;
  overageMinutes?: number;
  userName?: string;
  tagName?: string;
  timestamp?: string;
  durationMinutes?: number | null;
  currentState?: AttendanceState;
  lunchMinutesUsed?: number;
  lunchMinutesRemaining?: number;
  breakMinutesUsed?: number;
  breakMinutesRemaining?: number;
  overtimeMinutes?: number;
  regularMinutes?: number;
  requiresChoice?: boolean;
  popupMode?: "CHOICE" | "END_LUNCH" | "END_BREAK" | null;
  activeSessionElapsedMinutes?: number;
  hasTakenLunchToday?: boolean;
  record?: any;
  error?: string;
}

export interface NfcTagStatusResponse {
  valid: boolean;
  tag?: {
    id?: string;
    name: string;
    action: NfcTagAction;
    location?: string | null;
    isAssignedToCurrentUser: boolean;
    assignedUserName?: string | null;
  };
  userAttendanceState?: {
    isCheckedIn: boolean;
    isCheckedOut: boolean;
    currentState?: AttendanceState;
    checkInTime?: string | null;
    checkOutTime?: string | null;
    canCheckIn: boolean;
    canCheckOut: boolean;
    canLunchToggle?: boolean;
    canBreakToggle?: boolean;
    canBreakLunchCombined?: boolean;
    hasTakenLunchToday?: boolean;
    lunchMinutesUsed?: number;
    lunchOverageMinutes?: number;
    breakMinutesUsed?: number;
    breakMinutesRemaining?: number;
    activeSessionElapsedMinutes?: number;
    activeIntervalStart?: string | null;
    isPast10pmOrOvertimeWindow?: boolean;
    checkInBlockedReason?: string | null;
  };
  error?: string;
}

export interface CreateNfcTagInput {
  name: string;
  action: NfcTagAction;
  assignedUserId?: string | null;
  location?: string | null;
  description?: string | null;
}

export interface UpdateNfcTagInput {
  name?: string;
  action?: NfcTagAction;
  assignedUserId?: string | null;
  location?: string | null;
  isActive?: boolean;
  description?: string | null;
}

