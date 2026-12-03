import {ATTENDANCE_POLICY,computeLiveIntervalMetrics} from '@/lib/services/attendance.service';
export function attendancePaidPreview(record:Parameters<typeof computeLiveIntervalMetrics>[0],now:Date){
 const metrics=computeLiveIntervalMetrics(record,now);
 return {regularMinutes:metrics.regularMinutes,lunchMinutes:metrics.lunchMinutes,breakMinutes:metrics.breakMinutes,paidMinutes:metrics.regularMinutes+Math.min(metrics.lunchMinutes,ATTENDANCE_POLICY.lunchDailyAllowanceMinutes)+Math.min(metrics.breakMinutes,ATTENDANCE_POLICY.breakDailyAllowanceMinutes)};
}
