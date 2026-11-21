export type LeaveCategory = "PAID" | "UNPAID" | "CASUAL" | "SICK";
export type LeaveState = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export interface LeaveRequestItem {
  id: string; userId: string; user: { id: string; name: string };
  startDate: string; endDate: string; days: number; type: LeaveCategory; status: LeaveState;
  reason: string | null; reviewNotes: string | null; reviewedBy: { id: string; name: string } | null;
  reviewedAt: string | null; createdAt: string;
}
export interface LeaveRequestList { records: LeaveRequestItem[]; total: number; page: number; totalPages: number }
