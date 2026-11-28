import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type {
  AppSettings,
  Category,
  Customer,
  Invoice,
  InvoiceItem,
  InvoiceStatus,
  Payment,
  Product,
  ReturnRecord,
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
  createdAt: string;
  updatedAt: string;
}

const initPromises = new Map<string, Promise<void>>();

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

    const now = new Date();
    const iso = (daysAgo = 0) => {
      const d = new Date(now);
      d.setDate(d.getDate() - daysAgo);
      return d.toISOString();
    };
    const dateOnly = (daysAgo = 0) => iso(daysAgo).slice(0, 10);
    const nowIso = iso(0);

    const batch = writeBatch(db);

    const accountDoc: MerchantAccountDoc = {
      clientKey,
      configured: false,
      tradeName: '',
      pinCode: '',
      securityQuestions: [],
      nextInvoiceNumber: 1003,
      seededV2: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    batch.set(ref, accountDoc);

    const starterCategories: Category[] = [
      { id: 'cat-cheese', name: 'الأجبان', sortOrder: 1, createdAt: iso(10) },
      { id: 'cat-meat', name: 'اللحوم المصنعة', sortOrder: 2, createdAt: iso(10) },
      { id: 'cat-dairy', name: 'الألبان', sortOrder: 3, createdAt: iso(10) },
      { id: 'cat-grocery', name: 'البقالة', sortOrder: 4, createdAt: iso(10) },
    ];
    for (const c of starterCategories) {
      batch.set(merchantSubDoc(clientKey, 'categories', c.id), c);
    }

    const starterProducts: Product[] = [
      {
        id: 'prod-rumi',
        categoryId: 'cat-cheese',
        name: 'جبنة رومي معتقة',
        defaultPrice: 245,
        unit: 'weight',
        stockQty: 48,
        createdAt: iso(9),
        updatedAt: iso(9),
      },
      {
        id: 'prod-feta-tin',
        categoryId: 'cat-cheese',
        name: 'صفيحة جبنة بيضاء 2 كجم',
        defaultPrice: 185,
        unit: 'carton',
        stockQty: 26,
        createdAt: iso(9),
        updatedAt: iso(9),
      },
      {
        id: 'prod-luncheon',
        categoryId: 'cat-meat',
        name: 'كوز لانشون بقري',
        defaultPrice: 195,
        unit: 'weight',
        stockQty: 32,
        createdAt: iso(9),
        updatedAt: iso(9),
      },
      {
        id: 'prod-pastrami',
        categoryId: 'cat-meat',
        name: 'بسطرمة بلدي',
        defaultPrice: 360,
        unit: 'weight',
        stockQty: 14,
        createdAt: iso(8),
        updatedAt: iso(8),
      },
      {
        id: 'prod-milk',
        categoryId: 'cat-dairy',
        name: 'لبن كامل الدسم 1 لتر',
        defaultPrice: 42,
        unit: 'piece',
        stockQty: 90,
        createdAt: iso(9),
        updatedAt: iso(9),
      },
      {
        id: 'prod-butter',
        categoryId: 'cat-dairy',
        name: 'زبدة طبيعي قالب',
        defaultPrice: 280,
        unit: 'weight',
        stockQty: 18,
        createdAt: iso(8),
        updatedAt: iso(8),
      },
      {
        id: 'prod-oil',
        categoryId: 'cat-grocery',
        name: 'كرتونة زيت طعام 12 زجاجة',
        defaultPrice: 780,
        unit: 'carton',
        stockQty: 14,
        createdAt: iso(8),
        updatedAt: iso(8),
      },
    ];
    for (const p of starterProducts) {
      batch.set(merchantSubDoc(clientKey, 'products', p.id), p);
    }

    const starterCustomers: Customer[] = [
      {
        id: 'cust-baraka',
        name: 'سوبر ماركت البركة',
        phone: '01012345678',
        address: 'شارع المحطة — الجيزة',
        notes: 'عميل أسبوعي مستمر',
        createdAt: iso(10),
      },
      {
        id: 'cust-noor',
        name: 'ألبان النور — الحاج محمود',
        phone: '01123456789',
        address: 'سوق التوفيقية',
        notes: 'توريد أجبان ولحوم',
        createdAt: iso(4),
      },
      {
        id: 'cust-amal',
        name: 'ميني ماركت الأمل',
        phone: '01298765432',
        address: 'حدائق القبة',
        notes: 'دفع آجل',
        createdAt: iso(1),
      },
    ];
    for (const cust of starterCustomers) {
      batch.set(merchantSubDoc(clientKey, 'customers', cust.id), cust);
    }

    const inv1Items: InvoiceItem[] = [
      {
        id: 'item-1',
        productId: 'prod-rumi',
        productName: 'جبنة رومي معتقة',
        unit: 'weight',
        qty: 5,
        defaultPrice: 245,
        finalPrice: 235,
        discountAmount: 10,
        lineTotal: 1175,
      },
      {
        id: 'item-2',
        productId: 'prod-milk',
        productName: 'لبن كامل الدسم 1 لتر',
        unit: 'piece',
        qty: 12,
        defaultPrice: 42,
        finalPrice: 42,
        discountAmount: 0,
        lineTotal: 504,
      },
    ];
    const inv2Items: InvoiceItem[] = [
      {
        id: 'item-3',
        productId: 'prod-luncheon',
        productName: 'كوز لانشون بقري',
        unit: 'weight',
        qty: 4,
        defaultPrice: 195,
        finalPrice: 190,
        discountAmount: 5,
        lineTotal: 760,
      },
      {
        id: 'item-4',
        productId: 'prod-feta-tin',
        productName: 'صفيحة جبنة بيضاء 2 كجم',
        unit: 'carton',
        qty: 3,
        defaultPrice: 185,
        finalPrice: 185,
        discountAmount: 0,
        lineTotal: 555,
      },
    ];

    const starterInvoices: Invoice[] = [
      {
        id: 'inv-1001',
        invoiceNumber: 1001,
        customerId: 'cust-baraka',
        customerName: 'سوبر ماركت البركة',
        items: inv1Items,
        subtotal: 1729,
        totalDiscount: 50,
        invoiceDiscount: 0,
        totalAmount: 1679,
        paidAmount: 1000,
        remainingAmount: 679,
        status: 'partial',
        notes: 'خصم خاص للكيلو',
        createdAt: iso(2),
        updatedAt: iso(2),
      },
      {
        id: 'inv-1002',
        invoiceNumber: 1002,
        customerId: 'cust-noor',
        customerName: 'ألبان النور — الحاج محمود',
        items: inv2Items,
        subtotal: 1335,
        totalDiscount: 20,
        invoiceDiscount: 0,
        totalAmount: 1315,
        paidAmount: 500,
        remainingAmount: 815,
        status: 'partial',
        notes: 'باقي الحساب الأسبوع القادم',
        createdAt: iso(0),
        updatedAt: iso(0),
      },
    ];
    for (const inv of starterInvoices) {
      batch.set(merchantSubDoc(clientKey, 'invoices', inv.id), inv);
    }

    const starterPayments = [
      {
        id: 'pay-1',
        customerId: 'cust-baraka',
        customerName: 'سوبر ماركت البركة',
        invoiceId: 'inv-1001',
        amount: 1000,
        date: dateOnly(2),
        note: 'دفعة استلام فاتورة #1001',
        createdAt: iso(2),
      },
      {
        id: 'pay-2',
        customerId: 'cust-baraka',
        customerName: 'سوبر ماركت البركة',
        invoiceId: null,
        amount: 279,
        date: dateOnly(1),
        note: 'سداد نقدي من الحساب',
        createdAt: iso(1),
      },
      {
        id: 'pay-3',
        customerId: 'cust-noor',
        customerName: 'ألبان النور — الحاج محمود',
        invoiceId: 'inv-1002',
        amount: 500,
        date: dateOnly(0),
        note: 'دفعة أولى مع الاستلام',
        createdAt: iso(0),
      },
    ];
    for (const pay of starterPayments) {
      batch.set(merchantSubDoc(clientKey, 'payments', pay.id), pay);
    }

    try {
      await batch.commit();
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

export interface AllLedgerData {
  settings: AppSettings | null;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  returns: ReturnRecord[];
}

export async function loadAllLedgerData(): Promise<AllLedgerData> {
  const clientKey = await ensureMerchantInitialized();
  const basePath = `merchants/${clientKey}`;

  try {
    const [accountSnap, catSnap, prodSnap, custSnap, invSnap, paySnap, retSnap] = await Promise.all([
      getDoc(merchantRef(clientKey)),
      getDocs(merchantSubCollection(clientKey, 'categories')),
      getDocs(merchantSubCollection(clientKey, 'products')),
      getDocs(merchantSubCollection(clientKey, 'customers')),
      getDocs(merchantSubCollection(clientKey, 'invoices')),
      getDocs(merchantSubCollection(clientKey, 'payments')),
      getDocs(merchantSubCollection(clientKey, 'returns')),
    ]);

    const accountData = accountSnap.exists() ? (accountSnap.data() as MerchantAccountDoc) : null;
    const settings: AppSettings | null =
      accountData && accountData.configured
        ? {
            id: 'app_settings',
            tradeName: accountData.tradeName,
            pinCode: accountData.pinCode,
            securityQuestions: accountData.securityQuestions || [],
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

    return { settings, categories, products, customers, invoices, payments, returns };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, basePath);
  }
}

export async function saveAppSettings(settings: AppSettings): Promise<void> {
  const clientKey = await ensureMerchantInitialized();
  const path = `merchants/${clientKey}`;
  try {
    await updateDoc(merchantRef(clientKey), {
      configured: true,
      tradeName: settings.tradeName.trim().slice(0, 120),
      pinCode: settings.pinCode.trim().slice(0, 12),
      securityQuestions: settings.securityQuestions.slice(0, 3),
      updatedAt: settings.updatedAt.slice(0, 40),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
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
