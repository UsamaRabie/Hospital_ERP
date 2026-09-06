import { logger } from './logger';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = 'gemini-2.0-flash';

const ARABIC_STOP_WORDS = new Set([
  'في', 'من', 'إلى', 'على', 'عن', 'مع', 'هل', 'لا', 'ما', 'هذا', 'هذه',
  'ذلك', 'تلك', 'كان', 'كانت', 'لم', 'لن', 'قد', 'إن', 'أن', 'اذا', 'إذا',
  'ثم', 'او', 'أو', 'و', 'ف', 'ب', 'ل', 'ك', 'ي', 'ت', 'ا', 'ن', 'س',
  'ال', 'اللي', 'الذي', 'التي', 'ياه', 'يا', 'اي', 'أي', 'عندي', 'عند',
  'انا', 'أنا', 'نحن', 'هو', 'هي', 'هم', 'هن', 'له', 'لها', 'لهم',
  'كان', 'يكون', 'اصبح', 'أصبح', 'صار', 'ليس', 'كانوا', 'كنت',
  'هذا', 'هذه', 'ذلك', 'تلك', 'هولاء', 'هؤلاء', 'كل', 'بعض', 'ايضا',
  'أيضا', 'كذلك', 'ايضاً', 'كمان', 'برضو', 'برضه', 'حد', 'واحد',
  'شئ', 'شيء', 'اشياء', 'أشياء', 'حاجة', 'حاجات', 'ناس', 'اشخاص',
  'شخص', 'دكتور', 'دكاتره', 'دكاترة', 'طبيب', 'اطباء', 'أطباء',
  'عياده', 'عيادة', 'مستشفي', 'مستشفى', 'مركز', 'مستوصف',
]);

const PREFIXES = ['ال', 'و', 'ف', 'ب', 'ل', 'ك', 'ي', 'ت', 'ا', 'ن', 'س', 'أ', 'إ', 'آ', 'لل', 'بال', 'فل', 'ول', 'فال'];

function generateStems(word: string): string[] {
  const stems: string[] = [word];
  for (const prefix of PREFIXES) {
    if (word.startsWith(prefix) && word.length > prefix.length + 1) {
      stems.push(word.slice(prefix.length));
    }
  }
  return stems;
}

