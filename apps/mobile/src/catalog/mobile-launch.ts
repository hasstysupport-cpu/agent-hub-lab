/** Exact modes implemented by the bundled Linux runner. No fallback to Codex for an invalid ID.
 * Non-Codex modes are explicitly experimental: the app can request native startup but
 * does not claim provider authentication, paid inference, or an end-to-end session is proven.
 */
export const MOBILE_AGENT_IDS = ['codex', 'claude', 'gemini', 'copilot', 'opencode', 'pi', 'cline', 'kilo', 'qwen', 'crush'] as const;
export type MobileAgentId = typeof MOBILE_AGENT_IDS[number];
const CATALOG_IDS: Record<MobileAgentId, string> = {
  codex: 'codex-cli', claude: 'claude-code', gemini: 'gemini-cli', copilot: 'copilot-cli', opencode: 'opencode', pi: 'pi', cline: 'cline', kilo: 'kilo-code', qwen: 'qwen-code', crush: 'crush',
};
const NAMES: Record<MobileAgentId, string> = {
  codex: 'Codex CLI', claude: 'Claude Code', gemini: 'Gemini CLI', copilot: 'GitHub Copilot CLI', opencode: 'OpenCode', pi: 'Pi Coding Agent', cline: 'Cline', kilo: 'Kilo Code', qwen: 'Qwen Code', crush: 'Crush',
};
export function isMobileAgentId(value: unknown): value is MobileAgentId {
  return typeof value === 'string' && MOBILE_AGENT_IDS.some(id => id === value);
}
export function catalogIdForAgent(value: MobileAgentId) { return CATALOG_IDS[value]; }
export function mobileAgentName(value: unknown) { return isMobileAgentId(value) ? NAMES[value] : 'Unknown agent'; }
/** Older app links/sessions omit the ID; a supplied malformed ID must not silently become Codex. */
export function readSelectedAgent(value: unknown): MobileAgentId | null {
  return value === undefined ? 'codex' : isMobileAgentId(value) ? value : null;
}
/** Workflow dispatch contract: explicit experimental consent is required. */
export function agentDispatchFields(value: unknown, experimentalConsent: boolean):
  { mode: MobileAgentId; enable_experimental?: true } | null {
  if (!isMobileAgentId(value)) return null;
  if (value === 'codex') return { mode: value };
  return experimentalConsent ? { mode: value, enable_experimental: true } : null;
}

// Actual local startup checks on 2026-12-31, with no provider credentials or model requests.
// These are not end-to-end account/usage proofs.
export const STARTUP_EVIDENCE: Readonly<Record<Exclude<MobileAgentId, 'codex'>,{version:string;en:string;ar:string}>> = {
  claude: {version:'2.1.358',en:'Native welcome opened; local DNS error blocked further connection. Sign-in and inference not tested. Claude consumer access is 18+.',ar:'ظهرت شاشة الترحيب الأصلية؛ منع خطأ DNS المحلي متابعة الاتصال. حساب Claude الشخصي يتطلب 18 سنة فأكثر، ولم يُختبر تسجيل الدخول أو الاستدلال.'},
  gemini: {version:'0.74.1',en:'Native folder-trust screen and sign-in prompt opened. Sign-in and inference not tested.',ar:'ظهرت شاشة الثقة بالمجلد وتسجيل الدخول الأصلية. لم يُختبر تسجيل الدخول أو توليد النتائج.'},
  copilot: {version:'1.0.129',en:'Native terminal trust prompt opened. Sign-in and inference not tested.',ar:'ظهرت شاشة الثقة الأصلية للطرفية. تسجيل الدخول وتوليد النتائج لم يُختبرا.'},
  pi: {version:'1.12.0',en:'Native /login prompt opened using the official package; local fd/rg warnings. Provider login and inference not tested.',ar:'ظهرت واجهة /login الأصلية باستخدام الحزمة الرسمية؛ ظهرت تحذيرات fd/rg محلياً. لم يُختبر ربط المزوّد أو توليد النتائج.'},
  cline: {version:'3.0.77',en:'Native workspace-trust dialog opened. Provider login and inference untested.',ar:'ظهرت شاشة الثقة بمساحة العمل الأصلية. لم يُختبر ربط المزوّد أو توليد النتائج.'},
  kilo: {version:'7.11.3',en:'Native composer and provider menu opened; local gateway unreachable. Kilo hosted service is for eligible adults only. No provider selected.',ar:'ظهرت الواجهة الأصلية وقائمة ربط المزوّد؛ اتصال الخدمة المحلية تعذّر. خدمة Kilo المستضافة للمستخدمين البالغين المؤهلين فقط. لم يُختَر مزوّد.'},
  qwen: {version:'0.35.1',en:'Native Connect a Provider menu opened; local socket warning. No provider or inference tested.',ar:'ظهرت قائمة ربط المزوّد الأصلية مع تحذير اتصال محلي. لم يُختبر مزوّد أو توليد نتائج.'},
  crush: {version:'1.2.1',en:'Native provider and model chooser opened. No model selected or inference tested.',ar:'ظهرت قائمة اختيار المزوّد والنموذج الأصلية. لم يُختَر نموذج أو تُختبر النتائج.'},
  opencode: {version:'1.19.6',en:'Native composer and /connect opened. Provider connection and inference not tested.',ar:'ظهرت واجهة كتابة الأوامر و/connect الأصلية. ربط المزوّد وتوليد النتائج لم يُختبرا.'},
};
export function startupEvidenceFor(value: unknown) {
  return isMobileAgentId(value) && value !== 'codex' ? STARTUP_EVIDENCE[value] : undefined;
}
