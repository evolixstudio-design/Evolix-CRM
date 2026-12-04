"use client";
import nextDynamic from "next/dynamic";

export const dynamic = "force-dynamic";

import * as React from "react";
import Link from 'next/link';
import {Modal} from '@/components/ui/modal';
import {useRecordLink} from '@/components/ui/use-record-link';
import {formatCurrency,formatDate} from '@/lib/utils';
import { DollarSign, CreditCard, RefreshCw, Layers, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/loading-state";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Toast } from "@/components/ui/toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FinanceStatCards } from "@/components/finance/finance-stat-cards";
import { FinanceChart } from "@/components/finance/finance-chart";
import { PaymentListTable } from "@/components/finance/payment-list-table";
const PaymentFormModal = nextDynamic(() => import("@/components/finance/payment-form-modal").then(module => module.PaymentFormModal), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
import { ExpenseListTable } from "@/components/finance/expense-list-table";
const ExpenseFormModal = nextDynamic(() => import("@/components/finance/expense-form-modal").then(module => module.ExpenseFormModal), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
import {
  FinanceSummary,
  FinanceChartPoint,
  PaymentItem,
  ExpenseItem,
} from "@/types/finance";

export default function FinancePage() {
  const [activeTab, setActiveTab] = React.useState<"overview" | "payments" | "expenses">("overview");

  const [dateFrom,setDateFrom]=React.useState(''),[dateTo,setDateTo]=React.useState('');
  // Financial summary & chart data
  const [summary, setSummary] = React.useState<FinanceSummary | null>(null);
  const [chartData, setChartData] = React.useState<FinanceChartPoint[]>([]);
  const [payments, setPayments] = React.useState<PaymentItem[]>([]);
  const [expenses, setExpenses] = React.useState<ExpenseItem[]>([]);

  // Pagination & Search for Payments
  const [paymentsPage, setPaymentsPage] = React.useState(1);
  const [paymentsLimit, setPaymentsLimit] = React.useState(50);
  const [paymentsTotal, setPaymentsTotal] = React.useState(0);
  const [paymentsTotalPages, setPaymentsTotalPages] = React.useState(1);
  const [paymentsSearch, setPaymentsSearch] = React.useState("");

  // Pagination & Search for Expenses
  const [expensesPage, setExpensesPage] = React.useState(1);
  const [expensesLimit, setExpensesLimit] = React.useState(50);
  const [expensesTotal, setExpensesTotal] = React.useState(0);
  const [expensesTotalPages, setExpensesTotalPages] = React.useState(1);
  const [expensesSearch, setExpensesSearch] = React.useState("");

  // Relation context

  // State
  const expenseLink=useRecordLink('expenseId'),paymentLink=useRecordLink('paymentId');
  const [linkedPayment,setLinkedPayment]=React.useState<PaymentItem|null>(null);
  React.useEffect(()=>{const id=paymentLink.id;if(!id){setLinkedPayment(null);return}const c=new AbortController();fetch('/api/finance/payments/'+encodeURIComponent(id),{signal:c.signal,cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error?.message||'Could not open linked payment.');setLinkedPayment(j.data)}).catch(e=>{if(!c.signal.aborted)setErrorMsg(e.message)});return()=>c.abort()},[paymentLink.id]);
  const [linkedExpense,setLinkedExpense]=React.useState<ExpenseItem|null>(null);
  React.useEffect(()=>{const id=expenseLink.id;if(!id){setLinkedExpense(null);return}const c=new AbortController();fetch('/api/finance/expenses/'+encodeURIComponent(id),{signal:c.signal}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error?.message||'Could not open linked expense.');setLinkedExpense(j.data)}).catch(e=>{if(e.name!=='AbortError')setErrorMsg(e.message)});return()=>c.abort()},[expenseLink.id]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<{ type: "success" | "error"; title: string; message: string } | null>(null);

  // Modals state
  const [isPaymentModalOpen, setIsPaymentModalOpen] = React.useState(false);
  const [editingPayment, setEditingPayment] = React.useState<PaymentItem | null>(null);
  const [deletingPayment, setDeletingPayment] = React.useState<PaymentItem | null>(null);

  const [isExpenseModalOpen, setIsExpenseModalOpen] = React.useState(false);
  const [editingExpense, setEditingExpense] = React.useState<ExpenseItem | null>(null);
  const [deletingExpense, setDeletingExpense] = React.useState<ExpenseItem | null>(null);

  const [isDeleting, setIsDeleting] = React.useState(false);

  const fetchFinanceData = React.useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const payParams = new URLSearchParams({
        page: String(paymentsPage),
        limit: String(paymentsLimit),
      });
      if (paymentsSearch.trim()) payParams.set("search", paymentsSearch.trim());

      const expParams = new URLSearchParams({
        page: String(expensesPage),
        limit: String(expensesLimit),
      });
      if (expensesSearch.trim()) expParams.set('search', expensesSearch.trim());
      for(const parameters of [payParams,expParams]){if(dateFrom)parameters.set('dateFrom',dateFrom);if(dateTo)parameters.set('dateTo',dateTo);parameters.set('currency','INR')}

      const [sumRes, chartRes, payRes, expRes] = await Promise.all([
        fetch("/api/finance/summary"),
        fetch("/api/finance/chart"),
        fetch(`/api/finance/payments?${payParams.toString()}`),
        fetch(`/api/finance/expenses?${expParams.toString()}`),
      ]);

      const [sumJson, chartJson, payJson, expJson] = await Promise.all([
        sumRes.json(),
        chartRes.json(),
        payRes.json(),
        expRes.json(),
      ]);

      if (!sumRes.ok || !sumJson.success) {
        setErrorMsg(sumJson.error?.message || "Restricted access to financial summaries.");
        setIsLoading(false);
        return;
      }

      if(!payRes.ok||!payJson.success||!expRes.ok||!expJson.success)throw new Error(payJson.error?.message||expJson.error?.message||'Could not load the filtered ledger. Retry.');
      setSummary(sumJson.data);
      setChartData(Array.isArray(chartJson.data) ? chartJson.data : []);
      const paymentList = Array.isArray(payJson.data?.payments)
        ? payJson.data.payments
        : Array.isArray(payJson.data)
        ? payJson.data
        : [];
      const expenseList = Array.isArray(expJson.data?.expenses)
        ? expJson.data.expenses
        : Array.isArray(expJson.data)
        ? expJson.data
        : [];
      setPayments(paymentList);
      setPaymentsTotal(payJson.data?.total ?? paymentList.length);
      setPaymentsTotalPages(payJson.data?.totalPages ?? 1);

      setExpenses(expenseList);
      setExpensesTotal(expJson.data?.total ?? expenseList.length);
      setExpensesTotalPages(expJson.data?.totalPages ?? 1);
    } catch(error) {
      setErrorMsg(error instanceof Error?error.message:'Network error loading financial data.');
    } finally {
      setIsLoading(false);
    }
  }, [paymentsPage, paymentsLimit, paymentsSearch, expensesPage, expensesLimit, expensesSearch,dateFrom,dateTo]);

  React.useEffect(() => {
    fetchFinanceData();
  }, [fetchFinanceData]);

  const handlePaymentSubmit = async (formData: Record<string, unknown>) => {
    try {
      const isEditing = Boolean(editingPayment);
      const url = isEditing ? `/api/finance/payments/${editingPayment!.id}` : "/api/finance/payments";
      const method = isEditing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setToast({ type: "error", title: "Save Failed", message: json.error?.message || "Failed to save payment." });
        return;
      }

      setToast({
        type: "success",
        title: isEditing ? "Payment Updated" : "Payment Recorded",
        message: `Successfully saved payment record for ₹${Number(json.data.amount).toLocaleString("en-IN")}.`,
      });
      setIsPaymentModalOpen(false);
      fetchFinanceData();
    } catch {
      setToast({ type: "error", title: "Error", message: "Network error saving payment." });
    }
  };

  const handleExpenseSubmit = async (formData: Record<string, unknown>) => {
    try {
      const isEditing = Boolean(editingExpense);
      const url = isEditing ? `/api/finance/expenses/${editingExpense!.id}` : "/api/finance/expenses";
      const method = isEditing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setToast({ type: "error", title: "Save Failed", message: json.error?.message || "Failed to record expense." });
        return;
      }

      setToast({
        type: "success",
        title: isEditing ? "Expense Updated" : "Expense Recorded",
        message: `Successfully saved expense record for '${json.data.description}'.`,
      });
      setIsExpenseModalOpen(false);
      fetchFinanceData();
    } catch {
      setToast({ type: "error", title: "Error", message: "Network error saving expense." });
    }
  };

  const handleDeleteExpenseConfirm = async () => {
    if (!deletingExpense) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/finance/expenses/${deletingExpense.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setToast({ type: "error", title: "Reversal Failed", message: json.error?.message || "Failed to reverse expense record." });
        return;
      }
      setToast({ type: "success", title: "Expense Reversed & Archived", message: "Expense reversed and archived in Archive Vault." });
      setDeletingExpense(null);
      fetchFinanceData();
    } catch {
      setToast({ type: "error", title: "Error", message: "Network error deleting expense." });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDeletePaymentConfirm = async () => {
    if (!deletingPayment) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/finance/payments/${deletingPayment.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setToast({ type: "error", title: "Reversal Failed", message: json.error?.message || "Failed to reverse payment record." });
        return;
      }
      setToast({ type: "success", title: "Payment Reversed & Archived", message: "Payment reversed cleanly and archived in Archive Vault." });
      setDeletingPayment(null);
      fetchFinanceData();
    } catch {
      setToast({ type: "error", title: "Error", message: "Network error deleting payment." });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {linkedExpense&&<section className="space-y-2 rounded border p-3"><h2 className="font-semibold">Linked finance expense</h2><ExpenseListTable expenses={[linkedExpense]} onEditExpense={expense=>{setEditingExpense(expense);setIsExpenseModalOpen(true)}}/></section>}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50">
          <Toast
            type={toast.type}
            title={toast.title}
            message={toast.message}
            onClose={() => setToast(null)}
          />
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl font-bold tracking-tight text-stone-900">Financial Ledger</h1>
            <Badge variant="peach">Co-Founder Access Only</Badge>
          </div>
          <p className="text-xs text-stone-500 mt-1">
            Recorded revenue, expenses and cash flow.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <Button variant="outline" size="sm" onClick={fetchFinanceData} title="Refresh" className="rounded-xl border-[#ede8df] hover:bg-[#faf8f5]">
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setEditingExpense(null);
              setIsExpenseModalOpen(true);
            }}
            className="rounded-xl border-[#ede8df] text-stone-700 hover:bg-[#faf8f5]"
          >
            <CreditCard className="h-4 w-4 mr-1.5" />
            Add Expense
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setEditingPayment(null);
              setIsPaymentModalOpen(true);
            }}
            className="rounded-xl"
          >
            <DollarSign className="h-4 w-4 mr-1.5" />
            Add Payment
          </Button>
        </div>
      </div>

      {!errorMsg && summary && <FinanceStatCards summary={summary} />}
      {!errorMsg && isLoading && summary && <p role="status" className="text-xs text-stone-500">Refreshing financial totals… Displayed values may be older.</p>}
      {errorMsg ? (
        <ErrorState title="Access Restricted" message={errorMsg} onRetry={fetchFinanceData} />
      ) : isLoading ? (
        <LoadingState label="Loading financial ledger and chart trends..." />
      ) : (
        <>
          {/* Stat Cards */}


          {/* Navigation Tabs */}
          <div className="inline-flex items-center bg-[#faf8f5] p-1 rounded-2xl border border-[#ede8df] space-x-1">
            <button
              onClick={() => setActiveTab("overview")}
              className={`flex items-center space-x-2 px-4 py-2 text-xs font-semibold rounded-xl transition-all ${
                activeTab === "overview"
                  ? "bg-white text-stone-900 shadow-xs"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              <Layers className="h-4 w-4 text-[#c2410c]" />
              <span>Financial Overview & Trends</span>
            </button>

            <button
              onClick={() => setActiveTab("payments")}
              className={`flex items-center space-x-2 px-4 py-2 text-xs font-semibold rounded-xl transition-all ${
                activeTab === "payments"
                  ? "bg-white text-stone-900 shadow-xs"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              <DollarSign className="h-4 w-4 text-emerald-600" />
              <span>Payments Ledger ({paymentsTotal || (Array.isArray(payments) ? payments.length : 0)})</span>
            </button>

            <button
              onClick={() => setActiveTab("expenses")}
              className={`flex items-center space-x-2 px-4 py-2 text-xs font-semibold rounded-xl transition-all ${
                activeTab === "expenses"
                  ? "bg-white text-stone-900 shadow-xs"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              <CreditCard className="h-4 w-4 text-rose-600" />
              <span>Expenses Ledger ({expensesTotal || (Array.isArray(expenses) ? expenses.length : 0)})</span>
            </button>
          </div>

          {/* Tab 1: Financial Overview & Trends */}
          <section className="flex flex-wrap items-end gap-3 rounded-xl border p-3 text-sm"><label>Ledger from (IST)<input aria-label="Ledger from" type="date" className="block rounded border p-2" value={dateFrom} onChange={event=>{setDateFrom(event.target.value);setPaymentsPage(1);setExpensesPage(1)}}/></label><label>Ledger through (IST)<input aria-label="Ledger through" type="date" className="block rounded border p-2" value={dateTo} onChange={event=>{setDateTo(event.target.value);setPaymentsPage(1);setExpensesPage(1)}}/></label><p>Payments/expenses: INR ledger. Date filters apply to these rows; overview totals retain their labelled all-time/current-period scope.</p></section>
      {activeTab === "overview" && (
            <div className="space-y-6">
              <FinanceChart chartData={chartData} />

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Recent Payments */}
                <div className="rounded-3xl border border-[#ede8df] bg-white p-5 shadow-xs">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-bold text-stone-900">Recent Payments</h3>
                    <Button variant="ghost" size="sm" onClick={() => setActiveTab("payments")} className="text-xs text-[#c2410c] hover:bg-[#fff7ed] rounded-xl">
                      View All ({paymentsTotal})
                    </Button>
                  </div>
                  <PaymentListTable
                    payments={(Array.isArray(payments) ? payments : []).slice(0, 5)}
                    onEditPayment={(p) => {
                      setEditingPayment(p);
                      setIsPaymentModalOpen(true);
                    }}
                    onDeletePayment={setDeletingPayment}
                  />
                </div>

                {/* Recent Expenses */}
                <div className="rounded-3xl border border-[#ede8df] bg-white p-5 shadow-xs">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-bold text-stone-900">Recent Expenses</h3>
                    <Button variant="ghost" size="sm" onClick={() => setActiveTab("expenses")} className="text-xs text-rose-600 hover:bg-rose-50 rounded-xl">
                      View All ({expensesTotal})
                    </Button>
                  </div>
                  <ExpenseListTable
                    expenses={(Array.isArray(expenses) ? expenses : []).slice(0, 5)}
                    onEditExpense={(e) => {
                      setEditingExpense(e);
                      setIsExpenseModalOpen(true);
                    }}
                    onDeleteExpense={setDeletingExpense}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Payments Ledger */}
          {activeTab === "payments" && (
            <div className="rounded-3xl border border-[#ede8df] bg-white shadow-xs overflow-hidden">
              {/* Filter and Limit Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border-b border-[#ede8df] bg-[#faf8f5]/60">
                <div className="relative flex-1 max-w-sm">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
                  <input
                    type="text"
                    placeholder="Search payments by client, reference..."
                    value={paymentsSearch}
                    onChange={(e) => {
                      setPaymentsSearch(e.target.value);
                      setPaymentsPage(1);
                    }}
                    className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-[#ede8df] bg-white text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#c2410c]/20"
                  />
                </div>
                <div className="flex items-center space-x-2 text-xs text-stone-500 font-medium">
                  <span>Show per page:</span>
                  <select
                    value={paymentsLimit}
                    onChange={(e) => {
                      setPaymentsLimit(Number(e.target.value));
                      setPaymentsPage(1);
                    }}
                    className="rounded-xl border border-[#ede8df] bg-white px-2.5 py-1 text-xs text-stone-900 font-semibold focus:outline-none"
                  >
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value={200}>200</option>
                  </select>
                </div>
              </div>

              {!Array.isArray(payments) || payments.length === 0 ? (
                <EmptyState
                  title="No Payments Recorded"
                  description={
                    paymentsSearch
                      ? "No payment records match your active search term."
                      : "No client payments have been logged into the revenue ledger yet."
                  }
                  actionLabel={paymentsSearch ? "Clear Search" : "Record Payment"}
                  onAction={() => {
                    if (paymentsSearch) {
                      setPaymentsSearch("");
                      setPaymentsPage(1);
                    } else {
                      setEditingPayment(null);
                      setIsPaymentModalOpen(true);
                    }
                  }}
                  icon={<DollarSign className="h-6 w-6" />}
                />
              ) : (
                <>
                  <PaymentListTable
                    payments={payments}
                    onEditPayment={(p) => {
                      setEditingPayment(p);
                      setIsPaymentModalOpen(true);
                    }}
                    onDeletePayment={setDeletingPayment}
                  />

                  {/* Pagination Controls */}
                  <div className="flex items-center justify-between border-t border-[#ede8df] p-4 bg-[#faf8f5] text-xs">
                    <span className="text-stone-500 font-medium">
                      Showing Page {paymentsPage} of {paymentsTotalPages} ({paymentsTotal} total payments)
                    </span>
                    <div className="flex items-center space-x-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={paymentsPage <= 1}
                        onClick={() => setPaymentsPage((p) => Math.max(1, p - 1))}
                        className="rounded-xl border-[#ede8df]"
                      >
                        Previous
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={paymentsPage >= paymentsTotalPages}
                        onClick={() => setPaymentsPage((p) => p + 1)}
                        className="rounded-xl border-[#ede8df]"
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Tab 3: Expenses Ledger */}
          {activeTab === "expenses" && (
            <div className="rounded-3xl border border-[#ede8df] bg-white shadow-xs overflow-hidden">
              {/* Filter and Limit Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border-b border-[#ede8df] bg-[#faf8f5]/60">
                <div className="relative flex-1 max-w-sm">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
                  <input
                    type="text"
                    placeholder="Search expenses by description, vendor, category..."
                    value={expensesSearch}
                    onChange={(e) => {
                      setExpensesSearch(e.target.value);
                      setExpensesPage(1);
                    }}
                    className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-[#ede8df] bg-white text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#c2410c]/20"
                  />
                </div>
                <div className="flex items-center space-x-2 text-xs text-stone-500 font-medium">
                  <span>Show per page:</span>
                  <select
                    value={expensesLimit}
                    onChange={(e) => {
                      setExpensesLimit(Number(e.target.value));
                      setExpensesPage(1);
                    }}
                    className="rounded-xl border border-[#ede8df] bg-white px-2.5 py-1 text-xs text-stone-900 font-semibold focus:outline-none"
                  >
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value={200}>200</option>
                  </select>
                </div>
              </div>

              {!Array.isArray(expenses) || expenses.length === 0 ? (
                <EmptyState
                  title="No Expenses Recorded"
                  description={
                    expensesSearch
                      ? "No expense records match your active search term."
                      : "No operational or project expenses have been logged yet."
                  }
                  actionLabel={expensesSearch ? "Clear Search" : "Record Expense"}
                  onAction={() => {
                    if (expensesSearch) {
                      setExpensesSearch("");
                      setExpensesPage(1);
                    } else {
                      setEditingExpense(null);
                      setIsExpenseModalOpen(true);
                    }
                  }}
                  icon={<CreditCard className="h-6 w-6" />}
                />
              ) : (
                <>
                  <ExpenseListTable
                    expenses={expenses}
                    onEditExpense={(e) => {
                      setEditingExpense(e);
                      setIsExpenseModalOpen(true);
                    }}
                    onDeleteExpense={setDeletingExpense}
                  />

                  {/* Pagination Controls */}
                  <div className="flex items-center justify-between border-t border-[#ede8df] p-4 bg-[#faf8f5] text-xs">
                    <span className="text-stone-500 font-medium">
                      Showing Page {expensesPage} of {expensesTotalPages} ({expensesTotal} total expenses)
                    </span>
                    <div className="flex items-center space-x-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={expensesPage <= 1}
                        onClick={() => setExpensesPage((p) => Math.max(1, p - 1))}
                        className="rounded-xl border-[#ede8df]"
                      >
                        Previous
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={expensesPage >= expensesTotalPages}
                        onClick={() => setExpensesPage((p) => p + 1)}
                        className="rounded-xl border-[#ede8df]"
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}

      <Modal isOpen={Boolean(linkedPayment)} onClose={()=>{setLinkedPayment(null);paymentLink.clear()}} title="Recorded payment">
       {linkedPayment&&<div className="space-y-3 text-sm"><p>{linkedPayment.client.name} · {formatCurrency(linkedPayment.amount)}</p><p>{linkedPayment.status} · {formatDate(linkedPayment.paymentDate)} · {linkedPayment.method}</p>{linkedPayment.reference&&<p>Reference: {linkedPayment.reference}</p>}{linkedPayment.projectId&&<Link className="block underline" href={'/projects?projectId='+linkedPayment.projectId}>Open linked project</Link>}{linkedPayment.invoiceId&&<Link className="block underline" href={'/invoices?invoiceId='+linkedPayment.invoiceId}>Open linked invoice</Link>}</div>}
      </Modal>
      {/* Payment Drawer */}
      {(isPaymentModalOpen) && <PaymentFormModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        onSubmit={handlePaymentSubmit}
        payment={editingPayment}
      />}

      {/* Expense Drawer */}
      {(isExpenseModalOpen) && <ExpenseFormModal
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
        onSubmit={handleExpenseSubmit}
        expense={editingExpense}
      />}

      {/* Confirm Expense Delete Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deletingExpense)}
        onClose={() => setDeletingExpense(null)}
        onConfirm={handleDeleteExpenseConfirm}
        title="Delete Expense Record"
        description={`Archive expense record '${deletingExpense?.description}'? It will remain in the audit history.`}
        confirmLabel={isDeleting ? "Deleting..." : "Delete Expense"}
        variant="destructive"
        isLoading={isDeleting}
      />

      {/* Confirm Payment Delete Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deletingPayment)}
        onClose={() => setDeletingPayment(null)}
        onConfirm={handleDeletePaymentConfirm}
        title="Delete Payment Record"
        description={`Are you sure you want to permanently delete this payment record for '${deletingPayment?.client.name}'? It will remain in the audit history.`}
        confirmLabel={isDeleting ? "Deleting..." : "Delete Payment"}
        variant="destructive"
        isLoading={isDeleting}
      />
    </div>
  );
}