function normalizeArabic(text: string): string {
  return text
    .replace(/[إأآا]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^ا-ي\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface StemEntry {
  stems: string[];
  specialty: string;
  weight: number;
}

const STEM_MAP: StemEntry[] = [
  // قلبية (Cardiology)
  { stems: ['قلب', 'قلبي', 'صدر', 'صدري', 'خفق', 'نبض', 'ضغط', 'شرايين', 'شريان', 'دوار', 'دوخ', 'اغم', 'إغم', 'تعب', 'نهجان', 'زرق'], specialty: 'قلبية', weight: 8 },

  // جلدية (Dermatology)
  { stems: ['جلد', 'جلدي', 'حك', 'حكه', 'هرش', 'طفح', 'احمر', 'بثر', 'حب', 'حبوب', 'صدف', 'إكزيما', 'اكزيما', 'شعر', 'تساقط', 'ثعلب', 'تصبغ', 'ندب', 'فطر', 'عدوى', 'جرب', 'قشره', 'الورم'], specialty: 'جلدية', weight: 7 },

  // عظام (Orthopedics)
  { stems: ['عظ', 'عظام', 'مفصل', 'مفاصل', 'ظهر', 'رقب', 'خشون', 'روماتيزم', 'كسر', 'انزلاق', 'غضروف', 'ديسك', 'ركب', 'كتف', 'عضل', 'عضلات', 'هشاش', 'عمود', 'فقري', 'الام', 'الم'], specialty: 'عظام', weight: 8 },

  // أطفال (Pediatrics)
  { stems: ['طفل', 'اطفال', 'أطفال', 'رضيع', 'رضع', 'حمى', 'سخون', 'سخن', 'تطعيم', 'وزن', 'نمو', 'تأخر', 'سعال', 'كح', 'اطفال', 'صغار', 'مراهق', 'مراهقه', 'مغص', 'ترجيع', 'استفراغ'], specialty: 'أطفال', weight: 6 },

  // نساء وتوليد (Gynecology)
  { stems: ['حم', 'حمل', 'ولاد', 'ولاده', 'دور', 'دوره', 'دورة', 'شهري', 'تكيس', 'مبيض', 'انجاب', 'إنجاب', 'عق', 'عقم', 'نزيف', 'افرازات', 'إفرازات', 'يأس', 'سن', 'ثدي', 'ليف', 'منع', 'خصوب', 'تبويض', 'طلق', 'ولاده'], specialty: 'نساء وتوليد', weight: 8 },

  // عيون (Ophthalmology)
  { stems: ['عين', 'عيون', 'عيني', 'نظ', 'نظر', 'بصر', 'بصري', 'زغلل', 'زغلله', 'احمرار', 'جفاف', 'دمع', 'دموع', 'التهاب', 'مياه', 'بيضاء', 'زرقاء', 'نظاره', 'نظارة', 'عدس', 'حول', 'رمش', 'جفن', 'شبك'], specialty: 'عيون', weight: 8 },

  // أنف وأذن وحنجرة (ENT)
  { stems: ['انف', 'أنف', 'أنفي', 'اذن', 'أذن', 'اذني', 'حنجر', 'لوز', 'لوزتين', 'حلق', 'حلقي', 'طنين', 'سمع', 'صمم', 'انحر', 'وتير', 'جيب', 'جيوب', 'زكام', 'رشح', 'احتقال', 'انسد', 'بحة', 'شم', 'شمي', 'ضعف سمع', 'حساسيه', 'حساسية', 'عط', 'عطس'], specialty: 'أنف وأذن وحنجرة', weight: 7 },

  // باطنة (Internal Medicine)
  { stems: ['باطن', 'باطني', 'سكر', 'سكري', 'غده', 'غدة', 'درق', 'درقي', 'كوليسترول', 'دهن', 'دهون', 'نقرس', 'فقر', 'الدم', 'دم', 'أنيميا', 'انيميا', 'كبد', 'التهاب الكبد', 'معد', 'معدة', 'قرح', 'قولون', 'قولوني', 'انتف', 'امساك', 'إمساك', 'غثيان', 'قيء', 'ترجيع', 'حرق', 'حرقه', 'حموض', 'ارتجاع', 'مرئ', 'بنكرياس', 'بطن', 'بطني', 'مرار', 'تسمم', 'عسر', 'هضم', 'سوء', 'نقص'], specialty: 'باطنة', weight: 7 },

  // نفسية (Psychiatry)
  { stems: ['نفس', 'نفسي', 'اكتئ', 'مكتئ', 'قلق', 'توتر', 'هلع', 'ذع', 'ارق', 'أرق', 'نوم', 'وسواس', 'فصام', 'هلو', 'ضغط', 'ضغوط', 'انتحار', 'صدم', 'فوبيا', 'رهاب', 'شه', 'شهيه', 'شهية', 'اضطراب', 'حال', 'نفسيه', 'نفسية', 'عصب', 'عصبي', 'وساوس'], specialty: 'نفسية', weight: 7 },

  // مخ وأعصاب (Neurology)
  { stems: ['مخ', 'دماغ', 'عصب', 'اعصاب', 'أعصاب', 'صد', 'صداع', 'شقيق', 'ميجرين', 'نصفي', 'تنميل', 'خدر', 'اطراف', 'أطراف', 'شلل', 'صرع', 'تشنج', 'رجف', 'رعش', 'ارتجاج', 'جلط', 'سكت', 'الزهايمر', 'باركنسون', 'ذاكر', 'نسي', 'نسيان'], specialty: 'مخ وأعصاب', weight: 8 },

  // مسالك بولية (Urology)
  { stems: ['بول', 'بول ', 'بوليه', 'بولية', 'تبول', 'حرقان', 'حرقه', 'سلس', 'حصو', 'حصى', 'كلى', 'كلي', 'كلوي', 'مثان', 'المسالك', 'فشل', 'غسيل', 'كلوي'], specialty: 'مسالك بولية', weight: 7 },

  // تغذية (Nutrition)
  { stems: ['تغذ', 'رجيم', 'رجيم', 'تخسيس', 'وزن', 'سمن', 'نحاف', 'نحاف', 'فيتامين', 'مكمل', 'حم', 'حميه', 'حمية', 'اكل', 'أكل', 'طعام', 'سوء'], specialty: 'تغذية', weight: 5 },

  // علاج طبيعي (Physical Therapy)
  { stems: ['علاج', 'طبيعي', 'فيزيائي', 'تأهيل', 'تمري', 'مساج', 'تدلي', 'تقو', 'انحن', 'قوام'], specialty: 'علاج طبيعي', weight: 5 },

  // أسنان (Dentistry)
  { stems: ['سن', 'اسنان', 'أسنان', 'ضرس', 'تسوس', 'تسو', 'تركيب', 'تقويم', 'تبيض', 'تبييض', 'خلع', 'عقل', 'لث', 'لثه', 'لثة', 'نزيف', 'فم', 'فموي', 'رائح', 'حشو', 'حش', 'جذر', 'عصب', 'زراع', 'فكين', 'فك'], specialty: 'أسنان', weight: 7 },

  // أورام (Oncology)
  { stems: ['ورم', 'اورام', 'أورام', 'سرطان', 'سرط', 'خبيث', 'حميد', 'انتشار', 'كتل', 'تكيس', 'كيمي', 'إشع', 'اشع', 'علاج', 'الاورام', 'الأورام'], specialty: 'أورام', weight: 9 },
];

function matchLocal(symptoms: string): string | null {
  const cleaned = symptoms.replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
  const words = cleaned.split(/\s+/).filter((w) => w.length > 0 && !ARABIC_STOP_WORDS.has(w));

  interface Score { specialty: string; count: number; totalWeight: number }
  const scores = new Map<string, Score>();

  for (const word of words) {
    if (word.length < 2) continue;
    const stems = generateStems(word);

    for (const stem of stems) {
      if (stem.length < 2) continue;

      for (const entry of STEM_MAP) {
        for (const target of entry.stems) {
          const tn = target.replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
          if (stem.includes(tn) || tn.includes(stem) || stem === tn) {
            const current = scores.get(entry.specialty);
            const weight = entry.weight * (stem === tn ? 2 : 1);
            scores.set(entry.specialty, {
              specialty: entry.specialty,
              count: (current?.count || 0) + 1,
              totalWeight: (current?.totalWeight || 0) + weight,
            });
            break;
          }
        }
      }
    }
  }

  if (scores.size === 0) return null;

  const sorted = Array.from(scores.values()).sort((a, b) => b.totalWeight - a.totalWeight);
  return sorted[0].specialty;
}

function matchLocalTop(symptoms: string, minScore?: number): { specialty: string; score: number }[] {
  const cleaned = symptoms.replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
  const words = cleaned.split(/\s+/).filter((w) => w.length > 0 && !ARABIC_STOP_WORDS.has(w));

  interface Score { specialty: string; count: number; totalWeight: number }
  const scores = new Map<string, Score>();

  for (const word of words) {
    if (word.length < 2) continue;
    const stems = generateStems(word);

    for (const stem of stems) {
      if (stem.length < 2) continue;

      for (const entry of STEM_MAP) {
        for (const target of entry.stems) {
          const tn = target.replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
          if (stem.includes(tn) || tn.includes(stem) || stem === tn) {
            const current = scores.get(entry.specialty);
            const weight = entry.weight * (stem === tn ? 2 : 1);
            scores.set(entry.specialty, {
              specialty: entry.specialty,
              count: (current?.count || 0) + 1,
              totalWeight: (current?.totalWeight || 0) + weight,
            });
            break;
          }
        }
      }
    }
  }

  if (scores.size === 0) return [];

  const sorted = Array.from(scores.values()).sort((a, b) => b.totalWeight - a.totalWeight);
  const threshold = minScore ?? sorted[0].totalWeight * 0.3;
  return sorted.filter((s) => s.totalWeight >= threshold).map((s) => ({ specialty: s.specialty, score: s.totalWeight }));
}

export async function analyzeSymptomsWithAI(symptoms: string): Promise<{ specialty: string; confidence: 'high' | 'medium' | 'low'; alternatives: string[] } | null> {
  if (!GEMINI_API_KEY || GEMINI_API_KEY.trim() === '' || GEMINI_API_KEY === 'your-gemini-api-key') {
    const top = matchLocalTop(symptoms);
    if (top.length === 0) return null;
    const best = top[0];
    const confidence = best.score >= 8 ? 'high' : best.score >= 4 ? 'medium' : 'low';
    return { specialty: best.specialty, confidence, alternatives: top.slice(1, 3).map((t) => t.specialty) };
  }

  try {
    const specialtyList = [...new Set(STEM_MAP.map((e) => e.specialty))];
    const prompt = `أنت مساعد طبي ذكي. المستخدم يصف الأعراض التالية: "${symptoms}"

مهمتك: حدد التخصص الطبي الأنسب من هذه القائمة:
${specialtyList.join('، ')}

قواعد صارمة:
1. عليك أن تختار تخصص واحد دائماً - لا تقل "غير معروف" أبداً
2. حاول أن تربط الأعراض بأي تخصص منطقي حتى لو لم تكن متأكد 100%
3. استنتج من وصف الأعراض حتى لو كان غير واضح - الأعراض قد تدل على عدة تخصصات، اختر الأقرب
4. إذا كانت الأعراض عامة جداً (مثل "تعب" أو "الم")، اختر "باطنة" كخيار افتراضي
5. إذا وصف المريض ألم في منطقة معينة، اختر التخصص الذي يغطي تلك المنطقة
6. إذا كنت غير متأكد، اختر الأكثر احتمالاً

أجب فقط باسم التخصص بالعربية، بدون أي شرح إضافي.`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 50 },
        }),
      }
    );

    if (!response.ok) {
      logger.warn('[GEMINI] API error', { status: response.status });
      const top = matchLocalTop(symptoms);
      if (top.length === 0) return null;
      return { specialty: top[0].specialty, confidence: 'medium', alternatives: top.slice(1, 3).map((t) => t.specialty) };
    }

    const data = await response.json() as any;
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (!text) {
      const top = matchLocalTop(symptoms);
      if (top.length === 0) return null;
      return { specialty: top[0].specialty, confidence: 'low', alternatives: top.slice(1, 3).map((t) => t.specialty) };
    }

    const detected = specialtyList.find((s) => text.includes(s));
    if (detected) {
      const top = matchLocalTop(symptoms);
      const aiScore = top.find((t) => t.specialty === detected);
      const confidence = aiScore && aiScore.score >= 6 ? 'high' : 'medium';
      return { specialty: detected, confidence, alternatives: top.filter((t) => t.specialty !== detected).slice(0, 2).map((t) => t.specialty) };
    }

    const localTop = matchLocalTop(symptoms);
    if (localTop.length === 0) return null;
    return { specialty: localTop[0].specialty, confidence: 'medium', alternatives: localTop.slice(1, 3).map((t) => t.specialty) };
  } catch (error) {
    logger.error('[GEMINI] Error', { message: error instanceof Error ? error.message : String(error) });
    const top = matchLocalTop(symptoms);
    if (top.length === 0) return null;
    return { specialty: top[0].specialty, confidence: 'low', alternatives: top.slice(1, 3).map((t) => t.specialty) };
  }
}

