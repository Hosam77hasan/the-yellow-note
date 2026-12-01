import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileText,
  Layers,
  List,
  X,
} from 'lucide-react';

interface HowItWorksModalProps {
  onClose: () => void;
}

interface GuideStep {
  title: string;
  body: string;
}

interface GuideSection {
  id: string;
  num: string;
  title: string;
  subtitle: string;
  summary: string;
  steps: GuideStep[];
  tip?: string;
}

const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'start',
    num: '01',
    title: 'البداية ووضع المعاينة',
    subtitle: 'التعرف على التطبيق قبل إدخال بياناتك الحقيقية',
    summary:
      'عند فتح Cash Dash لأول مرة يعمل في وضع المعاينة ببيانات تجريبية مع فترة تجربة مجانية لمدة 7 أيام لتجربة كل الشاشات بسهولة.',
    steps: [
      {
        title: 'بدء العمل الفعلي',
        body: 'اضغط على «ابدأ العمل الآن مع Cash Dash» من الرئيسية أو الإعدادات، ثم اكتب اسم التجارة أو المحل وحدد باسوورد من 4 أرقام لحماية حسابك.',
      },
      {
        title: 'تصفير البيانات التجريبية',
        body: 'عند تفعيل حسابك الحقيقي يتم مسح الفواتير والعملاء التجريبيين تلقائياً لتبدأ بشاشات نظيفة وجاهزة لعملك، مع خيار الاحتفاظ بأقسام المنتجات الأساسية أو البدء من الصفر.',
      },
      {
        title: 'مؤشرات النشاط والنسب',
        body: 'تعرض الشاشة الرئيسية نسب تحصيل المبيعات، توزيع المنتجات، العملاء الجدد والقدام، وإجمالي مبيعات اليوم والمديونية الخارجية لحظياً.',
      },
    ],
  },
  {
    id: 'new-sale',
    num: '02',
    title: 'عملية بيع جديدة (الفاتورة الورقية)',
    subtitle: 'إنشاء فاتورة فورية وخصم المخزن تلقائياً',
    summary:
      'تفتح شاشة «عملية بيع جديدة» على هيئة فاتورة ورقية بيضاء واضحة برقم تسلسلي تلقائي وتاريخ اليوم، لتختار الأصناف وتحدد العميل وتصدر الفاتورة في ثوانٍ.',
    steps: [
      {
        title: 'اختيار المنتجات والأوزان',
        body: 'ابحث باسم الصنف أو افتح القسم المطلوب بالأسفل وحدد المنتجات، ثم عدّل الكمية أو الوزن (كيلو وجرام) أو الوحدة (قطعة / وزن / كرتونة) أو سعر البيع مباشرة داخل الفاتورة.',
      },
      {
        title: 'تحديد العميل من «باسم:»',
        body: 'اضغط على خانة «باسم:» لاختيار عميل مسجل من عملائك، أو إضافة عميل جديد فوراً، أو اختيار «عميل نقدي مباشر» للبيع بدون تسجيل حساب للعميل.',
      },
      {
        title: 'الدفع والخصم ومشاركة الفاتورة',
        body: 'عند الضغط على إتمام الفاتورة يظهر الإجمالي والحساب القديم للعميل، ويمكنك كتابة المبلغ المدفوع أو إضافة خصم إضافي فيتحدّد المتبقي تلقائياً، ثم حفظ ومشاركة الفاتورة كملف PDF أو عبر واتساب.',
      },
    ],
    tip: 'لا يتم استهلاك رقم الفاتورة عند مجرد فتح الشاشة أو التراجع؛ يُحجز الرقم التسلسلي فقط عند الحفظ الفعلي.',
  },
  {
    id: 'customers',
    num: '03',
    title: 'عملائي وكشف الحساب',
    subtitle: 'ملف كامل لكل عميل وطلباته وسداداته',
    summary:
      'تضم شاشة «عملائي» قائمة كل العملاء المسجلين مع إجمالي تعاملاتهم والرصيد المتبقي على كل عميل وتفاصيل كل طلب قام به.',
    steps: [
      {
        title: 'إضافة وتعديل العملاء',
        body: 'اضغط «عميل جديد» لتسجيل اسم العميل ورقم الهاتف والعنوان، كما يمكنك بدء فاتورة جديدة للعميل مباشرة من داخل صفحته.',
      },
      {
        title: 'مراجعة الطلبات بالتاريخ',
        body: 'عند فتح ملف أي عميل يمكنك تصفية فواتيره حسب اليوم أو أمس أو آخر أسبوع أو الشهر أو السنة أو باختيار تاريخ محدد.',
      },
      {
        title: 'تسجيل دفعة ومشاركة كشف الحساب',
        body: 'سجّل أي دفعة مالية جديدة للعميل فيُخصم المبلغ من رصيده فوراً، ويمكنك تصدير كشف حساب العميل ومشاركته PDF بضغطة واحدة.',
      },
    ],
  },
  {
    id: 'products',
    num: '04',
    title: 'منتجاتي والمخزن والمرتجعات',
    subtitle: 'تنظيم الأقسام والأسعار والكميات والمرتجع',
    summary:
      'تدير من هنا كتالوج الأصناف بالكامل عبر 3 تبويبات واضحة: «منتجاتي» و«المخزن» و«المرتجعات».',
    steps: [
      {
        title: 'الأقسام والمنتجات',
        body: 'أنشئ أقسام التجارة أولاً (مثل: مجمدات، مشروبات، بقالة)، ثم أضف كل منتج وحدد سعره الافتراضي ووحدة البيع (قطعة / وزن كجم / كرتونة) ورصيده الحالي.',
      },
      {
        title: 'الجرد السريع في المخزن',
        body: 'من تبويب «المخزن» يمكنك زيادة أو إنقاص الكمية المتوفرة بسرعة ومتابعة الأصناف التي أوشكت على النفاد.',
      },
      {
        title: 'تسجيل المرتجعات',
        body: 'من تبويب «المرتجعات» اختر المنتج والكمية المرتجعة والعميل، فيعيد النظام الكمية تلقائياً للمخزن ويخصم قيمتها من حساب العميل.',
      },
    ],
  },
  {
    id: 'debt',
    num: '05',
    title: 'المديونية والتحصيل',
    subtitle: 'كشف حساب تفصيلي بالجدول الزمني للمستحقات',
    summary:
      'تعرض شاشة «المديونية» جميع العملاء الذين عليهم مبالغ متبقية وكذلك الفواتير غير المسددة بالكامل، مرتبة من الأعلى مديونية إلى الأقل.',
    steps: [
      {
        title: 'سجل الحركات بالتاريخ',
        body: 'عند فتح أي عميل يظهر سجل زمني كامل يجمع فواتيره وتواريخها وما دفعه وما تم خصمه والمرتجعات حتى آخر رصيد مستحق.',
      },
      {
        title: 'تحصيل الدفعات الفوري',
        body: 'اكتب المبلغ المدفوع والتاريخ والملاحظة واضغط تسجيل، فيتحدث إجمالي المديونية الخارجية في الشاشة الرئيسية وفي تقارير مبيعاتك فوراً.',
      },
    ],
  },
  {
    id: 'sales',
    num: '06',
    title: 'مبيعاتي والتقارير',
    subtitle: 'متابعة الإيرادات والفواتير اليومية والشهرية',
    summary:
      'لوحة متكاملة لمتابعة أداء البيع باليوم والأسبوع والشهر والسنة، مع عرض إجمالي المديونية الخارجية والمرتجعات.',
    steps: [
      {
        title: 'التصفية حسب الفترة والمندوب',
        body: 'اضغط على بطاقة اليوم أو الأسبوع أو الشهر أو السنة أو فواتير المديونية لعرض عملياتها فوراً، ويمكنك تصفية القائمة لعرض مبيعات مندوب محدد فقط.',
      },
      {
        title: 'تعديل أو حذف الفواتير',
        body: 'اضغط على أي فاتورة لمراجعتها أو تعديلها أو حذفها؛ وعند التعديل أو الحذف يعيد النظام ضبط المخزن وحساب العميل تلقائياً بدقة.',
      },
    ],
  },
  {
    id: 'reps',
    num: '07',
    title: 'مناديب البيع وتطبيق المندوب',
    subtitle: 'ربط المناديب وإصدار الفواتير من الميدان',
    summary:
      'أضف مناديب المبيعات التابعين لك، ولكل مندوب رابط وتطبيق خاص به يُثبّت على هاتفه بالأيقونة البيضاء وباسم «Cash Dash · اسم المندوب».',
    steps: [
      {
        title: 'إنشاء ومشاركة رابط المندوب',
        body: 'من «مناديب البيع» أضف اسم المندوب ورقم هاتفه، ثم انسخ الرابط أو شاركه معه عبر واتساب ليثبّت تطبيقه على الشاشة الرئيسية.',
      },
      {
        title: 'ما يراه المندوب وصلاحياته',
        body: 'يدخل المندوب فقط لإنشاء فواتير البيع من منتجاتك وأقسامك ومتابعة فواتيره اليومية، ولا يظهر له رصيد العملاء القديم ولا الإعدادات ولا تعديل الأسعار أو المخزن.',
      },
      {
        title: 'المزامنة اللحظية والتحكم في الصلاحية',
        body: 'كل فاتورة يصدرها المندوب تصلك فوراً في شاشة الرئيسية ومبيعاتي وتُخصم من المخزن تلقائياً، ويمكنك إيقاف أو حذف أي مندوب في أي وقت من لوحتك.',
      },
    ],
  },
  {
    id: 'subscription',
    num: '08',
    title: 'الاشتراكات والحفظ السحابي',
    subtitle: 'تفعيل الباقة والمزامنة بدون إنترنت',
    summary:
      'يعمل Cash Dash بحفظ سحابي تلقائي لبياناتك مع إمكانية العمل دون إنترنت والمزامنة فور عودة الاتصال.',
    steps: [
      {
        title: 'تفعيل الاشتراك',
        body: 'من كارت «الاشتراكات» في الرئيسية اختر الباقة المناسبة (نصف سنوي أو سنوي)، وحوّل على الرقم الظاهر، ثم اكتب اسمك ورقم هاتفك وارفع صورة الإيصال واضغط إرسال.',
      },
      {
        title: 'حالة الطلب والتفعيل',
        body: 'بعد إرسال الإيصال يتحول الطلب إلى «قيد المراجعة»، وفور التفعيل يظهر كارت التفعيل موضحاً تاريخ البداية والنهاية والأيام المتبقية.',
      },
    ],
  },
  {
    id: 'security',
    num: '09',
    title: 'الإعدادات وتأمين الحساب والدعم الفني',
    subtitle: 'حماية الباسوورد والتواصل السريع معنا',
    summary:
      'من شاشة الإعدادات تتحكم في بيانات أمان حسابك، وتشارك رابط التطبيق، وتتواصل مع فريق الدعم الفني في أي وقت.',
    steps: [
      {
        title: 'تأمين حساباتي',
        body: 'افتح قسم «تأمين حساباتي» لتعديل اسم التجارة الظاهر على الفواتير، أو تغيير باسوورد الدخول (4 أرقام)، أو إعداد أسئلة الأمان الثلاثة لاسترجاع الباسوورد عند نسيانه.',
      },
      {
        title: 'الدعم الفني وتسجيل الخروج',
        body: 'استخدم كارت «الدعم الفني» للتواصل المباشر عبر واتساب، وفي أسفل الإعدادات يمكنك استخدام «تسجيل الخروج» لمسح جميع بيانات النشاط والبدء بحساب جديد نظيف.',
      },
    ],
  },
  {
    id: 'account-transfer',
    num: '10',
    title: 'نقل الحساب لجهاز جديد واسترجاع الحساب',
    subtitle: 'الدخول من موبايل جديد واستخدام كود الاسترجاع بأمان',
    summary:
      'يحفظ Cash Dash جميع بياناتك سحابياً؛ فإذا غيّرت هاتفك أو فقدته أو مسحت المتصفح يمكنك استرجاع حسابك بالكامل في خطوات بسيطة.',
    steps: [
      {
        title: '١. الدخول على التطبيق من موبايل جديد',
        body: 'افتح رابط Cash Dash على الموبايل الجديد وثبّته على الشاشة الرئيسية، ثم افتح «الإعدادات ← لدي حساب سابق» (أو اضغط «لدي حساب سابق» من شاشة البداية).',
      },
      {
        title: '٢. كيف يتم استرجاع الحساب؟',
        body: 'اكتب اسم التجارة المسجل أو كود الاسترجاع ثم أدخل الباسوورد المكوّن من 4 أرقام، وإذا كنت قد أعددت أسئلة الأمان الثلاثة سيطلب منك الإجابة عنها للتحقق — وبعد المطابقة تُفتح كافة منتجاتك وعملائك وفواتيرك ومناديبك واشتراكك كما كانت.',
      },
      {
        title: '٣. كيف تتعامل مع كود استرجاع الحساب؟',
        body: 'تجد كود الاسترجاع الخاص بك (مثل CD-XXXX-XXXX) داخل «الإعدادات ← تأمين حساباتي»؛ انسخه واحفظه في مكان آمن كبديل سريع إذا نسيت صياغة اسم التجارة أو عدّلته لاحقاً، ولا تشاركه مع أي شخص غير مصرح له.',
      },
    ],
    tip: 'ننصح بملء أسئلة الأمان الثلاثة وحفظ كود الاسترجاع من «تأمين حساباتي» فور بدء العمل لضمان أعلى مستوى حماية وسهولة عند النقل لهاتف آخر.',
  },
];

