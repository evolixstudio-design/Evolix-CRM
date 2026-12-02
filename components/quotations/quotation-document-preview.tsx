'use client';
import {AgencyDocument} from '@/components/documents/agency-document';
import type {QuotationItem} from '@/types/quotation';
export interface QuotationDocumentPreviewProps {quotation:QuotationItem;onClose:()=>void}
export function QuotationDocumentPreview({quotation,onClose}:QuotationDocumentPreviewProps){return <AgencyDocument document={quotation} kind="quotation" onClose={onClose}/>}