export function getLocalSpecialties(): string[] {
  return [...new Set(STEM_MAP.map((e) => e.specialty))];
}

export const SPECIALTY_SYNONYMS: Record<string, string[]> = {
  'قلبية': ['قلبية', 'قلب', 'قلب وأوعية دموية', 'أوعية دموية', 'شرايين'],
  'جلدية': ['جلدية', 'جلدية وتجميل', 'جلد', 'تجميل', 'أمراض جلدية'],
  'عظام': ['عظام', 'عظام ومفاصل', 'مفاصل', 'جراحة عظام', 'عظام و'],
  'أطفال': ['أطفال', 'أطفال وحديثي ولادة', 'حديثي ولادة', 'طب أطفال', 'رضع'],
  'نساء وتوليد': ['نساء وتوليد', 'نساء', 'توليد', 'أمراض نساء'],
  'عيون': ['عيون', 'طب عيون', 'رمد', 'جراحة عيون', 'بصريات'],
  'أنف وأذن وحنجرة': ['أنف وأذن وحنجرة', 'أنف', 'أذن', 'حنجرة', 'ENT'],
  'باطنة': ['باطنة', 'باطنية', 'أمراض باطنة', 'باطنة عامة', 'طب باطني'],
  'نفسية': ['نفسية', 'نفسية وعصبية', 'طب نفسي', 'أمراض نفسية', 'علاج نفسي'],
  'مخ وأعصاب': ['مخ وأعصاب', 'مخ', 'أعصاب', 'طب أعصاب', 'عصبية', 'جراحة مخ'],
  'مسالك بولية': ['مسالك بولية', 'مسالك', 'بولية', 'جراحة مسالك', 'أمراض بولية'],
  'تغذية': ['تغذية', 'تغذية علاجية', 'علاج تغذية', 'حميات'],
  'علاج طبيعي': ['علاج طبيعي', 'علاج فيزيائي', 'طبيعي', 'تأهيل', 'علاج وظيفي'],
  'أسنان': ['أسنان', 'طب أسنان', 'اسنان', 'جراحة فم', 'أسنان وتجميل'],
  'أورام': ['أورام', 'علاج أورام', 'طب أورام', 'أورام و', 'سرطان'],
};
