import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/db/prisma';
import { AppError } from '@/lib/errors';
import { workflowActor, quotationSnapshotMatches } from './project-workflow.service';
import type { CommercialDocument } from '@/types/commercial-document';

const amount = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value).toFixed(2);
const metadataSections = (notes: string | null): CommercialDocument['sections'] => {
  if (!notes?.trim().startsWith('{')) return [];
  try {
    const metadata = JSON.parse(notes) as Record<string, unknown>;
    return Object.entries({deliverablesSummary: 'Scope', features: 'Included deliverables', milestones: 'Milestones', estimatedTimeline: 'Schedule', revisions: 'Revisions', clientRequirements: 'Client requirements', importantNotes: 'Notes', optionalIntegrations: 'Optional integrations', suitableFor: 'Suitable for', termsList: 'Additional terms'})
      .flatMap(([key, title]) => {
        const value = metadata[key];
        const text = typeof value === 'string' ? value : Array.isArray(value) ? value.map(item => typeof item === 'string' ? item : item && typeof item === 'object' && typeof item.label === 'string' ? `${item.label}${typeof item.percentage === 'number' ? ` (${item.percentage}%)` : ''}` : '').filter(Boolean).join('\n') : '';
        return text ? [{title, text}] : [];
      });
  } catch { return []; }
};