export const HowItWorksModal: React.FC<HowItWorksModalProps> = ({ onClose }) => {
  const [viewMode, setViewMode] = useState<'booklet' | 'full_pdf'>('booklet');
  const [activeIndex, setActiveIndex] = useState(0);
  const paperTopRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  const currentSection = useMemo(() => GUIDE_SECTIONS[activeIndex] || GUIDE_SECTIONS[0], [activeIndex]);

  const handleSelectSection = (index: number) => {
    setActiveIndex(index);
    if (viewMode === 'full_pdf') {
      const targetId = GUIDE_SECTIONS[index]?.id;
      const el = targetId ? sectionRefs.current[targetId] : null;
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      paperTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex flex-col w-full h-[100dvh] bg-[#0A110D] text-[#E8F0EC] overflow-hidden">
      {/* Compact Sticky Top Bar */}
      <header className="relative z-10 shrink-0 border-b border-white/10 bg-[#0A110D]/95 backdrop-blur-xl pt-safe">
        <div className="mx-auto w-full max-w-4xl px-3.5 sm:px-6 h-14 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="glass-key min-h-[38px] inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-extrabold text-white shrink-0"
              aria-label="رجوع"
            >
              <ArrowRight className="h-4 w-4 text-[#6CC497]" />
              <span>رجوع</span>
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <BookOpen className="h-4 w-4 text-[#EAB308] shrink-0" />
              <h2 className="text-xs sm:text-base font-extrabold text-white truncate">
                كيف يعمل النظام
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode((m) => (m === 'booklet' ? 'full_pdf' : 'booklet'))}
              className="glass-key min-h-[36px] rounded-xl px-2.5 sm:px-3 text-[11px] sm:text-xs font-extrabold text-[#DCECE3] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {viewMode === 'booklet' ? (
                <>
                  <Layers className="h-3.5 w-3.5 text-[#6CC497]" />
                  <span>عرض الكل</span>
                </>
              ) : (
                <>
                  <FileText className="h-3.5 w-3.5 text-[#EAB308]" />
                  <span>صفحة بصفحة</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-white/10 shrink-0"
              aria-label="إغلاق"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* PDF-Style Document Canvas */}
      <main className="relative z-10 flex-1 overflow-y-auto overscroll-contain">
        <div
          ref={paperTopRef}
          className="mx-auto w-full max-w-4xl px-3 sm:px-6 py-4 sm:py-6 pb-[calc(2rem+env(safe-area-inset-bottom,0px))]"
        >
          {/* White PDF Sheet */}
          <article className="rounded-3xl bg-[#FAFBF9] text-[#0B1610] shadow-2xl border border-neutral-200 overflow-hidden">
            {/* Document Masthead */}
            <div className="border-b border-neutral-200 bg-white px-5 sm:px-8 py-5 sm:py-6">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="space-y-1">
                  <p className="text-[11px] sm:text-xs font-bold text-[#1E6B45]">
                    الدليل الإرشادي الرسمي · Cash Dash
                  </p>
                  <h1 className="text-lg sm:text-2xl font-extrabold text-[#0B1610] leading-snug">
                    كيف يعمل النظام بالتفصيل
                  </h1>
                  <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed max-w-2xl">
                    اضغط على أي قسم من الفهرس للانتقال مباشرة إليه، أو تصفّح الصفحات خطوة بخطوة.
                  </p>
                </div>

                <div className="text-left text-[11px] font-bold text-neutral-500">
                  <span className="font-num">{GUIDE_SECTIONS.length}</span> أقسام رئيسية
                </div>
              </div>
            </div>

            {/* Interactive Table of Contents (الفهرس) */}
            <nav
              aria-label="فهرس الدليل"
              className="border-b border-neutral-200 bg-[#F3F6F4] px-4 sm:px-8 py-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0B1610]">
                  <List className="h-3.5 w-3.5 text-[#1E6B45]" />
                  <span>فهرس النظام</span>
                </span>
                <span className="text-[11px] font-semibold text-neutral-500 font-num">
                  {activeIndex + 1} / {GUIDE_SECTIONS.length}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {GUIDE_SECTIONS.map((sec, idx) => {
                  const isActive = viewMode === 'booklet' && activeIndex === idx;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => handleSelectSection(idx)}
                      className={`min-h-[44px] rounded-xl px-3 py-2 text-right transition flex items-center justify-between gap-2 border ${
                        isActive
                          ? 'bg-[#0B1610] text-white border-[#0B1610] shadow-sm'
                          : 'bg-white text-[#0B1610] border-neutral-200 hover:border-[#1E6B45]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`font-num text-xs font-extrabold shrink-0 ${
                            isActive ? 'text-[#6CC497]' : 'text-[#1E6B45]'
                          }`}
                        >
                          {sec.num}.
                        </span>
                        <span className="text-xs font-extrabold truncate">{sec.title}</span>
                      </div>
                      <ChevronLeft
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isActive ? 'text-[#6CC497]' : 'text-neutral-400'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </nav>

            {/* PDF Body Content */}
            <div className="px-5 sm:px-8 py-6 sm:py-8">
              {viewMode === 'booklet' ? (
                <div className="space-y-6">
                  <SectionArticle section={currentSection} />

                  {/* PDF Page-Turner Controls */}
                  <div className="pt-5 border-t border-neutral-200 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      disabled={activeIndex === 0}
                      onClick={() => handleSelectSection(Math.max(0, activeIndex - 1))}
                      className="min-h-[44px] rounded-xl border border-neutral-300 bg-white px-4 py-2 text-xs sm:text-sm font-extrabold text-[#0B1610] inline-flex items-center gap-1.5 disabled:opacity-40 hover:border-[#0B1610] transition"
                    >
                      <ChevronRight className="h-4 w-4" />
                      <span>القسم السابق</span>
                    </button>

                    <span className="font-num text-xs font-bold text-neutral-500">
                      صفحة {currentSection.num} من {String(GUIDE_SECTIONS.length).padStart(2, '0')}
                    </span>

                    <button
                      type="button"
                      disabled={activeIndex === GUIDE_SECTIONS.length - 1}
                      onClick={() =>
                        handleSelectSection(Math.min(GUIDE_SECTIONS.length - 1, activeIndex + 1))
                      }
                      className="min-h-[44px] rounded-xl bg-[#1E6B45] hover:bg-[#175536] px-4 py-2 text-xs sm:text-sm font-extrabold text-white inline-flex items-center gap-1.5 disabled:opacity-40 transition"
                    >
                      <span>القسم التالي</span>
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-8 divide-y divide-neutral-200">
                  {GUIDE_SECTIONS.map((sec, idx) => (
                    <section
                      key={sec.id}
                      ref={(el) => {
                        sectionRefs.current[sec.id] = el;
                      }}
                      className={idx > 0 ? 'pt-8' : ''}
                    >
                      <SectionArticle section={sec} />
                    </section>
                  ))}
                </div>
              )}
            </div>

            {/* Clean Document Footer */}
            <footer className="border-t border-neutral-200 bg-[#F3F6F4] px-5 sm:px-8 py-4 flex items-center justify-between gap-3 flex-wrap text-xs text-neutral-600">
              <span className="font-bold">Cash Dash · Emperor Software Development</span>
              <button
                type="button"
                onClick={onClose}
                className="font-extrabold text-[#1E6B45] hover:underline min-h-[36px] px-2"
              >
                العودة إلى الإعدادات
              </button>
            </footer>
          </article>
        </div>
      </main>
    </div>
  );
};

const SectionArticle: React.FC<{ section: GuideSection }> = ({ section }) => {
  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 text-xs font-bold text-[#1E6B45]">
          <span className="font-num">{section.num}.</span>
          <span>/</span>
          <span>{section.subtitle}</span>
        </div>
        <h3 className="text-lg sm:text-2xl font-extrabold text-[#0B1610] leading-snug">
          {section.title}
        </h3>
        <p className="text-xs sm:text-sm text-neutral-700 leading-relaxed pt-1">
          {section.summary}
        </p>
      </div>

      <div className="space-y-4 pt-1">
        {section.steps.map((step, i) => (
          <div
            key={step.title}
            className="pb-4 border-b border-neutral-200/80 last:border-b-0 last:pb-0 space-y-1"
          >
            <h4 className="text-xs sm:text-sm font-extrabold text-[#0B1610] flex items-center gap-2">
              <span className="font-num text-[#1E6B45]">{i + 1}.</span>
              <span>{step.title}</span>
            </h4>
            <p className="text-xs sm:text-sm text-neutral-700 leading-relaxed pr-5">
              {step.body}
            </p>
          </div>
        ))}
      </div>

      {section.tip && (
        <div className="rounded-2xl bg-[#EEF6F1] border border-[#1E6B45]/20 p-3.5 text-xs sm:text-sm font-semibold text-[#154A2F] leading-relaxed">
          <strong className="font-extrabold">ملاحظة مهمة: </strong>
          {section.tip}
        </div>
      )}
    </div>
  );
};
