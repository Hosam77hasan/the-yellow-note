import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  AppSettings,
  Category,
  Customer,
  Invoice,
  InvoiceStatus,
  Payment,
  Product,
  ReturnRecord,
  SalesRep,
  SecurityQuestionAnswer,
  UnitType,
} from '../types/ledger';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { getOrCreateClientKey } from './subscriptionDb';

interface MerchantAccountDoc {
  clientKey: string;
  configured: boolean;
  tradeName: string;
  pinCode: string;
  securityQuestions: SecurityQuestionAnswer[];
  nextInvoiceNumber: number;
  seededV2: boolean;
  workStarted?: boolean;
  createdAt: string;
  updatedAt: string;
}

const initPromises = new Map<string, Promise<void>>();
let merchantClientKeyOverride: string | null = null;

export function setMerchantClientKeyOverride(mk: string | null): void {
  if (mk && /^[a-zA-Z0-9_-]{24,64}$/.test(mk)) {
    merchantClientKeyOverride = mk;
  } else {
    merchantClientKeyOverride = null;
  }
}

export function getEffectiveMerchantClientKey(): string {
  return merchantClientKeyOverride || getOrCreateClientKey();
}

function merchantRef(clientKey: string) {
  return doc(db, 'merchants', clientKey);
}

function merchantSubCollection(clientKey: string, subName: string) {
  return collection(db, 'merchants', clientKey, subName);
}

function merchantSubDoc(clientKey: string, subName: string, docId: string) {
  return doc(db, 'merchants', clientKey, subName, docId);
}

function roundQty(val: number): number {
  return Math.max(0, Math.round(val * 1000) / 1000);
}

function roundMoney(val: number): number {
  return Math.round(val * 100) / 100;
}

