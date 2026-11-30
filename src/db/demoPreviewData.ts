import type {
  Category,
  Customer,
  Invoice,
  InvoiceItem,
  Payment,
  Product,
  ReturnRecord,
} from '../types/ledger';

export const PREVIEW_CATEGORIES_META: Array<{ id: string; name: string; sortOrder: number }> = [
  { id: 'cat-cheese', name: 'الأجبان', sortOrder: 1 },
  { id: 'cat-meat', name: 'اللحوم المصنعة', sortOrder: 2 },
  { id: 'cat-dairy', name: 'الألبان', sortOrder: 3 },
  { id: 'cat-grocery', name: 'البقالة', sortOrder: 4 },
];

export interface DemoPreviewDataset {
  categories: Category[];
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  returns: ReturnRecord[];
}

export function getDemoPreviewData(): DemoPreviewDataset {
  const now = new Date();
  const iso = (daysAgo = 0) => {
    const d = new Date(now);
    d.setDate(d.getDate() - daysAgo);
    return d.toISOString();
  };
  const dateOnly = (daysAgo = 0) => iso(daysAgo).slice(0, 10);

  const categories: Category[] = PREVIEW_CATEGORIES_META.map((c) => ({
    ...c,
    createdAt: iso(10),
  }));

  const products: Product[] = [
    {
      id: 'demo-prod-rumi',
      categoryId: 'cat-cheese',
      name: 'جبنة رومي معتقة',
      defaultPrice: 245,
      unit: 'weight',
      stockQty: 48,
      createdAt: iso(9),
      updatedAt: iso(9),
    },
    {
      id: 'demo-prod-feta-tin',
      categoryId: 'cat-cheese',
      name: 'صفيحة جبنة بيضاء 2 كجم',
      defaultPrice: 185,
      unit: 'carton',
      stockQty: 26,
      createdAt: iso(9),
      updatedAt: iso(9),
    },
    {
      id: 'demo-prod-luncheon',
      categoryId: 'cat-meat',
      name: 'كوز لانشون بقري',
      defaultPrice: 195,
      unit: 'weight',
      stockQty: 32,
      createdAt: iso(9),
      updatedAt: iso(9),
    },
    {
      id: 'demo-prod-pastrami',
      categoryId: 'cat-meat',
      name: 'بسطرمة بلدي',
      defaultPrice: 360,
      unit: 'weight',
      stockQty: 14,
      createdAt: iso(8),
      updatedAt: iso(8),
    },
    {
      id: 'demo-prod-milk',
      categoryId: 'cat-dairy',
      name: 'لبن كامل الدسم 1 لتر',
      defaultPrice: 42,
      unit: 'piece',
      stockQty: 90,
      createdAt: iso(9),
      updatedAt: iso(9),
    },
    {
      id: 'demo-prod-butter',
      categoryId: 'cat-dairy',
      name: 'زبدة طبيعي قالب',
      defaultPrice: 280,
      unit: 'weight',
      stockQty: 18,
      createdAt: iso(8),
      updatedAt: iso(8),
    },
    {
      id: 'demo-prod-oil',
      categoryId: 'cat-grocery',
      name: 'كرتونة زيت طعام 12 زجاجة',
      defaultPrice: 780,
      unit: 'carton',
      stockQty: 14,
      createdAt: iso(8),
      updatedAt: iso(8),
    },
  ];

  const customers: Customer[] = [
    {
      id: 'demo-cust-baraka',
      name: 'سوبر ماركت البركة',
      phone: '01012345678',
      address: 'شارع المحطة — الجيزة',
      notes: 'عميل أسبوعي مستمر',
      createdAt: iso(10),
    },
    {
      id: 'demo-cust-noor',
      name: 'ألبان النور — الحاج محمود',
      phone: '01123456789',
      address: 'سوق التوفيقية',
      notes: 'توريد أجبان ولحوم',
      createdAt: iso(4),
    },
    {
      id: 'demo-cust-amal',
      name: 'ميني ماركت الأمل',
      phone: '01298765432',
      address: 'حدائق القبة',
      notes: 'دفع مديونية',
      createdAt: iso(1),
    },
  ];

  const inv1Items: InvoiceItem[] = [
    {
      id: 'demo-item-1',
      productId: 'demo-prod-rumi',
      productName: 'جبنة رومي معتقة',
      unit: 'weight',
      qty: 5,
      defaultPrice: 245,
      finalPrice: 235,
      discountAmount: 10,
      lineTotal: 1175,
    },
    {
      id: 'demo-item-2',
      productId: 'demo-prod-milk',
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
      id: 'demo-item-3',
      productId: 'demo-prod-luncheon',
      productName: 'كوز لانشون بقري',
      unit: 'weight',
      qty: 4,
      defaultPrice: 195,
      finalPrice: 190,
      discountAmount: 5,
      lineTotal: 760,
    },
    {
      id: 'demo-item-4',
      productId: 'demo-prod-feta-tin',
      productName: 'صفيحة جبنة بيضاء 2 كجم',
      unit: 'carton',
      qty: 3,
      defaultPrice: 185,
      finalPrice: 185,
      discountAmount: 0,
      lineTotal: 555,
    },
  ];

  const invoices: Invoice[] = [
    {
      id: 'demo-inv-1002',
      invoiceNumber: 1002,
      customerId: 'demo-cust-noor',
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
    {
      id: 'demo-inv-1001',
      invoiceNumber: 1001,
      customerId: 'demo-cust-baraka',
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
  ];

  const payments: Payment[] = [
    {
      id: 'demo-pay-3',
      customerId: 'demo-cust-noor',
      customerName: 'ألبان النور — الحاج محمود',
      invoiceId: 'demo-inv-1002',
      amount: 500,
      date: dateOnly(0),
      note: 'دفعة أولى مع الاستلام',
      createdAt: iso(0),
    },
    {
      id: 'demo-pay-2',
      customerId: 'demo-cust-baraka',
      customerName: 'سوبر ماركت البركة',
      amount: 279,
      date: dateOnly(1),
      note: 'سداد نقدي من الحساب',
      createdAt: iso(1),
    },
    {
      id: 'demo-pay-1',
      customerId: 'demo-cust-baraka',
      customerName: 'سوبر ماركت البركة',
      invoiceId: 'demo-inv-1001',
      amount: 1000,
      date: dateOnly(2),
      note: 'دفعة استلام فاتورة #1001',
      createdAt: iso(2),
    },
  ];

  const returns: ReturnRecord[] = [];

  return { categories, products, customers, invoices, payments, returns };
}