/** Read-only saved-record document. Opening or printing never issues, sends or records payment. */
export async function getCommercialDocument(actorId: string, kind: 'quotation' | 'invoice', id: string): Promise<CommercialDocument> {
  z.string().uuid().parse(id);
  return prisma.$transaction(async tx => {
    await workflowActor(tx, actorId, true);
    const settings = await tx.companySettings.findUnique({where: {code: 'EVOLIX_DEFAULT'}, select: {
      companyName: true, legalName: true, tagline: true, email: true, phone: true, website: true,
      address: true, cityStateCountry: true, isGstRegistered: true, gstin: true,
      defaultInvoiceTerms: true, bankName: true, bankAccountName: true, bankAccountNumber: true, bankIfsc: true, upiId: true,
    }});
    const seller = settings ? {name: settings.companyName, legalName: settings.legalName, tagline: settings.tagline, email: settings.email, phone: settings.phone, website: settings.website, address: settings.address, location: settings.cityStateCountry, gstin: settings.isGstRegistered ? settings.gstin : null} : null;
    const warnings: string[] = [];
    if (!seller?.legalName || !seller.email) warnings.push('Complete the saved seller identity and contact settings before issuing a document.');
    if (kind === 'quotation') {
      const quote = await tx.quotation.findFirst({where: {id, isArchived: false, isReversed: false}, include: {items: {orderBy: {order: 'asc'}}, scopeSnapshot: true}});
      if (!quote) throw AppError.notFound('Quotation unavailable.');
      if (quote.scopeSnapshot && !quotationSnapshotMatches(quote,quote.scopeSnapshot))
        warnings.push('Saved quotation differs from its published scope. Reconcile the exact revision before printing.');
      const taxAmount = quote.totalAmount.sub(quote.subtotal.sub(quote.discountAmount));
      if (taxAmount.lt(0)) warnings.push('Saved quotation totals require reconciliation.');
      return {
        kind, testOnly:process.env.APP_ENV==='staging'||process.env.NODE_ENV!=='production', id, number: quote.quotationNumber, status: quote.status, draft: quote.status === 'DRAFT', revision: quote.revisionNumber,
        quoteReference: null, title: quote.companyName || quote.contactName,
        datedAt: (quote.scopeSnapshot?.createdAt || quote.createdAt).toISOString(), validUntil: quote.validUntil?.toISOString() || null,
        dueDate: null, acceptedAt: quote.scopeSnapshot?.acceptedAt?.toISOString() || null, currency: quote.currency, seller,
        recipient: {name: quote.contactName, companyName: quote.companyName, email: quote.email, phone: quote.phone},
        items: quote.items.map(item => ({description: item.description, quantity: item.quantity, unitRate: amount(item.unitRate), amount: amount(item.amount)})),
        subtotal: amount(quote.subtotal), discount: amount(quote.discountAmount), taxAmount: amount(taxAmount), taxRate: amount(quote.taxRate), total: amount(quote.totalAmount),
        received: '0.00', balance: '0.00', receipts: [], terms: quote.terms, sections: metadataSections(quote.notes), paymentInstructions: null, warnings,
      };
    }
    const invoice = await tx.invoice.findFirst({where: {id, isArchived: false, isReversed: false}, include: {
      client: {select: {name: true, companyName: true, email: true, phone: true}},
      project: {select: {name: true, onboardingWorkflow: {select: {quotation: {select: {id: true, quotationNumber: true, revisionNumber: true, clientId: true}}}}}},
      items: {orderBy: {order: 'asc'}},
      payments: {where: {isArchived: false, isReversed: false, status: {in: ['PAID', 'PARTIAL']}}, select: {id: true, reference: true, amount: true, paymentDate: true, clientId: true, projectId: true}},
    }});
    if (!invoice) throw AppError.notFound('Invoice unavailable.');
    const receipts = invoice.payments.filter(payment => payment.clientId === invoice.clientId && (!payment.projectId || payment.projectId === invoice.projectId));
    if (receipts.length !== invoice.payments.length) warnings.push('A recorded receipt belongs to a different client or project. Reconcile it before printing.');
    const received = receipts.reduce((sum, payment) => sum.add(payment.amount), new Prisma.Decimal(0));
    const expected = received.gt(0) ? received.gte(invoice.totalAmount) ? 'PAID' : 'PARTIALLY_PAID' : null;
    if (received.gt(invoice.totalAmount) || (expected && invoice.status !== expected) || (!expected && ['PAID', 'PARTIALLY_PAID'].includes(invoice.status))) warnings.push('Invoice status and confirmed receipts disagree. Review the receipt ledger.');
    const quote = invoice.project?.onboardingWorkflow?.quotation;
    if (quote && quote.clientId !== invoice.clientId) warnings.push('Project quotation and invoice client do not match.');
    const taxAmount = invoice.totalAmount.sub(invoice.subtotal.sub(invoice.discountAmount));
    if (taxAmount.lt(0)) warnings.push('Saved invoice totals require reconciliation.');
    const paymentInstructions = settings ? [
      settings.bankAccountName && `Account name: ${settings.bankAccountName}`, settings.bankName && `Bank: ${settings.bankName}`,
      settings.bankAccountNumber && `Account: ${settings.bankAccountNumber}`, settings.bankIfsc && `IFSC: ${settings.bankIfsc}`, settings.upiId && `UPI: ${settings.upiId}`,
    ].filter(Boolean).join('\n') || null : null;
    return {
      kind, testOnly:process.env.APP_ENV==='staging'||process.env.NODE_ENV!=='production', id, number: invoice.invoiceNumber, status: invoice.status, draft: invoice.status === 'DRAFT', revision: null,
      quoteReference: quote ? `${quote.quotationNumber} · revision ${quote.revisionNumber}` : null,
      title: invoice.project?.name || invoice.client.companyName || invoice.client.name, datedAt: invoice.issueDate.toISOString(), validUntil: null, dueDate: invoice.dueDate?.toISOString() || null,
      acceptedAt: null, currency: invoice.currency, seller, recipient: invoice.client,
      items: invoice.items.map(item => ({description: item.description, quantity: item.quantity, unitRate: amount(item.unitRate), amount: amount(item.amount)})),
      subtotal: amount(invoice.subtotal), discount: amount(invoice.discountAmount), taxAmount: amount(taxAmount), taxRate: amount(invoice.taxRate), total: amount(invoice.totalAmount),
      received: amount(received), balance: amount(Prisma.Decimal.max(0, invoice.totalAmount.sub(received))),
      receipts: receipts.map(payment => ({id: payment.id, reference: payment.reference, datedAt: payment.paymentDate.toISOString(), amount: amount(payment.amount)})),
      terms: invoice.terms, sections: [], paymentInstructions, warnings,
    };
  }, {isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 20000});
}
