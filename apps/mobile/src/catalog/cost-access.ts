/** Provider pricing claims are deliberately separate from execution readiness.
 * Never infer no-cost AI from repository license, free trials, or a vendor logo.
 * Unknown entries remain unverified rather than guessing.
 */
export type CostKind = 'free' | 'open-source' | 'paid' | 'unknown';
export interface CostEvidence {
  kind: CostKind;
  detail: string;
  detailAr: string;
  sources: readonly string[];
  checkedAt?: string;
}
const CHECKED = '2026-12-30';
const record = (kind: CostKind, detail: string, detailAr: string, ...sources: string[]): CostEvidence => ({kind, detail, detailAr, sources, checkedAt: CHECKED});
const COST: Record<string, CostEvidence> = {
  'codex-cli': record('free', 'Codex CLI is included with ChatGPT Free, subject to plan usage limits. API-key sessions are billed separately.', 'يتضمن ChatGPT Free استخدام Codex CLI بحدود الخطة. استخدام مفتاح API له رسوم منفصلة.', 'https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan'),
  'claude-code': record('paid', 'Claude.ai Free does not include Claude Code. Use an eligible paid subscription, Console account or separately billed provider.', 'خطة Claude المجانية لا تشمل Claude Code. يلزم اشتراك مؤهل أو حساب Console أو مزوّد منفصل برسومه.', 'https://code.claude.com/docs/en/setup'),
  pi: record('open-source', 'Open-source CLI. Connect a supported provider using /login; provider subscriptions or API charges may apply.', 'أداة مفتوحة المصدر. اربط مزوّداً مدعوماً عبر /login؛ قد تحتاج اشتراكاً أو دفع رسوم API.', 'https://pi.dev/', 'https://github.com/earendil-works/pi'),
  'gemini-cli': record('unknown', 'Individual Gemini CLI requests ended June 18, 2026, including free, AI Pro and AI Ultra. Enterprise Code Assist or API-key authentication remain; API charges may apply. Antigravity is the individual successor.', 'توقف وصول الأفراد إلى Gemini CLI يوم 18 يونيو 2026 حتى على خطط Free وAI Pro وAI Ultra. يستمر دعم Enterprise Code Assist أو مفتاح API وقد توجد رسوم. البديل للأفراد هو Antigravity.', 'https://github.com/google-gemini/gemini-cli/discussions/28017'),
  'antigravity-cli': record('free', 'Eligible personal Google accounts aged 18 or older can use Antigravity on Free, with limited quota and models. Not available to under-18 users.', 'يمكن للحسابات الشخصية المؤهلة لأصحابها البالغين 18 عاماً فأكثر استخدام Antigravity بحصص ونماذج محدودة؛ غير متاح لمن دون 18 عاماً.', 'https://antigravity.google/pricing/', 'https://antigravity.google/docs/plans/', 'https://antigravity.google/docs/faq/'),
  'copilot-cli': record('free', 'GitHub Copilot Free includes the CLI with a limited monthly AI credit allowance. Eligible individual accounts only.', 'يشمل GitHub Copilot Free الطرفية بحصة شهرية محدودة من أرصدة الذكاء الاصطناعي للحسابات الفردية المؤهلة.', 'https://docs.github.com/en/copilot/get-started/plans'),
  'opencode': record('free', 'OpenCode is open source and offers a selection of free models; model availability changes, and paid models/providers may charge.', 'OpenCode مفتوح المصدر ويتضمن بعض النماذج المجانية التي قد تتغير؛ النماذج والمزوّدون الآخرون قد يفرضون رسوماً.', 'https://opencode.ai/', 'https://opencode.ai/docs/console/models'),
  'cline': record('open-source', 'Cline software is open source. Model inference may incur provider fees; third-party free or local models are separate options. Cline is joining Replit; see current provider guidance.', 'برنامج Cline مفتوح المصدر. قد توجد رسوم من مزوّد النموذج؛ النماذج المحلية أو المجانية خيارات منفصلة. راجع تحديث انتقال Cline إلى Replit.', 'https://cline.bot/pricing', 'https://docs.cline.bot/joining-replit'),
  'kilo-code': record('free', 'Kilo offers an Auto Free model route for CLI and editor integrations with shared rate limits. Paid models and hosted compute can incur fees. Hosted accounts require adult eligibility.', 'يوفر Kilo خيار Auto Free للطرفية والمحررات بحدود مشتركة. النماذج المدفوعة والحوسبة السحابية قد تفرض رسوماً. الحساب المستضاف يتطلب أهلية البالغين.', 'https://kilo.ai/docs/getting-started/using-kilo-for-free', 'https://kilo.ai/docs/gateway/usage-and-billing'),
  'qwen-code': record('open-source', 'Qwen Code is open source, but its former free Qwen OAuth allowance ended on April 15, 2026. Subscription and other provider routes have their own billing.', 'Qwen Code مفتوح المصدر، لكن حصة Qwen OAuth المجانية السابقة توقفت في 15 أبريل 2026. الاشتراكات والمزوّدون لهم رسوم منفصلة.', 'https://qwenlm.github.io/qwen-code-docs/en/users/support/tos-privacy/'),
  'aider': record('open-source', 'Aider is open source under Apache 2.0. It connects to local or external models; some providers have free quotas and others charge.', 'Aider مفتوح المصدر بترخيص Apache 2.0. يتصل بنماذج محلية أو خارجية؛ بعضها بحصة مجانية وبعضها مدفوع.', 'https://aider.chat/docs/faq.html', 'https://aider.chat/docs/llms'),
  'cursor-cli': record('free', 'Cursor is now Grok Build. Its existing agent CLI automation remains compatible; the current Free plan has limited core usage, not all models or features.', 'أصبح Cursor باسم Grok Build. أوامر agent السابقة ما زالت متوافقة؛ الخطة المجانية الحالية لها استخدام أساسي محدود.', 'https://grok.com/news/cursor-is-now-grok-build', 'https://grok.com/help/account-and-billing/pricing'),
  'windsurf': record('free', 'Windsurf has moved to Devin Desktop. The current Desktop Free plan has a light agent quota and limited models; cloud-agent access is separate.', 'انتقل Windsurf إلى Devin Desktop. الخطة المجانية الحالية لها حصة وكلاء محدودة ونماذج محدودة؛ تشغيل السحابة منفصل.', 'https://docs.devin.ai/desktop/changelog', 'https://devin.ai/pricing'),
  'zed': record('open-source', 'The open-source editor is free, but Zed Free does not include hosted AI models; bring an external agent or API key, which may charge separately.', 'المحرر مفتوح المصدر ومجاني، لكن خطة Zed Free لا تشمل النماذج المستضافة؛ يمكنك ربط وكيل خارجي أو مفتاح API برسومه.', 'https://zed.dev/docs/', 'https://zed.dev/docs/account/plans-and-pricing'),
};
const UNKNOWN: CostEvidence = {kind:'unknown', detail:'No current, verified general-use pricing evidence recorded for this product. Check the vendor before using it.', detailAr:'لا توجد معلومات حالية موثقة عن تكلفة هذا المنتج في الاستخدام العام. راجع المزوّد قبل الاستخدام.', sources: []};
export function costAccessFor(id: string): CostEvidence { return Object.prototype.hasOwnProperty.call(COST,id) ? COST[id] : UNKNOWN; }
export function costLabel(kind: CostKind, rtl: boolean): string {
  switch (kind) {
    case 'free': return rtl ? 'خطة مجانية محدودة' : 'Free tier';
    case 'open-source': return rtl ? 'مفتوح المصدر · قد تُفرض رسوم نموذج' : 'Open-source tool · model costs may apply';
    case 'paid': return rtl ? 'مدفوع / اشتراك' : 'Paid / subscription';
    default: return rtl ? 'التكلفة غير مؤكدة' : 'Unverified';
  }
}