function sanitizeId(rawId: string, prefix: string): string {
  const cleaned = rawId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  if (cleaned.length >= 1 && cleaned.length <= 128) return cleaned;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

async function ensureMerchantInitialized(): Promise<string> {
  if (merchantClientKeyOverride) {
    return merchantClientKeyOverride;
  }
  const clientKey = getOrCreateClientKey();
  const existingPromise = initPromises.get(clientKey);
  if (existingPromise) {
    await existingPromise;
    return clientKey;
  }

  const runInit = (async () => {
    const ref = merchantRef(clientKey);
    const path = `merchants/${clientKey}`;
    let snap;
    try {
      snap = await getDoc(ref);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }

    if (snap && snap.exists()) {
      return;
    }

    const nowIso = new Date().toISOString();

    const accountDoc: MerchantAccountDoc = {
      clientKey,
      configured: false,
      tradeName: '',
      pinCode: '',
      securityQuestions: [],
      nextInvoiceNumber: 1001,
      seededV2: true,
      workStarted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    try {
      await setDoc(ref, accountDoc);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  })().catch((err) => {
    initPromises.delete(clientKey);
    throw err;
  });

  initPromises.set(clientKey, runInit);
  await runInit;
  return clientKey;
}

async function wipeAllMerchantSubcollections(
  clientKey: string,
  includeSalesReps = true
): Promise<void> {
  const subNames = includeSalesReps
    ? (['invoices', 'payments', 'returns', 'customers', 'products', 'categories', 'salesReps'] as const)
    : (['invoices', 'payments', 'returns', 'customers', 'products', 'categories'] as const);
  const snaps = await Promise.all(
    subNames.map((sub) => getDocs(merchantSubCollection(clientKey, sub)))
  );
  const allRefs = snaps.flatMap((snap) => snap.docs.map((d) => d.ref));
  for (let i = 0; i < allRefs.length; i += 400) {
    const chunk = allRefs.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}

export interface AllLedgerData {
  settings: AppSettings | null;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  returns: ReturnRecord[];
  salesReps: SalesRep[];
}

export async function loadAllLedgerData(): Promise<AllLedgerData> {
  const clientKey = await ensureMerchantInitialized();
  const basePath = `merchants/${clientKey}`;

  try {
    const [accountSnap, catSnap, prodSnap, custSnap, invSnap, paySnap, retSnap, repSnap] =
      await Promise.all([
        getDoc(merchantRef(clientKey)),
        getDocs(merchantSubCollection(clientKey, 'categories')),
        getDocs(merchantSubCollection(clientKey, 'products')),
        getDocs(merchantSubCollection(clientKey, 'customers')),
        getDocs(merchantSubCollection(clientKey, 'invoices')),
        getDocs(merchantSubCollection(clientKey, 'payments')),
        getDocs(merchantSubCollection(clientKey, 'returns')),
        getDocs(merchantSubCollection(clientKey, 'salesReps')),
      ]);

    const accountData = accountSnap.exists() ? (accountSnap.data() as MerchantAccountDoc) : null;
    const settings: AppSettings | null =
      accountData && accountData.configured
        ? {
            id: 'app_settings',
            tradeName: accountData.tradeName,
            pinCode: accountData.pinCode,
            securityQuestions: accountData.securityQuestions || [],
            workStarted: Boolean(accountData.workStarted),
            createdAt: accountData.createdAt,
            updatedAt: accountData.updatedAt,
          }
        : null;

    const categories: Category[] = catSnap.docs
      .map((d) => d.data() as Category)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const products: Product[] = prodSnap.docs
      .map((d) => {
        const raw = d.data() as Product;
        return {
          ...raw,
          unit: raw.unit as UnitType,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));

    const customers: Customer[] = custSnap.docs
      .map((d) => d.data() as Customer)
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));

    const invoices: Invoice[] = invSnap.docs
      .map((d) => {
        const raw = d.data() as Invoice;
        return {
          ...raw,
          invoiceDiscount: raw.invoiceDiscount || 0,
          status: raw.status as InvoiceStatus,
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const payments: Payment[] = paySnap.docs
      .map((d) => {
        const raw = d.data() as Omit<Payment, 'invoiceId'> & { invoiceId: string | null };
        return {
          id: raw.id,
          customerId: raw.customerId,
          customerName: raw.customerName,
          invoiceId: raw.invoiceId || undefined,
          amount: raw.amount,
          date: raw.date,
          note: raw.note,
          createdAt: raw.createdAt,
        };
      })
      .sort((a, b) => {
        const dateCmp = b.date.localeCompare(a.date);
        return dateCmp !== 0 ? dateCmp : b.createdAt.localeCompare(a.createdAt);
      });

    const returns: ReturnRecord[] = retSnap.docs
      .map((d) => {
        const raw = d.data() as Omit<ReturnRecord, 'invoiceId'> & { invoiceId: string | null };
        return {
          id: raw.id,
          invoiceId: raw.invoiceId || undefined,
          customerId: raw.customerId,
          customerName: raw.customerName,
          productId: raw.productId,
          productName: raw.productName,
          unit: raw.unit as UnitType,
          qty: raw.qty,
          unitPrice: raw.unitPrice,
          refundAmount: raw.refundAmount,
          reason: raw.reason,
          createdAt: raw.createdAt,
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const salesReps: SalesRep[] = repSnap.docs
      .map((d) => d.data() as SalesRep)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return { settings, categories, products, customers, invoices, payments, returns, salesReps };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, basePath);
  }
}

export async function saveAppSettings(
  settings: AppSettings,
  options?: { isFirstOnboarding?: boolean }
): Promise<void> {
  const clientKey = await ensureMerchantInitialized();
  const path = `merchants/${clientKey}`;
  try {
    if (options?.isFirstOnboarding) {
      await wipeAllMerchantSubcollections(clientKey, true);
      await updateDoc(merchantRef(clientKey), {
        configured: true,
        tradeName: settings.tradeName.trim().slice(0, 120),
        pinCode: settings.pinCode.trim().slice(0, 12),
        securityQuestions: settings.securityQuestions.slice(0, 3),
        nextInvoiceNumber: 1001,
        workStarted: true,
        updatedAt: settings.updatedAt.slice(0, 40),
      });
    } else {
      await updateDoc(merchantRef(clientKey), {
        configured: true,
        tradeName: settings.tradeName.trim().slice(0, 120),
        pinCode: settings.pinCode.trim().slice(0, 12),
        securityQuestions: settings.securityQuestions.slice(0, 3),
        workStarted: Boolean(settings.workStarted),
        updatedAt: settings.updatedAt.slice(0, 40),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resetMerchantLedgerData(
  mode: 'wipe_records_only' | 'reset_full_account'
): Promise<void> {
  const clientKey = await ensureMerchantInitialized();
  const basePath = `merchants/${clientKey}`;

  try {
    await wipeAllMerchantSubcollections(clientKey, mode === 'reset_full_account');

    const nowIso = new Date().toISOString();
    if (mode === 'reset_full_account') {
      await updateDoc(merchantRef(clientKey), {
        configured: false,
        tradeName: '',
        pinCode: '',
        securityQuestions: [],
        nextInvoiceNumber: 1001,
        seededV2: true,
        workStarted: false,
        updatedAt: nowIso,
      });
    } else {
      await updateDoc(merchantRef(clientKey), {
        nextInvoiceNumber: 1001,
        updatedAt: nowIso,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }
}

export async function saveCategory(category: Category): Promise<void> {
  const clientKey = await ensureMerchantInitialized();
  const id = sanitizeId(category.id, 'cat');
  const path = `merchants/${clientKey}/categories/${id}`;
  const ref = merchantSubDoc(clientKey, 'categories', id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        name: category.name.trim().slice(0, 120),
        sortOrder: category.sortOrder,
      });
    } else {
      await setDoc(ref, {
        id,
        name: category.name.trim().slice(0, 120),
        sortOrder: category.sortOrder,
        createdAt: category.createdAt.slice(0, 40),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCategory(id: string): Promise<void> {
  const clientKey = await ensureMerchantInitialized();
  const cleanId = sanitizeId(id, 'cat');
  const path = `merchants/${clientKey}/categories/${cleanId}`;
  try {
    await deleteDoc(merchantSubDoc(clientKey, 'categories', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveProduct(product: Product): Promise<void> {
  const clientKey = await ensureMerchantInitialized();
  const id = sanitizeId(product.id, 'prod');
  const path = `merchants/${clientKey}/products/${id}`;
  const ref = merchantSubDoc(clientKey, 'products', id);
  const payload = {
    categoryId: product.categoryId.trim().slice(0, 128),
    name: product.name.trim().slice(0, 160),
    defaultPrice: Math.max(0, roundMoney(product.defaultPrice)),
    unit: product.unit,
    stockQty: roundQty(product.stockQty),
    updatedAt: product.updatedAt.slice(0, 40),
  };
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        id,
        ...payload,
        createdAt: product.createdAt.slice(0, 40),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProduct(id: string): Promise<void> {
  const clientKey = await ensureMerchantInitialized();
  const cleanId = sanitizeId(id, 'prod');
  const path = `merchants/${clientKey}/products/${cleanId}`;
  try {
    await deleteDoc(merchantSubDoc(clientKey, 'products', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCustomer(customer: Customer): Promise<void> {
  const clientKey = await ensureMerchantInitialized();
  const id = sanitizeId(customer.id, 'cust');
  const path = `merchants/${clientKey}/customers/${id}`;
  const ref = merchantSubDoc(clientKey, 'customers', id);
  const payload = {
    name: customer.name.trim().slice(0, 160),
    phone: customer.phone.trim().slice(0, 40),
    address: customer.address.trim().slice(0, 240),
    notes: customer.notes.trim().slice(0, 400),
  };
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        id,
        ...payload,
        createdAt: customer.createdAt.slice(0, 40),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCustomer(customerId: string): Promise<void> {
  const clientKey = await ensureMerchantInitialized();
  const cleanId = sanitizeId(customerId, 'cust');
  const path = `merchants/${clientKey}/customers/${cleanId}`;
  try {
    const invSnap = await getDocs(merchantSubCollection(clientKey, 'invoices'));
    const batch = writeBatch(db);
    batch.delete(merchantSubDoc(clientKey, 'customers', cleanId));
    for (const d of invSnap.docs) {
      const inv = d.data() as { customerId?: string | null };
      if (inv.customerId === cleanId) {
        batch.update(d.ref, { customerId: null });
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteInvoiceWithStock(invoice: Invoice): Promise<void> {
  const clientKey = await ensureMerchantInitialized();
  const invId = sanitizeId(invoice.id, 'inv');
  const invPath = `merchants/${clientKey}/invoices/${invId}`;
  const nowIso = new Date().toISOString();

  try {
    const qtyByProduct = new Map<string, number>();
    for (const item of invoice.items) {
      qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.qty);
    }
    const productIds = Array.from(qtyByProduct.keys());

    const [paySnap, ...productSnaps] = await Promise.all([
      invoice.customerId ? getDocs(merchantSubCollection(clientKey, 'payments')) : Promise.resolve(null),
      ...productIds.map((pid) => getDoc(merchantSubDoc(clientKey, 'products', sanitizeId(pid, 'prod')))),
    ]);

    const batch = writeBatch(db);

    productIds.forEach((pid, idx) => {
      const snap = productSnaps[idx];
      if (!snap || !snap.exists()) return;
      const restoreQty = qtyByProduct.get(pid) || 0;
      if (restoreQty <= 0) return;
      const prodData = snap.data() as Product;
      batch.update(snap.ref, {
        stockQty: roundQty((prodData.stockQty || 0) + restoreQty),
        updatedAt: nowIso,
      });
    });

    if (paySnap) {
      for (const pDoc of paySnap.docs) {
        const p = pDoc.data() as { invoiceId?: string | null };
        if (p.invoiceId === invId) {
          batch.delete(pDoc.ref);
        }
      }
    }

    batch.delete(merchantSubDoc(clientKey, 'invoices', invId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, invPath);
  }
}

export async function peekNextInvoiceNumber(): Promise<number> {
  const clientKey = await ensureMerchantInitialized();
  const path = `merchants/${clientKey}`;
  try {
    const snap = await getDoc(merchantRef(clientKey));
    const data = snap.exists() ? (snap.data() as MerchantAccountDoc) : null;
    return data && typeof data.nextInvoiceNumber === 'number' ? data.nextInvoiceNumber : 1001;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getNextInvoiceNumber(): Promise<number> {
  const clientKey = await ensureMerchantInitialized();
  const path = `merchants/${clientKey}`;
  const ref = merchantRef(clientKey);
  try {
    const allocated = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists() ? (snap.data() as MerchantAccountDoc) : null;
      const current = data && typeof data.nextInvoiceNumber === 'number' ? data.nextInvoiceNumber : 1001;
      tx.update(ref, {
        nextInvoiceNumber: current + 1,
        updatedAt: new Date().toISOString(),
      });
      return current;
    });
    return allocated;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveInvoiceWithStock(
  invoice: Invoice,
  previousInvoice?: Invoice | null
): Promise<void> {
  const clientKey = await ensureMerchantInitialized();
  const invId = sanitizeId(invoice.id, 'inv');
  const invPath = `merchants/${clientKey}/invoices/${invId}`;
  const nowIso = new Date().toISOString();

  try {
    const deltaByProduct = new Map<string, number>();
    if (previousInvoice) {
      for (const oldItem of previousInvoice.items) {
        deltaByProduct.set(
          oldItem.productId,
          (deltaByProduct.get(oldItem.productId) || 0) + oldItem.qty
        );
      }
    }
    for (const newItem of invoice.items) {
      deltaByProduct.set(
        newItem.productId,
        (deltaByProduct.get(newItem.productId) || 0) - newItem.qty
      );
    }

    const productIds = Array.from(deltaByProduct.keys());
    const [existingInvSnap, paySnap, ...productSnaps] = await Promise.all([
      getDoc(merchantSubDoc(clientKey, 'invoices', invId)),
      invoice.customerId ? getDocs(merchantSubCollection(clientKey, 'payments')) : Promise.resolve(null),
      ...productIds.map((pid) => getDoc(merchantSubDoc(clientKey, 'products', sanitizeId(pid, 'prod')))),
    ]);

    const batch = writeBatch(db);

    productIds.forEach((pid, idx) => {
      const snap = productSnaps[idx];
      if (!snap || !snap.exists()) return;
      const delta = deltaByProduct.get(pid) || 0;
      if (delta === 0) return;
      const prodData = snap.data() as Product;
      const nextStock = roundQty((prodData.stockQty || 0) + delta);
      batch.update(snap.ref, {
        stockQty: nextStock,
        updatedAt: nowIso,
      });
    });

    const invRef = merchantSubDoc(clientKey, 'invoices', invId);
    const invMutableFields = {
      customerId: invoice.customerId ? invoice.customerId.slice(0, 128) : null,
      customerName: invoice.customerName.trim().slice(0, 160),
      repId: invoice.repId ? sanitizeId(invoice.repId, 'rep').slice(0, 128) : null,
      repName: invoice.repName ? invoice.repName.trim().slice(0, 120) : null,
      items: invoice.items.slice(0, 200),
      subtotal: invoice.subtotal,
      totalDiscount: invoice.totalDiscount,
      invoiceDiscount: invoice.invoiceDiscount || 0,
      totalAmount: invoice.totalAmount,
      paidAmount: invoice.paidAmount,
      remainingAmount: invoice.remainingAmount,
      status: invoice.status,
      notes: invoice.notes.trim().slice(0, 500),
      updatedAt: invoice.updatedAt.slice(0, 40),
    };

    if (existingInvSnap.exists()) {
      batch.update(invRef, invMutableFields);
    } else {
      batch.set(invRef, {
        id: invId,
        invoiceNumber: invoice.invoiceNumber,
        ...invMutableFields,
        createdAt: invoice.createdAt.slice(0, 40),
      });
    }

    if (invoice.customerId && paySnap) {
      const linkedDoc = paySnap.docs.find((d) => {
        const p = d.data() as { invoiceId?: string | null; customerId?: string };
        return p.invoiceId === invId && p.customerId === invoice.customerId;
      });

      if (!previousInvoice && invoice.paidAmount > 0) {
        const payId = `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        batch.set(merchantSubDoc(clientKey, 'payments', payId), {
          id: payId,
          customerId: invoice.customerId.slice(0, 128),
          customerName: invoice.customerName.trim().slice(0, 160),
          invoiceId: invId,
          amount: Math.max(0, roundMoney(invoice.paidAmount)),
          date: invoice.createdAt.slice(0, 10),
          note: `دفعة عند إصدار فاتورة #${invoice.invoiceNumber}`,
          createdAt: invoice.createdAt.slice(0, 40),
        });
      } else if (previousInvoice && linkedDoc && previousInvoice.paidAmount !== invoice.paidAmount) {
        if (invoice.paidAmount > 0) {
          batch.update(linkedDoc.ref, {
            amount: Math.max(0, roundMoney(invoice.paidAmount)),
          });
        } else {
          batch.delete(linkedDoc.ref);
        }
      } else if (
        previousInvoice &&
        !linkedDoc &&
        invoice.paidAmount > 0 &&
        previousInvoice.paidAmount === 0
      ) {
        const payId = `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        batch.set(merchantSubDoc(clientKey, 'payments', payId), {
          id: payId,
          customerId: invoice.customerId.slice(0, 128),
          customerName: invoice.customerName.trim().slice(0, 160),
          invoiceId: invId,
          amount: Math.max(0, roundMoney(invoice.paidAmount)),
          date: invoice.updatedAt.slice(0, 10),
          note: `دفعة فاتورة #${invoice.invoiceNumber}`,
          createdAt: invoice.updatedAt.slice(0, 40),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, invPath);
  }
}

export async function addPaymentRecord(payment: Payment): Promise<void> {
  const clientKey = await ensureMerchantInitialized();
  const id = sanitizeId(payment.id, 'pay');
  const path = `merchants/${clientKey}/payments/${id}`;
  const ref = merchantSubDoc(clientKey, 'payments', id);
  const mutableFields = {
    customerId: payment.customerId.trim().slice(0, 128),
    customerName: payment.customerName.trim().slice(0, 160),
    invoiceId: payment.invoiceId ? payment.invoiceId.slice(0, 128) : null,
    amount: Math.max(0, roundMoney(payment.amount)),
    date: payment.date.slice(0, 20),
    note: payment.note.trim().slice(0, 300),
  };
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        id,
        ...mutableFields,
        createdAt: payment.createdAt.slice(0, 40),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function addReturnAndRestock(ret: ReturnRecord): Promise<void> {
  const clientKey = await ensureMerchantInitialized();
  const id = sanitizeId(ret.id, 'ret');
  const prodId = sanitizeId(ret.productId, 'prod');
  const path = `merchants/${clientKey}/returns/${id}`;
  const nowIso = new Date().toISOString();

  try {
    const prodRef = merchantSubDoc(clientKey, 'products', prodId);
    const prodSnap = await getDoc(prodRef);

    const batch = writeBatch(db);
    batch.set(merchantSubDoc(clientKey, 'returns', id), {
      id,
      invoiceId: ret.invoiceId ? ret.invoiceId.slice(0, 128) : null,
      customerId: ret.customerId ? ret.customerId.slice(0, 128) : null,
      customerName: ret.customerName.trim().slice(0, 160),
      productId: ret.productId.trim().slice(0, 128),
      productName: ret.productName.trim().slice(0, 160),
      unit: ret.unit,
      qty: ret.qty,
      unitPrice: Math.max(0, roundMoney(ret.unitPrice)),
      refundAmount: Math.max(0, roundMoney(ret.refundAmount)),
      reason: ret.reason.trim().slice(0, 300),
      createdAt: ret.createdAt.slice(0, 40),
    });

    if (prodSnap.exists()) {
      const prodData = prodSnap.data() as Product;
      batch.update(prodRef, {
        stockQty: roundQty((prodData.stockQty || 0) + ret.qty),
        updatedAt: nowIso,
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveSalesRep(rep: SalesRep): Promise<void> {
  const clientKey = await ensureMerchantInitialized();
  const id = sanitizeId(rep.id, 'rep');
  const path = `merchants/${clientKey}/salesReps/${id}`;
  const ref = merchantSubDoc(clientKey, 'salesReps', id);
  const payload = {
    name: rep.name.trim().slice(0, 120),
    phone: rep.phone.trim().slice(0, 40),
    notes: rep.notes.trim().slice(0, 300),
    active: Boolean(rep.active),
  };
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        id,
        ...payload,
        createdAt: rep.createdAt.slice(0, 40),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSalesRep(repId: string): Promise<void> {
  const clientKey = await ensureMerchantInitialized();
  const cleanId = sanitizeId(repId, 'rep');
  const path = `merchants/${clientKey}/salesReps/${cleanId}`;
  try {
    await deleteDoc(merchantSubDoc(clientKey, 'salesReps', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeRepAccess(
  merchantKey: string,
  repId: string,
  onStatus: (status: {
    loaded: boolean;
    exists: boolean;
    active: boolean;
    rep: SalesRep | null;
    tradeName: string;
    workStarted: boolean;
  }) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const cleanRepId = sanitizeId(repId, 'rep');
  let merchantLoaded = false;
  let repLoaded = false;
  let tradeName = 'Cash Dash';
  let workStarted = false;
  let repData: SalesRep | null = null;
  let repExists = false;

  const emit = () => {
    if (!merchantLoaded || !repLoaded) return;
    onStatus({
      loaded: true,
      exists: repExists,
      active: Boolean(repExists && repData?.active && workStarted),
      rep: repData,
      tradeName,
      workStarted,
    });
  };

  const unsubMerchant = onSnapshot(
    merchantRef(merchantKey),
    (snap) => {
      merchantLoaded = true;
      if (snap.exists()) {
        const d = snap.data() as MerchantAccountDoc;
        tradeName = d.tradeName || 'Cash Dash';
        workStarted = Boolean(d.workStarted);
      } else {
        tradeName = 'Cash Dash';
        workStarted = false;
      }
      emit();
    },
    (err) => onError?.(err)
  );

  const unsubRep = onSnapshot(
    merchantSubDoc(merchantKey, 'salesReps', cleanRepId),
    (snap) => {
      repLoaded = true;
      if (snap.exists()) {
        repExists = true;
        repData = snap.data() as SalesRep;
      } else {
        repExists = false;
        repData = null;
      }
      emit();
    },
    (err) => onError?.(err)
  );

  return () => {
    unsubMerchant();
    unsubRep();
  };
}

export function subscribeMerchantLiveSync(onSyncNeeded: () => void): Unsubscribe {
  const clientKey = getEffectiveMerchantClientKey();
  const subNames = ['categories', 'products', 'customers', 'invoices', 'payments', 'returns', 'salesReps'] as const;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const initialSeen = new Set<string>();

  const scheduleSync = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      onSyncNeeded();
    }, 180);
  };

  const unsubs = subNames.map((sub) =>
    onSnapshot(
      merchantSubCollection(clientKey, sub),
      () => {
        if (!initialSeen.has(sub)) {
          initialSeen.add(sub);
          return;
        }
        scheduleSync();
      },
      () => {
        // Ignore transient offline snapshot listeners
      }
    )
  );

  return () => {
    if (timer) clearTimeout(timer);
    unsubs.forEach((u) => u());
  };
}

export function computeCustomerBalance(
  customerId: string,
  invoices: Invoice[],
  payments: Payment[],
  returns: ReturnRecord[]
) {
  const custInvoices = invoices.filter((i) => i.customerId === customerId);
  const custPayments = payments.filter((p) => p.customerId === customerId);
  const custReturns = returns.filter((r) => r.customerId === customerId);

  const totalPurchases = custInvoices.reduce((sum, i) => sum + i.totalAmount, 0);
  const totalPaid = custPayments.reduce((sum, p) => sum + p.amount, 0);
  const totalReturns = custReturns.reduce((sum, r) => sum + r.refundAmount, 0);

  const remainingDebt = Math.max(
    0,
    Math.round((totalPurchases - totalPaid - totalReturns) * 100) / 100
  );

  return {
    totalPurchases,
    totalPaid,
    totalReturns,
    remainingDebt,
    invoiceCount: custInvoices.length,
  };
}
