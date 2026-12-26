"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Plus,
  Search,
  Truck,
  Phone,
  Mail,
  MapPin,
  Wallet,
  CreditCard,
  History,
  ShoppingBag,
  Edit2,
  Trash2,
  AlertCircle,
  CheckCircle2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import axios from "axios";
import { toast } from "sonner";

const PAYMENT_METHODS = [
  { value: "CASH", label: "Cash" },
  { value: "BANK_TRANSFER", label: "Bank Transfer" },
  { value: "EASYPAISA", label: "EasyPaisa" },
  { value: "JAZZCASH", label: "JazzCash" },
  { value: "RAAST", label: "Raast" },
  { value: "CHEQUE", label: "Cheque" },
  { value: "OTHER", label: "Other" },
];

const emptySupplierForm = {
  name: "",
  contact: "",
  email: "",
  address: "",
  invoiceNo: "",
  initialDescription: "",
  initialAmount: "",
  initialPaid: "",
  paymentMethod: "CASH",
};

const emptyItemRow = () => ({ productName: "", quantity: "1", costPrice: "" });

const fmt = (n: number) => `PKR ${Math.abs(Number(n) || 0).toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function SuppliersPage() {
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Add / Edit Supplier modal
  const [isSupplierOpen, setIsSupplierOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<any>(null);
  const [supplierForm, setSupplierForm] = useState(emptySupplierForm);

  // Record Purchase modal
  const [isPurchaseOpen, setIsPurchaseOpen] = useState(false);
  const [purchaseSupplier, setPurchaseSupplier] = useState<any>(null);
  const [purchaseInvoice, setPurchaseInvoice] = useState("");
  const [purchaseDesc, setPurchaseDesc] = useState("");
  const [purchasePaid, setPurchasePaid] = useState("");
  const [purchaseMethod, setPurchaseMethod] = useState("CASH");
  const [purchaseItems, setPurchaseItems] = useState([emptyItemRow()]);

  // Record Payment modal
  const [isPayOpen, setIsPayOpen] = useState(false);
  const [paySupplier, setPaySupplier] = useState<any>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("CASH");
  const [payDesc, setPayDesc] = useState("");

  // Ledger & History modal
  const [isLedgerOpen, setIsLedgerOpen] = useState(false);
  const [ledgerDetail, setLedgerDetail] = useState<any>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);

  const fetchSuppliers = useCallback(async () => {
    try {
      const res = await axios.get("/api/suppliers");
      setSuppliers(Array.isArray(res.data) ? res.data : []);
    } catch {
      toast.error("Failed to load suppliers");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchProducts = useCallback(async () => {
    try {
      const res = await axios.get("/api/products?lite=1");
      setProducts(Array.isArray(res.data) ? res.data : []);
    } catch {
      // Non-blocking: typing new product names works without suggestions
    }
  }, []);

  useEffect(() => {
    fetchSuppliers();
    fetchProducts();
  }, [fetchSuppliers, fetchProducts]);

  const totals = useMemo(() => {
    return suppliers.reduce(
      (acc, s) => ({
        bought: acc.bought + (Number(s.totalBought) || 0),
        paid: acc.paid + (Number(s.totalPaid) || 0),
        remaining: acc.remaining + (Number(s.remaining) || 0),
      }),
      { bought: 0, paid: 0, remaining: 0 }
    );
  }, [suppliers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.name?.toLowerCase().includes(q) ||
        s.contact?.toLowerCase().includes(q) ||
        s.email?.toLowerCase().includes(q) ||
        s.address?.toLowerCase().includes(q)
    );
  }, [suppliers, search]);

  const inventoryItemsTotal = useMemo(() => {
    return purchaseItems.reduce(
      (sum, row) => sum + (Number(row.quantity) || 0) * (Number(row.costPrice) || 0),
      0
    );
  }, [purchaseItems]);

  const activePurchaseTotal = inventoryItemsTotal;
  const activePurchaseRemaining = activePurchaseTotal - (Number(purchasePaid) || 0);

  const openAddSupplier = () => {
    setEditingSupplier(null);
    setSupplierForm(emptySupplierForm);
    setIsSupplierOpen(true);
  };

  const openEditSupplier = (s: any) => {
    setEditingSupplier(s);
    setSupplierForm({
      ...emptySupplierForm,
      name: s.name || "",
      contact: s.contact || "",
      email: s.email || "",
      address: s.address || "",
    });
    setIsSupplierOpen(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierForm.name.trim()) return toast.error("Supplier name is required");
    setSubmitting(true);
    try {
      if (editingSupplier) {
        await axios.patch(`/api/suppliers/${editingSupplier.id}`, {
          name: supplierForm.name,
          contact: supplierForm.contact,
          email: supplierForm.email,
          address: supplierForm.address,
        });
        toast.success("Supplier updated");
      } else {
        await axios.post("/api/suppliers", supplierForm);
        toast.success("Supplier added");
      }
      setIsSupplierOpen(false);
      fetchSuppliers();
    } catch (err: any) {
      toast.error(err.response?.data?.error || "Failed to save supplier");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSupplier = async (s: any) => {
    if (!confirm(`Delete supplier "${s.name}" and all its ledger/purchase records?`)) return;
    try {
      await axios.delete(`/api/suppliers/${s.id}`);
      toast.success("Supplier deleted");
      fetchSuppliers();
    } catch (err: any) {
      toast.error(err.response?.data?.error || "Failed to delete supplier");
    }
  };

  const openPurchaseModal = (s: any) => {
    setPurchaseSupplier(s);
    setPurchaseInvoice("");
    setPurchaseDesc("");
    setPurchasePaid("");
    setPurchaseMethod("CASH");
    setPurchaseItems([emptyItemRow()]);
    setIsPurchaseOpen(true);
  };

  const handleProductNameChange = (index: number, value: string) => {
    const match = products.find((p) => p.name?.toLowerCase() === value.trim().toLowerCase());
    setPurchaseItems((prev) =>
      prev.map((row, i) =>
        i === index
          ? {
              ...row,
              productName: value,
              costPrice: row.costPrice || (match?.costPrice ? String(match.costPrice) : ""),
            }
          : row
      )
    );
  };

  const handleRecordPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purchaseSupplier) return;

    const paid = Number(purchasePaid) || 0;
    if (paid < 0) return toast.error("Paid amount cannot be negative");

    setSubmitting(true);
    try {
      const validItems = purchaseItems.filter(
        (row) =>
          row.productName.trim().length > 0 &&
          Number(row.quantity) > 0 &&
          Number(row.costPrice) >= 0 &&
          row.costPrice !== ""
      );
      if (validItems.length === 0) {
        setSubmitting(false);
        return toast.error("Enter at least one product name with valid quantity and cost");
      }
      await axios.post("/api/purchases", {
        supplierId: purchaseSupplier.id,
        invoiceNo: purchaseInvoice,
        description: purchaseDesc,
        paidAmount: paid,
        paymentMethod: purchaseMethod,
        items: validItems.map((row) => ({
          productName: row.productName.trim(),
          quantity: Number(row.quantity),
          costPrice: Number(row.costPrice),
        })),
      });
      fetchProducts();

      toast.success("Purchase recorded");
      setIsPurchaseOpen(false);
      fetchSuppliers();
    } catch (err: any) {
      toast.error(err.response?.data?.error || "Failed to record purchase");
    } finally {
      setSubmitting(false);
    }
  };

  const openPayModal = (s: any) => {
    setPaySupplier(s);
    setPayAmount(s.remaining > 0 ? String(s.remaining) : "");
    setPayMethod("CASH");
    setPayDesc("");
    setIsPayOpen(true);
  };

  const handlePaySupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySupplier) return;
    const amt = Number(payAmount);
    if (!amt || amt <= 0) return toast.error("Enter a valid payment amount");

    setSubmitting(true);
    try {
      await axios.post(`/api/suppliers/${paySupplier.id}/ledger`, {
        type: "PAYMENT",
        amount: amt,
        paymentMethod: payMethod,
        description: payDesc || "Payment made to supplier",
      });
      toast.success("Payment recorded");
      setIsPayOpen(false);
      fetchSuppliers();
    } catch (err: any) {
      toast.error(err.response?.data?.error || "Failed to record payment");
    } finally {
      setSubmitting(false);
    }
  };

  const openLedgerModal = async (s: any) => {
    setIsLedgerOpen(true);
    setLedgerLoading(true);
    setLedgerDetail(null);
    try {
      const res = await axios.get(`/api/suppliers/${s.id}`);
      setLedgerDetail(res.data);
    } catch {
      toast.error("Failed to load supplier ledger");
      setIsLedgerOpen(false);
    } finally {
      setLedgerLoading(false);
    }
  };

  // Compute running balance oldest-to-newest, then reverse to show newest first
  const ledgerWithBalance = useMemo(() => {
    const entries: any[] = ledgerDetail?.ledger || [];
    const chronological = [...entries].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    let running = 0;
    return chronological
      .map((entry) => {
        running = Math.round((running + (Number(entry.amount) || 0)) * 100) / 100;
        return { ...entry, balanceAfter: running };
      })
      .reverse();
  }, [ledgerDetail]);

  const initialBought = Number(supplierForm.initialAmount) || 0;
  const initialPaid = Number(supplierForm.initialPaid) || 0;
  const initialRemaining = initialBought - initialPaid;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Suppliers</h1>
          <p className="text-slate-500 mt-1 text-sm sm:text-base font-medium">
            Track suppliers, purchases, payments made, and remaining balances.
          </p>
        </div>
        <Button
          onClick={openAddSupplier}
          className="bg-blue-600 hover:bg-blue-700 rounded-2xl h-12 px-6 font-bold shadow-lg shadow-blue-100"
        >
          <Plus className="mr-2 w-5 h-5" /> Add Supplier
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
        <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
            <ShoppingBag className="w-6 h-6" />
          </div>
          <div>
            <p className="text-slate-500 font-bold text-xs uppercase tracking-wider">Total Bought</p>
            <p className="text-xl sm:text-2xl font-black text-slate-900">
              {loading ? "..." : fmt(totals.bought)}
            </p>
          </div>
        </div>
        <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
            <CreditCard className="w-6 h-6" />
          </div>
          <div>
            <p className="text-slate-500 font-bold text-xs uppercase tracking-wider">Total Paid</p>
            <p className="text-xl sm:text-2xl font-black text-emerald-700">
              {loading ? "..." : fmt(totals.paid)}
            </p>
          </div>
        </div>
        <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm flex items-center gap-4">
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
              totals.remaining > 0 ? "bg-rose-100 text-rose-600" : "bg-emerald-100 text-emerald-600"
            }`}
          >
            {totals.remaining > 0 ? <AlertCircle className="w-6 h-6" /> : <CheckCircle2 className="w-6 h-6" />}
          </div>
          <div>
            <p className="text-slate-500 font-bold text-xs uppercase tracking-wider">
              {totals.remaining < 0 ? "Advance Credit" : "Remaining Due"}
            </p>
            <p
              className={`text-xl sm:text-2xl font-black ${
                totals.remaining > 0 ? "text-rose-600" : totals.remaining < 0 ? "text-blue-600" : "text-emerald-700"
              }`}
            >
              {loading ? "..." : fmt(totals.remaining)}
            </p>
          </div>
        </div>
      </div>

      {/* Search + Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Search by name, phone, email or address..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 rounded-xl"
            />
          </div>
          <span className="text-xs font-bold text-slate-500">
            {filtered.length} supplier{filtered.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50/70">
                <TableHead className="font-bold">Supplier</TableHead>
                <TableHead className="font-bold">Contact</TableHead>
                <TableHead className="font-bold text-right">Bought</TableHead>
                <TableHead className="font-bold text-right">Paid</TableHead>
                <TableHead className="font-bold text-right">Remaining</TableHead>
                <TableHead className="font-bold text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-10 text-slate-400">
                    Loading suppliers...
                  </TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12">
                    <Truck className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="font-semibold text-slate-600">No suppliers found</p>
                    <p className="text-sm text-slate-400">
                      Add your first supplier to start tracking purchases and balances.
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((s) => {
                  const rem = Number(s.remaining) || 0;
                  return (
                    <TableRow key={s.id} className="hover:bg-slate-50/60">
                      <TableCell>
                        <div className="font-bold text-slate-900">{s.name}</div>
                        {s.address && (
                          <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3 shrink-0" /> {s.address}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="space-y-0.5 text-xs text-slate-600">
                          {s.contact && (
                            <div className="flex items-center gap-1">
                              <Phone className="w-3 h-3 text-slate-400" /> {s.contact}
                            </div>
                          )}
                          {s.email && (
                            <div className="flex items-center gap-1">
                              <Mail className="w-3 h-3 text-slate-400" /> {s.email}
                            </div>
                          )}
                          {!s.contact && !s.email && <span className="text-slate-400">—</span>}
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-semibold text-slate-900">
                        {fmt(s.totalBought)}
                      </TableCell>
                      <TableCell className="text-right font-semibold text-emerald-700">
                        {fmt(s.totalPaid)}
                      </TableCell>
                      <TableCell className="text-right">
                        {rem > 0 ? (
                          <Badge className="bg-rose-50 text-rose-700 border border-rose-200 font-bold">
                            Due {fmt(rem)}
                          </Badge>
                        ) : rem < 0 ? (
                          <Badge className="bg-blue-50 text-blue-700 border border-blue-200 font-bold">
                            Adv {fmt(rem)}
                          </Badge>
                        ) : (
                          <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                            Settled
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openPurchaseModal(s)}
                            className="h-8 rounded-lg text-xs font-bold"
                          >
                            <ShoppingBag className="w-3.5 h-3.5 mr-1" /> Buy
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openPayModal(s)}
                            className="h-8 rounded-lg text-xs font-bold text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                          >
                            <Wallet className="w-3.5 h-3.5 mr-1" /> Pay
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openLedgerModal(s)}
                            className="h-8 w-8 p-0 rounded-lg"
                            title="View Ledger & History"
                          >
                            <History className="w-4 h-4 text-slate-600" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openEditSupplier(s)}
                            className="h-8 w-8 p-0 rounded-lg"
                            title="Edit Supplier"
                          >
                            <Edit2 className="w-4 h-4 text-slate-600" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDeleteSupplier(s)}
                            className="h-8 w-8 p-0 rounded-lg hover:bg-rose-50"
                            title="Delete Supplier"
                          >
                            <Trash2 className="w-4 h-4 text-rose-600" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Add / Edit Supplier Dialog */}
      <Dialog open={isSupplierOpen} onOpenChange={setIsSupplierOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">
              {editingSupplier ? "Edit Supplier" : "Add New Supplier"}
            </DialogTitle>
            <DialogDescription>
              {editingSupplier
                ? "Update this supplier's contact details."
                : "Save supplier details and an optional opening purchase balance."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveSupplier} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="sup-name">Supplier Name *</Label>
                <Input
                  id="sup-name"
                  required
                  value={supplierForm.name}
                  onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })}
                  placeholder="e.g. Al-Rehman Traders"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sup-contact">Phone / Contact</Label>
                <Input
                  id="sup-contact"
                  value={supplierForm.contact}
                  onChange={(e) => setSupplierForm({ ...supplierForm, contact: e.target.value })}
                  placeholder="0300-1234567"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sup-email">Email</Label>
                <Input
                  id="sup-email"
                  type="email"
                  value={supplierForm.email}
                  onChange={(e) => setSupplierForm({ ...supplierForm, email: e.target.value })}
                  placeholder="supplier@example.com"
                />
              </div>
              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="sup-address">Address</Label>
                <Input
                  id="sup-address"
                  value={supplierForm.address}
                  onChange={(e) => setSupplierForm({ ...supplierForm, address: e.target.value })}
                  placeholder="Market / City"
                />
              </div>
            </div>

            {!editingSupplier && (
              <div className="border-t border-slate-100 pt-4 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Initial Purchase Details (Optional)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="init-desc">Product / Description</Label>
                    <Input
                      id="init-desc"
                      value={supplierForm.initialDescription}
                      onChange={(e) =>
                        setSupplierForm({ ...supplierForm, initialDescription: e.target.value })
                      }
                      placeholder="e.g. Cooking Oil 50 cartons"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="init-inv">Invoice #</Label>
                    <Input
                      id="init-inv"
                      value={supplierForm.invoiceNo}
                      onChange={(e) => setSupplierForm({ ...supplierForm, invoiceNo: e.target.value })}
                      placeholder="INV-1001"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="init-bought">Total Bought (PKR)</Label>
                    <Input
                      id="init-bought"
                      type="number"
                      min="0"
                      step="0.01"
                      value={supplierForm.initialAmount}
                      onChange={(e) =>
                        setSupplierForm({ ...supplierForm, initialAmount: e.target.value })
                      }
                      placeholder="0.00"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="init-paid">Paid Now (PKR)</Label>
                    <Input
                      id="init-paid"
                      type="number"
                      min="0"
                      step="0.01"
                      value={supplierForm.initialPaid}
                      onChange={(e) =>
                        setSupplierForm({ ...supplierForm, initialPaid: e.target.value })
                      }
                      placeholder="0.00"
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1.5">
                    <Label>Payment Method</Label>
                    <Select
                      value={supplierForm.paymentMethod}
                      onValueChange={(v) => setSupplierForm({ ...supplierForm, paymentMethod: v })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PAYMENT_METHODS.map((m) => (
                          <SelectItem key={m.value} value={m.value}>
                            {m.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {(initialBought > 0 || initialPaid > 0) && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-sm">
                    <span className="font-semibold text-slate-600">
                      {initialRemaining < 0 ? "Advance Credit" : "Remaining Balance"}
                    </span>
                    <span
                      className={`font-black ${
                        initialRemaining > 0
                          ? "text-rose-600"
                          : initialRemaining < 0
                            ? "text-blue-600"
                            : "text-emerald-700"
                      }`}
                    >
                      {fmt(initialRemaining)}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setIsSupplierOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="bg-blue-600 hover:bg-blue-700">
                {submitting ? "Saving..." : editingSupplier ? "Save Changes" : "Add Supplier"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Record Purchase Dialog */}
      <Dialog open={isPurchaseOpen} onOpenChange={setIsPurchaseOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">
              Record Purchase — {purchaseSupplier?.name}
            </DialogTitle>
            <DialogDescription>
              Enter purchased products, quantities, costs, and any amount paid now.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecordPurchase} className="space-y-4">
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="inv-no">Invoice #</Label>
                  <Input
                    id="inv-no"
                    value={purchaseInvoice}
                    onChange={(e) => setPurchaseInvoice(e.target.value)}
                    placeholder="INV-204"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="inv-desc">Notes</Label>
                  <Input
                    id="inv-desc"
                    value={purchaseDesc}
                    onChange={(e) => setPurchaseDesc(e.target.value)}
                    placeholder="Optional note"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <datalist id="supplier-product-suggestions">
                  {products.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
                {purchaseItems.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-end">
                    <div className="col-span-5 space-y-1">
                      {idx === 0 && <Label className="text-xs">Product</Label>}
                      <Input
                        list="supplier-product-suggestions"
                        value={row.productName}
                        onChange={(e) => handleProductNameChange(idx, e.target.value)}
                        placeholder="Type product name"
                      />
                    </div>
                    <div className="col-span-3 space-y-1">
                      {idx === 0 && <Label className="text-xs">Qty</Label>}
                      <Input
                        type="number"
                        min="0.01"
                        step="any"
                        value={row.quantity}
                        onChange={(e) =>
                          setPurchaseItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r))
                          )
                        }
                      />
                    </div>
                    <div className="col-span-3 space-y-1">
                      {idx === 0 && <Label className="text-xs">Unit Cost</Label>}
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.costPrice}
                        onChange={(e) =>
                          setPurchaseItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, costPrice: e.target.value } : r))
                          )
                        }
                        placeholder="0.00"
                      />
                    </div>
                    <div className="col-span-1">
                      {purchaseItems.length > 1 && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-9 w-9 text-rose-500"
                          onClick={() =>
                            setPurchaseItems((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPurchaseItems((prev) => [...prev, emptyItemRow()])}
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Add Item
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div className="space-y-1.5">
                <Label htmlFor="p-paid">Paid Now (PKR)</Label>
                <Input
                  id="p-paid"
                  type="number"
                  min="0"
                  step="0.01"
                  value={purchasePaid}
                  onChange={(e) => setPurchasePaid(e.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Payment Method</Label>
                <Select value={purchaseMethod} onValueChange={setPurchaseMethod}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHODS.map((m) => (
                      <SelectItem key={m.value} value={m.value}>
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-3 gap-2 text-center text-xs sm:text-sm">
              <div>
                <p className="text-slate-500 font-semibold">Bought</p>
                <p className="font-black text-slate-900">{fmt(activePurchaseTotal)}</p>
              </div>
              <div>
                <p className="text-slate-500 font-semibold">Paid</p>
                <p className="font-black text-emerald-700">{fmt(Number(purchasePaid) || 0)}</p>
              </div>
              <div>
                <p className="text-slate-500 font-semibold">
                  {activePurchaseRemaining < 0 ? "Advance" : "Remaining"}
                </p>
                <p
                  className={`font-black ${
                    activePurchaseRemaining > 0
                      ? "text-rose-600"
                      : activePurchaseRemaining < 0
                        ? "text-blue-600"
                        : "text-emerald-700"
                  }`}
                >
                  {fmt(activePurchaseRemaining)}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setIsPurchaseOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="bg-blue-600 hover:bg-blue-700">
                {submitting ? "Saving..." : "Save Purchase"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Pay Supplier Dialog */}
      <Dialog open={isPayOpen} onOpenChange={setIsPayOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">
              Pay Supplier — {paySupplier?.name}
            </DialogTitle>
            <DialogDescription>
              Record a payment made to reduce this supplier's remaining balance.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handlePaySupplier} className="space-y-4">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-600">Current Remaining</span>
              <span
                className={`font-black ${
                  (paySupplier?.remaining || 0) > 0 ? "text-rose-600" : "text-emerald-700"
                }`}
              >
                {fmt(paySupplier?.remaining || 0)}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="pay-amt">Payment Amount (PKR) *</Label>
                {(paySupplier?.remaining || 0) > 0 && (
                  <button
                    type="button"
                    className="text-xs font-bold text-blue-600 hover:underline"
                    onClick={() => setPayAmount(String(paySupplier.remaining))}
                  >
                    Pay Full
                  </button>
                )}
              </div>
              <Input
                id="pay-amt"
                type="number"
                min="0.01"
                step="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                placeholder="0.00"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Payment Method</Label>
              <Select value={payMethod} onValueChange={setPayMethod}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pay-desc">Notes / Reference</Label>
              <Input
                id="pay-desc"
                value={payDesc}
                onChange={(e) => setPayDesc(e.target.value)}
                placeholder="e.g. Receipt #442 or bank ref"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setIsPayOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="bg-emerald-600 hover:bg-emerald-700">
                {submitting ? "Recording..." : "Record Payment"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Supplier Ledger & History Dialog */}
      <Dialog open={isLedgerOpen} onOpenChange={setIsLedgerOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">
              {ledgerDetail?.name || "Supplier"} — Ledger & History
            </DialogTitle>
            <DialogDescription>
              Complete purchase, payment, and running balance history for this supplier.
            </DialogDescription>
          </DialogHeader>

          {ledgerLoading ? (
            <div className="py-12 text-center text-slate-400">Loading history...</div>
          ) : ledgerDetail ? (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-xs font-bold text-slate-500">Total Bought</p>
                  <p className="text-base sm:text-lg font-black text-slate-900">
                    {fmt(ledgerDetail.totalBought)}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <p className="text-xs font-bold text-emerald-700">Total Paid</p>
                  <p className="text-base sm:text-lg font-black text-emerald-700">
                    {fmt(ledgerDetail.totalPaid)}
                  </p>
                </div>
                <div
                  className={`p-3 rounded-xl border ${
                    ledgerDetail.remaining > 0
                      ? "bg-rose-50 border-rose-200"
                      : "bg-emerald-50 border-emerald-200"
                  }`}
                >
                  <p className="text-xs font-bold text-slate-600">
                    {ledgerDetail.remaining < 0 ? "Advance" : "Remaining"}
                  </p>
                  <p
                    className={`text-base sm:text-lg font-black ${
                      ledgerDetail.remaining > 0
                        ? "text-rose-600"
                        : ledgerDetail.remaining < 0
                          ? "text-blue-600"
                          : "text-emerald-700"
                    }`}
                  >
                    {fmt(ledgerDetail.remaining)}
                  </p>
                </div>
              </div>

              <Tabs defaultValue="ledger">
                <TabsList className="grid grid-cols-2 w-full">
                  <TabsTrigger value="ledger">
                    Ledger ({ledgerWithBalance.length})
                  </TabsTrigger>
                  <TabsTrigger value="purchases">
                    Itemized Purchases ({ledgerDetail.purchases?.length || 0})
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="ledger" className="pt-3">
                  <div className="border rounded-xl overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-slate-50">
                          <TableHead>Date</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead>Description</TableHead>
                          <TableHead className="text-right">Amount</TableHead>
                          <TableHead className="text-right">Balance</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {ledgerWithBalance.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={5} className="text-center py-8 text-slate-400">
                              No transactions yet.
                            </TableCell>
                          </TableRow>
                        ) : (
                          ledgerWithBalance.map((entry: any) => (
                            <TableRow key={entry.id}>
                              <TableCell className="text-xs text-slate-500 whitespace-nowrap">
                                {new Date(entry.createdAt).toLocaleDateString()}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  className={
                                    entry.amount >= 0
                                      ? "bg-blue-50 text-blue-700 border border-blue-200"
                                      : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  }
                                >
                                  {entry.type}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-sm text-slate-700">
                                {entry.description || "—"}
                              </TableCell>
                              <TableCell
                                className={`text-right font-bold whitespace-nowrap ${
                                  entry.amount >= 0 ? "text-slate-900" : "text-emerald-700"
                                }`}
                              >
                                {entry.amount >= 0 ? `+${fmt(entry.amount)}` : `-${fmt(entry.amount)}`}
                              </TableCell>
                              <TableCell className="text-right font-semibold text-slate-600 whitespace-nowrap">
                                {fmt(entry.balanceAfter)}
                                {entry.balanceAfter < 0 ? " (Adv)" : ""}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </TabsContent>

                <TabsContent value="purchases" className="pt-3 space-y-3">
                  {!ledgerDetail.purchases?.length ? (
                    <div className="py-8 text-center text-slate-400 border rounded-xl">
                      No itemized inventory purchases yet.
                    </div>
                  ) : (
                    ledgerDetail.purchases.map((p: any) => (
                      <div key={p.id} className="border rounded-xl p-3 space-y-2">
                        <div className="flex items-center justify-between text-sm">
                          <div>
                            <span className="font-bold text-slate-900">
                              Invoice: {p.invoiceNo || "N/A"}
                            </span>
                            <span className="text-xs text-slate-500 ml-2">
                              {new Date(p.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <span className="font-black text-slate-900">{fmt(p.totalAmount)}</span>
                        </div>
                        <div className="text-xs text-slate-600 space-y-1">
                          {p.items?.map((it: any) => (
                            <div key={it.id} className="flex justify-between">
                              <span>
                                {it.product?.name || "Product"} × {it.quantity} {it.product?.unit || ""}
                              </span>
                              <span>@ {fmt(it.costPrice)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </TabsContent>
              </Tabs>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
