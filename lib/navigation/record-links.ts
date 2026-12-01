const destinations: Record<string, [string, string]> = {
  LEAD: ['/leads', 'leadId'], CLIENT: ['/clients', 'clientId'],
  PROJECT: ['/projects', 'projectId'], TASK: ['/tasks', 'taskId'],
  QUOTATION: ['/quotations', 'quotationId'], INVOICE: ['/invoices', 'invoiceId'],
  PAYMENT: ['/finance', 'paymentId'], EXPENSE: ['/finance', 'expenseId'],
  SITE: ['/sites', 'siteId'], CREDENTIAL: ['/credentials', 'credentialId'],
  ATTENDANCE: ['/attendance', 'audit'],
};

export function recordHref(kind: string | null | undefined, id: string | null | undefined): string | null {
  const destination = kind ? destinations[kind] : undefined;
  if (!destination || !id) return null;
  return `${destination[0]}?${destination[1]}=${encodeURIComponent(id)}`;
}

/** Notifications may navigate within this application only. */
export function notificationHref(notification: { actionUrl?: string | null; entityType?: string | null; entityId?: string | null }): string | null {
  const url = notification.actionUrl;
  if (url?.startsWith('/') && !url.startsWith('//') && !/[\\\r\n]/.test(url)) return url;
  return recordHref(notification.entityType, notification.entityId);
}
