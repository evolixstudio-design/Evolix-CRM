import { NfcTagAction, NfcScanStatus } from "@prisma/client";

export { NfcTagAction, NfcScanStatus };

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

export interface NfcTapResponse {
  success: boolean;
  status: NfcScanStatus;
  action: "CHECK_IN" | "CHECK_OUT";
  message: string;
  userName?: string;
  tagName?: string;
  timestamp?: string;
  durationMinutes?: number | null;
  record?: any;
  error?: string;
}

export interface NfcTagStatusResponse {
  valid: boolean;
  tag?: {
    name: string;
    action: NfcTagAction;
    isAssignedToCurrentUser: boolean;
    assignedUserName?: string | null;
  };
  userAttendanceState?: {
    isCheckedIn: boolean;
    isCheckedOut: boolean;
    checkInTime?: string | null;
    checkOutTime?: string | null;
    canCheckIn: boolean;
    canCheckOut: boolean;
  };
  error?: string;
}

export interface CreateNfcTagInput {
  name: string;
  action: NfcTagAction;
  assignedUserId?: string | null;
  description?: string | null;
}

export interface UpdateNfcTagInput {
  name?: string;
  action?: NfcTagAction;
  assignedUserId?: string | null;
  isActive?: boolean;
  description?: string | null;
}

