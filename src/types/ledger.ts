export type UnitType = 'piece' | 'weight' | 'carton';

export const UNIT_LABELS: Record<UnitType, string> = {
  piece: 'قطعة',
  weight: 'وزن (كجم)',
  carton: 'كرتونة',
};

export const UNIT_SHORT_LABELS: Record<UnitType, string> = {
  piece: 'قطعة',
  weight: 'كجم',
  carton: 'كرتونة',
};

export interface SecurityQuestionAnswer {
  question: string;
  answer: string;
}

export const DEFAULT_SECURITY_QUESTIONS = [
  'ما هو كتابك المفضل؟',
  'ما هو لونك المفضل؟',
  'من هو الشخص الأكثر تأثيراً فيك؟',
] as const;

export interface AppSettings {
  id: 'app_settings';
  tradeName: string;
  pinCode: string;
  securityQuestions: SecurityQuestionAnswer[];
  workStarted?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  sortOrder: number;
  createdAt: string;
}

export interface Product {
  id: string;
  categoryId: string;
  name: string;
  defaultPrice: number;
  unit: UnitType;
  stockQty: number;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  createdAt: string;
}

export interface InvoiceItem {
  id: string;
  productId: string;
  productName: string;
  unit: UnitType;
  qty: number;
  defaultPrice: number;
  finalPrice: number;
  discountAmount: number;
  lineTotal: number;
}

export type InvoiceStatus = 'paid' | 'partial' | 'credit';

export interface Invoice {
  id: string;
  invoiceNumber: number;
  customerId: string | null;
  customerName: string;
  repId?: string | null;
  repName?: string | null;
  items: InvoiceItem[];
  subtotal: number;
  totalDiscount: number;
  invoiceDiscount: number;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  status: InvoiceStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface SalesRep {
  id: string;
  name: string;
  phone: string;
  notes: string;
  active: boolean;
  commissionRate?: number;
  createdAt: string;
}

export interface Payment {
  id: string;
  customerId: string;
  customerName: string;
  invoiceId?: string;
  amount: number;
  date: string;
  note: string;
  createdAt: string;
}

export interface ReturnRecord {
  id: string;
  invoiceId?: string;
  customerId: string | null;
  customerName: string;
  productId: string;
  productName: string;
  unit: UnitType;
  qty: number;
  unitPrice: number;
  refundAmount: number;
  reason: string;
  createdAt: string;
}
