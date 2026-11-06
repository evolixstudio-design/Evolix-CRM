"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import { DollarSign, CreditCard, RefreshCw, Layers } from "lucide-react";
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
import { PaymentFormModal } from "@/components/finance/payment-form-modal";
import { ExpenseListTable } from "@/components/finance/expense-list-table";
import { ExpenseFormModal } from "@/components/finance/expense-form-modal";
import {
  FinanceSummary,
  FinanceChartPoint,
  PaymentItem,
  ExpenseItem,
} from "@/types/finance";

export default function FinancePage() {
  const [activeTab, setActiveTab] = React.useState<"overview" | "payments" | "expenses">("overview");

  // Financial summary & chart data
  const [summary, setSummary] = React.useState<FinanceSummary | null>(null);
  const [chartData, setChartData] = React.useState<FinanceChartPoint[]>([]);
  const [payments, setPayments] = React.useState<PaymentItem[]>([]);
  const [expenses, setExpenses] = React.useState<ExpenseItem[]>([]);

  // Relation context
  const [clients, setClients] = React.useState<{ id: string; name: string }[]>([]);
  const [projects, setProjects] = React.useState<{ id: string; name: string }[]>([]);

  // State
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

  const fetchContext = React.useCallback(async () => {
    try {
      const clientsRes = await fetch("/api/clients?limit=100");
      const clientsJson = await clientsRes.json();
      if (clientsJson.success && clientsJson.data?.clients) {
        setClients(clientsJson.data.clients.map((c: { id: string; name: string }) => ({ id: c.id, name: c.name })));
      }

      const projectsRes = await fetch("/api/projects?limit=100");
      const projectsJson = await projectsRes.json();
      if (projectsJson.success && projectsJson.data?.projects) {
        setProjects(projectsJson.data.projects.map((p: { id: string; name: string }) => ({ id: p.id, name: p.name })));
      }
    } catch {
      console.error("Failed loading relation context");
    }
  }, []);

  const fetchFinanceData = React.useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [sumRes, chartRes, payRes, expRes] = await Promise.all([
        fetch("/api/finance/summary"),
        fetch("/api/finance/chart"),
        fetch("/api/finance/payments"),
        fetch("/api/finance/expenses"),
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
      setExpenses(expenseList);
    } catch {
      setErrorMsg("Network error loading financial data.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    fetchContext();
    fetchFinanceData();
  }, [fetchContext, fetchFinanceData]);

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
        setToast({ type: "error", title: "Delete Failed", message: json.error?.message || "Failed to delete expense record." });
        return;
      }
      setToast({ type: "success", title: "Expense Deleted", message: "Successfully deleted expense record." });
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
        setToast({ type: "error", title: "Delete Failed", message: json.error?.message || "Failed to delete payment record." });
        return;
      }
      setToast({ type: "success", title: "Payment Deleted", message: "Successfully deleted payment record." });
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
            Real-time revenue, expense logs, profit balances, and cash flow trends.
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

      {errorMsg ? (
        <ErrorState title="Access Restricted" message={errorMsg} onRetry={fetchFinanceData} />
      ) : isLoading ? (
        <LoadingState label="Loading financial ledger and chart trends..." />
      ) : (
        <>
          {/* Stat Cards */}
          {summary && <FinanceStatCards summary={summary} />}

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
              <span>Payments Ledger ({Array.isArray(payments) ? payments.length : 0})</span>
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
              <span>Expenses Ledger ({Array.isArray(expenses) ? expenses.length : 0})</span>
            </button>
          </div>

          {/* Tab 1: Financial Overview & Trends */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              <FinanceChart chartData={chartData} />

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Recent Payments */}
                <div className="rounded-3xl border border-[#ede8df] bg-white p-5 shadow-xs">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-bold text-stone-900">Recent Payments</h3>
                    <Button variant="ghost" size="sm" onClick={() => setActiveTab("payments")} className="text-xs text-[#c2410c] hover:bg-[#fff7ed] rounded-xl">
                      View All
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
                      View All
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
              {!Array.isArray(payments) || payments.length === 0 ? (
                <EmptyState
                  title="No Payments Recorded"
                  description="No client payments have been logged into the revenue ledger yet."
                  actionLabel="Record Payment"
                  onAction={() => {
                    setEditingPayment(null);
                    setIsPaymentModalOpen(true);
                  }}
                  icon={<DollarSign className="h-6 w-6" />}
                />
              ) : (
                <PaymentListTable
                  payments={payments}
                  onEditPayment={(p) => {
                    setEditingPayment(p);
                    setIsPaymentModalOpen(true);
                  }}
                  onDeletePayment={setDeletingPayment}
                />
              )}
            </div>
          )}

          {/* Tab 3: Expenses Ledger */}
          {activeTab === "expenses" && (
            <div className="rounded-3xl border border-[#ede8df] bg-white shadow-xs overflow-hidden">
              {!Array.isArray(expenses) || expenses.length === 0 ? (
                <EmptyState
                  title="No Expenses Recorded"
                  description="No operational or project expenses have been logged yet."
                  actionLabel="Record Expense"
                  onAction={() => {
                    setEditingExpense(null);
                    setIsExpenseModalOpen(true);
                  }}
                  icon={<CreditCard className="h-6 w-6" />}
                />
              ) : (
                <ExpenseListTable
                  expenses={expenses}
                  onEditExpense={(e) => {
                    setEditingExpense(e);
                    setIsExpenseModalOpen(true);
                  }}
                  onDeleteExpense={setDeletingExpense}
                />
              )}
            </div>
          )}
        </>
      )}

      {/* Payment Drawer */}
      <PaymentFormModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        onSubmit={handlePaymentSubmit}
        payment={editingPayment}
        clients={clients}
        projects={projects}
      />

      {/* Expense Drawer */}
      <ExpenseFormModal
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
        onSubmit={handleExpenseSubmit}
        expense={editingExpense}
        clients={clients}
        projects={projects}
      />

      {/* Confirm Expense Delete Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deletingExpense)}
        onClose={() => setDeletingExpense(null)}
        onConfirm={handleDeleteExpenseConfirm}
        title="Delete Expense Record"
        description={`Are you sure you want to permanently delete expense record '${deletingExpense?.description}'? This action cannot be undone.`}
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
        description={`Are you sure you want to permanently delete this payment record for '${deletingPayment?.client.name}'? This action cannot be undone.`}
        confirmLabel={isDeleting ? "Deleting..." : "Delete Payment"}
        variant="destructive"
        isLoading={isDeleting}
      />
    </div>
  );
}
