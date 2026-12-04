'use client';

import { Suspense } from 'react';
import { AttendanceWorkspace } from '@/components/attendance/attendance-workspace';
import { LoadingState } from '@/components/ui/loading-state';

export default function AttendancePage() {
  return <Suspense fallback={<LoadingState label="Loading attendance workspace…" />}><AttendanceWorkspace /></Suspense>;
}
