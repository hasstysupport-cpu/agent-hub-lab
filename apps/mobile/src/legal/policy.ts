/**
 * Agent Hub 1.0.8 legal disclosure draft, grounded in the current code.
 * Product owner/legal counsel must approve before public distribution.
 * Keep Arabic and English sections paired when behavior changes.
 */
export type LegalDocumentId = 'terms' | 'privacy';
export type LegalLanguage = 'en' | 'ar';
type Localized = { en: string; ar: string };
type PolicySection = { title: Localized; body: Localized };
type PolicyLink = { title: Localized; url: string };
export type LegalDocument = {
  title: Localized;
  subtitle: Localized;
  summary: Localized;
  sections: readonly PolicySection[];
  links: readonly PolicyLink[];
};
export const LEGAL_VERSION = '1.0.8';
export const LEGAL_REVIEW_NOTICE: Localized = {
  en: 'Internal preview, reviewed against the 1.0.8 code on 31 December 2026. The operator, contact channel, applicable law, data retention schedule and this notice still require approval before public release. This is not a certification of legal compliance.',
  ar: 'معاينة داخلية روجعت وفق كود الإصدار 1.0.8 في 31 ديسمبر 2026. يلزم اعتماد هوية المشغّل ووسيلة التواصل والقانون المطبق وجدول الاحتفاظ بالبيانات وهذه الوثيقة قبل النشر العام. هذه الوثيقة ليست شهادة امتثال قانوني.',
};

export const LEGAL_DOCUMENTS: Record<LegalDocumentId, LegalDocument> = {
  terms: {
    title: { en: 'Terms of Use', ar: 'شروط الاستخدام' },
    subtitle: { en: 'Safe, authorized software development', ar: 'تطوير برمجيات آمن ومصرّح به' },
    summary: {
      en: 'Agent Hub connects your phone to a supported coding workspace. Use only your own eligible accounts, authorized projects and hosts, and follow every service’s rules.',
      ar: 'يربط Agent Hub هاتفك بمساحة برمجة مدعومة. استخدم حساباتك المؤهلة فقط والمشاريع والأجهزة المصرّح لك بها، والتزم بقواعد كل خدمة.',
    },
    sections: [
      {
        title: { en: '1. Scope of the service', ar: '1. نطاق الخدمة' },
        body: {
          en: 'Agent Hub is an independent mobile interface for repository-related development, terminal access and supported agent tools. It is not GitHub, a model provider, a cloud host, an unlimited compute subscription or a guarantee of access. Names of integrated services identify their tools; they do not imply sponsorship or partnership. Availability, model quality, quotas and pricing depend on each service.',
          ar: 'Agent Hub واجهة محمولة مستقلة لتطوير البرمجيات المرتبطة بالمستودعات، والوصول إلى الطرفية وأدوات الوكلاء المدعومة. ليس GitHub أو مزوّد نماذج أو مستضيفًا سحابيًا أو اشتراك حوسبة غير محدود أو ضمانًا للوصول. ذكر أسماء الخدمات يعرّف أدواتها ولا يعني رعايتها أو شراكتها مع التطبيق. يعتمد التوافر وجودة النماذج والحصص والأسعار على كل خدمة.',
        },
      },
      {
        title: { en: '2. Eligibility and accounts', ar: '2. الأهلية والحسابات' },
        body: {
          en: 'You must meet applicable local requirements and each selected service’s age, account, location and usage requirements. A parent or guardian’s approval applies only where that service permits it; it does not override an age restriction. Use your own valid GitHub access token and provider credentials, or credentials you are expressly authorized to use. Do not share, borrow, sell or bypass credentials, eligibility checks, access controls, quotas or verification. A listed or experimentally available tool is not proof that you are eligible or signed in.',
          ar: 'يجب أن تستوفي المتطلبات المحلية ومتطلبات السن والحساب والموقع والاستخدام الخاصة بكل خدمة تختارها. تنطبق موافقة ولي الأمر فقط إذا سمحت الخدمة بذلك، ولا تلغي القيود العمرية. استخدم مفتاح وصول GitHub وبيانات اعتماد المزوّد الخاصة بك والصحيحة، أو ما لديك تصريح صريح باستخدامه. لا تشارك بيانات الاعتماد أو تستعرها أو تبيعها، ولا تتجاوز فحوص الأهلية أو ضوابط الوصول أو الحصص أو التحقق. إدراج أداة أو إتاحتها تجريبيًا لا يعني أنك مؤهل لها أو مسجّل الدخول إليها.',
        },
      },
      {
        title: { en: '3. GitHub Actions is for project development', ar: '3. GitHub Actions لتطوير المشروع' },
        body: {
          en: 'Use GitHub-hosted Actions runners only for permitted software development work associated with the selected repository, such as coding, building, testing, deployment or publication. Do not use them as a general VPS, unrelated compute/rendering farm, proxy, permanent server, remote desktop or remote desktop service. Do not circumvent timeouts, resource limits, billing or provider enforcement. Stop unneeded sessions and save work deliberately; the current workflow is time-limited and a runner can disconnect or be removed.',
          ar: 'استخدم بيئات GitHub Actions المستضافة من GitHub فقط لأعمال تطوير البرمجيات المسموح بها والمرتبطة بالمستودع المحدد، مثل البرمجة والبناء والاختبار والنشر. لا تستخدمها كخادم افتراضي عام أو مزرعة حوسبة أو تصيير لا تتعلق بالمشروع أو وسيط اتصال أو خادم دائم أو خدمة سطح مكتب بعيد. لا تتجاوز مدد التشغيل أو حدود الموارد أو الفواتير أو إجراءات إنفاذ قواعد المزوّد. أوقف الجلسات غير اللازمة واحفظ عملك عمدًا، فمدة سير العمل الحالي محدودة وقد ينقطع المزوّد أو تُزال البيئة.',
        },
      },
      {
        title: { en: '4. Authorized hosts and files', ar: '4. الأجهزة والملفات المصرّح بها' },
        body: {
          en: 'Access only repositories, files, systems and hosts that you own or are expressly allowed to use. Respect licenses, copyright, confidentiality and other people’s privacy. Do not use Agent Hub for unlawful access, credential theft, malware, phishing, spam or abuse. Any future desktop, WebRTC or file-manager feature is limited to an authorized, separately configured host; it is not permission to use GitHub Actions as remote desktop hosting. Upload only files you are authorized to place in the selected owner-authorized workspace.',
          ar: 'لا تصل إلا إلى المستودعات والملفات والأنظمة والأجهزة التي تملكها أو لديك تصريح صريح باستخدامها. احترم التراخيص وحقوق المؤلف والسرية وخصوصية الآخرين. يُحظر استخدام Agent Hub للوصول غير المشروع أو سرقة بيانات الاعتماد أو البرمجيات الضارة أو التصيد أو الرسائل المزعجة أو إساءة الاستخدام. أي ميزة مستقبلية لسطح المكتب أو WebRTC أو مدير الملفات تقتصر على جهاز مُصرّح به ومُعدّ بشكل منفصل، ولا تمنح إذنًا لاستخدام GitHub Actions كاستضافة لسطح مكتب بعيد. لا ترفع إلا الملفات التي يُسمح لك بوضعها في مساحة العمل المحددة والمصرّح بها من مالكها.',
        },
      },
      {
        title: { en: '5. Cost, limits and approval', ar: '5. التكلفة والحدود والموافقة' },
        body: {
          en: 'Agent Hub must not purchase a paid service or approve a charge without your explicit permission. It cannot guarantee free usage: your linked GitHub or model account may already be configured to bill for usage after its allowance, and commands you enter may incur charges. Review each provider’s plan, limits and billing settings before launching; set spending limits where offered. Agent Hub does not provide paid credits or waive provider charges.',
          ar: 'لا يجوز لـ Agent Hub شراء خدمة مدفوعة أو الموافقة على رسوم دون إذنك الصريح. لا يضمن التطبيق مجانية الاستخدام؛ قد يكون حساب GitHub أو حساب النماذج المرتبط مهيّأ مسبقًا للفوترة عند تجاوز الحصة، كما قد تترتب رسوم على الأوامر التي تدخلها. راجع خطة وحدود وإعدادات الفوترة لدى كل مزوّد قبل التشغيل، واضبط حدود الإنفاق إن كانت متاحة. لا يوفر التطبيق أرصدة مدفوعة ولا يعفيك من رسوم المزوّدين.',
        },
      },
      {
        title: { en: '6. Review agent actions and save work', ar: '6. راجع إجراءات الوكيل واحفظ العمل' },
        body: {
          en: 'Agents and shell commands can be incorrect, modify or delete files, run software and contact external services. Review commands, permissions and changes before approving them. The built-in reviewed push flow requires explicit approval and targets a dedicated session branch; commands you run yourself can have broader effects according to your credentials. Keep backups and do not paste secrets into prompts or logs. Ending or losing a runner can lose unsaved changes. Signing out is not a remote stop or deletion request.',
          ar: 'قد تُخطئ الوكلاء وأوامر الطرفية، وقد تعدّل الملفات أو تحذفها أو تشغّل البرامج أو تتصل بخدمات خارجية. راجع الأوامر والأذونات والتغييرات قبل الموافقة عليها. تتطلب آلية دفع التغييرات المراجَعة المدمجة موافقة صريحة وتستهدف فرعًا مخصصًا للجلسة؛ أما أوامرك المباشرة فقد يكون لها أثر أوسع وفق بيانات اعتمادك. احتفظ بنسخ احتياطية ولا تلصق الأسرار في المطالبات أو السجلات. قد تُفقد التغييرات غير المحفوظة عند انتهاء بيئة التشغيل أو فقدها. تسجيل الخروج لا يعني طلب إيقاف العمل أو حذفه عن بُعد.',
        },
      },
      {
        title: { en: '7. Experimental features and changes', ar: '7. الميزات التجريبية والتغييرات' },
        body: {
          en: 'Some listed providers and embedded IDE modes are experimental, require separate sign-in, or may not be available. A feature is usable only when its actual launch prerequisites are met. Desktop/WebRTC and file-manager screens are experimental and require a separately authorized host and valid short-lived grants; they are not enabled automatically. Review this notice again when functionality or providers change. The public-release operator details, dispute terms and applicable law must be finalized before this draft is adopted.',
          ar: 'بعض المزوّدين وأوضاع المحررات المدمجة المدرجة تجريبية أو تتطلب تسجيل دخول منفصلًا أو قد لا تتوافر. لا تكون الميزة قابلة للاستخدام إلا عند استيفاء متطلبات تشغيلها الفعلية. شاشات سطح المكتب وWebRTC ومدير الملفات تجريبية وتتطلب جهازًا مصرحًا به بشكل منفصل وتصاريح قصيرة الأجل وصالحة؛ ولا يتم تفعيلها تلقائيًا. راجع هذه الوثيقة عند تغيّر الوظائف أو المزوّدين. يجب استكمال بيانات مشغّل الإصدار العام وشروط النزاعات والقانون المطبق قبل اعتماد هذه المسودة.',
        },
      },
    ],
    links: [
      { title: { en: 'GitHub Terms of Service', ar: 'شروط خدمة GitHub' }, url: 'https://docs.github.com/en/site-policy/github-terms/github-terms-of-service' },
      { title: { en: 'GitHub Actions and additional product terms', ar: 'شروط GitHub Actions والمنتجات الإضافية' }, url: 'https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features' },
      { title: { en: 'GitHub Actions billing', ar: 'فوترة GitHub Actions' }, url: 'https://docs.github.com/en/billing/concepts/product-billing/github-actions' },
    ],
  },
  privacy: {
    title: { en: 'Privacy Policy', ar: 'سياسة الخصوصية' },
    subtitle: { en: 'Know where your data goes', ar: 'اعرف أين تذهب بياناتك' },
    summary: {
      en: 'Your credentials, code, commands and session data can pass through your device, GitHub, the configured gateway and the chosen provider. This disclosure explains the current flow and the limits of deletion.',
      ar: 'قد تمر بيانات اعتمادك وكودك وأوامرك وبيانات جلساتك عبر جهازك وGitHub والبوابة المحددة والمزوّد المختار. توضح هذه الوثيقة مسار البيانات الحالي وحدود الحذف.',
    },
    sections: [
      {
        title: { en: '1. On this device', ar: '1. على هذا الجهاز' },
        body: {
          en: 'The app stores your GitHub personal access token (PAT), verified GitHub profile and account/session identity credentials using the operating system’s secure storage. It also remembers the gateway address and language. The account-scoped local session history holds metadata such as repository, branch, label, session/run identifiers, chosen agent, timestamps and status. The current session record intentionally excludes task text and embedded web URLs from persistent metadata. Reviewed workspace notes and verified branch/commit references are saved in account-scoped device secure storage.',
          ar: 'يحفظ التطبيق رمز الوصول الشخصي إلى GitHub ‏(PAT) وملف GitHub الشخصي المتحقق منه وبيانات اعتماد الهوية والجلسات باستخدام التخزين الآمن لنظام التشغيل. ويتذكر أيضًا عنوان البوابة واللغة. يحتوي سجل الجلسات المحلي المرتبط بالحساب على بيانات وصفية مثل المستودع والفرع والاسم ومعرّفات الجلسة والتشغيل والوكيل المختار والأوقات والحالة. يستبعد سجل الجلسة الحالي نص المهمة وروابط الويب المضمنة من البيانات الوصفية المحفوظة. تُحفظ ملاحظات مساحة العمل المراجَعة ومراجع الفروع والإيداعات المتحققة في تخزين آمن مرتبط بالحساب على الجهاز.',
        },
      },
      {
        title: { en: '2. GitHub and the gateway', ar: '2. GitHub والبوابة' },
        body: {
          en: 'The mobile app sends your PAT to GitHub’s API to verify your account and perform repository/workflow operations you request. It also sends the PAT to the configured Agent Hub gateway for session creation and identity verification. The gateway uses a session-bound credential for subsequent terminal connection and a separate short-lived identity token for database access. The workflow checks out your selected repository/ref on the runner. GitHub may retain repository content, changes and workflow/run records under its own settings and policies. If you change the gateway address, that operator receives the corresponding authentication and session traffic. Use only a trusted HTTPS gateway; the app also permits local HTTP configurations, which should not carry real secrets over untrusted networks.',
          ar: 'يرسل التطبيق رمز PAT إلى واجهة GitHub للتحقق من حسابك وتنفيذ عمليات المستودع وسير العمل التي تطلبها. ويرسل الرمز أيضًا إلى بوابة Agent Hub المحددة لإنشاء الجلسة والتحقق من الهوية. تستخدم البوابة بيانات اعتماد مرتبطة بالجلسة للاتصال اللاحق بالطرفية، ورمز هوية منفصلًا قصير الأجل للوصول إلى قاعدة البيانات. يجلب سير العمل المستودع والمرجع المحددين إلى بيئة التشغيل. قد يحتفظ GitHub بمحتوى المستودع والتغييرات وسجلات سير العمل والتشغيل وفق إعداداته وسياساته. إذا غيّرت عنوان البوابة فسيتلقى المشغّل الجديد بيانات المصادقة وحركة الجلسة ذات الصلة. استخدم بوابة HTTPS موثوقة فقط؛ يسمح التطبيق أيضًا بإعدادات HTTP محلية، فلا تمرر أسرارًا حقيقية عبر شبكات غير موثوقة.',
        },
      },
      {
        title: { en: '3. Terminal traffic and Cloudflare', ar: '3. حركة الطرفية وCloudflare' },
        body: {
          en: 'The default service uses a Cloudflare Worker and session Durable Object to relay terminal input/output, status and eligible embedded preview requests between your mobile app and the runner. The relay can process the contents of this traffic; it is not end-to-end encrypted from the relay. The current gateway keeps a bounded in-memory terminal replay buffer (384 KiB), which can be lost on hibernation. It stores session/runner metadata and pending device-code data for reconnect; the device code is removed after successful or failed authentication or session end. With the trusted default HTTPS/WSS connection, transport is protected in transit; custom gateway settings can differ.',
          ar: 'تستخدم الخدمة الافتراضية Cloudflare Worker وDurable Object مرتبطًا بالجلسة لتوجيه مدخلات ومخرجات الطرفية والحالة وطلبات المعاينة المضمنة المؤهلة بين التطبيق وبيئة التشغيل. يمكن للوسيط معالجة محتوى هذه الحركة؛ فهي ليست مشفرة تشفيرًا طرفًا لطرف يحجب المحتوى عن الوسيط. تحتفظ البوابة الحالية بمخزن مؤقت محدود لإعادة بث الطرفية في الذاكرة (384 كيلوبايت ثنائية)، وقد يُفقد عند سكون الخدمة. وتحفظ بيانات الجلسة وبيئة التشغيل وبيانات رمز الجهاز المعلق للاستئناف؛ ويُزال رمز الجهاز بعد نجاح المصادقة أو فشلها أو انتهاء الجلسة. يحمي اتصال HTTPS/WSS الافتراضي الموثوق البيانات أثناء النقل، وقد تختلف إعدادات البوابة المخصصة.',
        },
      },
      {
        title: { en: '4. Supabase database and memory', ar: '4. قاعدة بيانات Supabase والذاكرة' },
        body: {
          en: 'When the identity service is available, the app uses a short-lived gateway-issued identity token and a public project key to access Supabase. It can store the verified GitHub account identifiers, session metadata/status, selected view, structured session events and user-entered knowledge items. The Memory tab can read account-authorized memory records and historical summaries. Session events may include error details. The current code disables new raw terminal-tail checkpoint writes and automatic restoration of old terminal summaries; earlier versions may still have historical records. Database access is designed to be account-scoped through row-level policies; it is not a guarantee against every security issue.',
          ar: 'عند توافر خدمة الهوية، يستخدم التطبيق رمز هوية قصير الأجل صادرًا عن البوابة ومفتاح مشروع عامًا للوصول إلى Supabase. يمكن أن تُحفظ معرّفات حساب GitHub المتحقق منه وبيانات الجلسة الوصفية وحالتها والعرض المختار والأحداث المنظمة وعناصر المعرفة التي يدخلها المستخدم. يمكن لتبويب الذاكرة قراءة سجلات الذاكرة والملخصات التاريخية المصرّح بها للحساب. قد تتضمن أحداث الجلسات تفاصيل الأخطاء. يعطّل الكود الحالي كتابة لقطات جديدة من ذيل نص الطرفية واستعادة الملخصات القديمة تلقائيًا؛ وقد تظل سجلات تاريخية من إصدارات أقدم. صُمم الوصول لقاعدة البيانات ليكون محدودًا بالحساب عبر سياسات على مستوى الصفوف، ولا يضمن منع كل ثغرة أمنية.',
        },
      },
      {
        title: { en: '5. Agents, files and clipboard', ar: '5. الوكلاء والملفات والحافظة' },
        body: {
          en: 'A coding agent runs on the selected workspace environment. It can read the files and prompts you give it within that environment and contact its own model or tool providers; those providers’ terms and privacy rules apply. Provider sign-in and API keys are separate from the Agent Hub GitHub connection. Authentication prompts or other secrets may appear in terminal traffic, so protect your credentials and do not paste unrelated secrets into it. Clipboard text is read or written when you request paste or copy. A future file-manager upload is intended to transfer the chosen file to your authorized host/workspace, not a default public file store; this feature is not active in 1.0.8.',
          ar: 'يعمل وكيل البرمجة في بيئة مساحة العمل المختارة. يمكنه قراءة الملفات والمطالبات التي تقدمها إليه داخل تلك البيئة والاتصال بمزوّدي النماذج أو الأدوات التابعين له؛ وتطبق شروطهم وسياسات خصوصيتهم. تسجيل دخول المزوّد ومفاتيح API منفصلان عن ربط GitHub في Agent Hub. قد تظهر مطالبات المصادقة أو أسرار أخرى في حركة الطرفية، لذا احمِ بيانات اعتمادك ولا تلصق فيها أسرارًا غير ذات صلة. تُقرأ نصوص الحافظة أو تُكتب عند طلب اللصق أو النسخ. يُقصد من رفع الملفات عبر مدير الملفات المستقبلي نقل الملف المختار إلى الجهاز أو مساحة العمل المصرّح بها، لا إلى مخزن عام افتراضي؛ وهذه الميزة غير مفعلة في 1.0.8.',
        },
      },
      {
        title: { en: '6. Planned desktop/WebRTC signaling', ar: '6. الإشارة المخططة لسطح المكتب وWebRTC' },
        body: {
          en: 'Desktop sharing, WebRTC and file-manager screens are experimental in 1.0.9. A separate Railway test signaling endpoint exists, but currently has no external ticket issuer; it cannot establish user sessions, and does not carry screen media, controls or files. If enabled, the operator must disclose the exact endpoints, connection identifiers and network metadata exchanged, whether direct or TURN/other relay is used, and where files/data travel before activation. Railway is not a current default terminal, video or file-storage service in this build. No GitHub-hosted remote desktop use is authorized.',
          ar: 'شاشات مشاركة سطح المكتب وWebRTC ومدير الملفات تجريبية في 1.0.9. توجد نقطة اتصال منفصلة لاختبار الإشارة على Railway، لكنها لا تملك حاليًا جهة خارجية لإصدار تصاريح الاتصال، فلا تنشئ جلسات للمستخدمين ولا تنقل صور الشاشة أو التحكم أو الملفات. إذا فُعّلت، فعلى المشغّل الإفصاح قبل التفعيل عن نقاط الاتصال ومعرّفات الاتصال وبيانات الشبكة المتبادلة، وهل يستخدم الاتصال المباشر أو TURN أو وسيطًا آخر، وأين تمر الملفات والبيانات. ليست Railway خدمة افتراضية حالية للطرفية أو الفيديو أو تخزين الملفات في هذا الإصدار. لا يمنح هذا تصريحًا بسطح مكتب بعيد مستضاف على GitHub.',
        },
      },
      {
        title: { en: '7. Retention, ending and deletion', ar: '7. الاحتفاظ والانتهاء والحذف' },
        body: {
          en: 'The gateway code has an eight-hour session lifetime and a runner-loss expiry check; the Actions workflow has a 345-minute job limit. On gateway closure or expiry, it clears its replay buffer and session storage except a small closure record to prevent reopening an ended session. These are application limits, not guarantees about provider backups, infrastructure logs or external copies. Sign-out locks local account data, removes current sign-in credentials and closes local connections, but does not stop or delete remote runs or remove all account-scoped files/session credentials. After a session is confirmed ended, the app can delete its local history record and session credential. This does not delete GitHub runs, commits, Supabase rows, provider history or reviewed local notes. No one-click full account or cloud-data deletion is verified in this build.',
          ar: 'يحدد كود البوابة عمرًا للجلسة قدره ثماني ساعات وفحص انتهاء عند فقد بيئة التشغيل؛ ويحدد سير GitHub Actions مهمة بحد أقصى 345 دقيقة. عند إغلاق البوابة للجلسة أو انتهائها، تمسح مخزن إعادة البث وتخزين الجلسة عدا سجل إغلاق صغير يمنع إعادة فتح جلسة منتهية. هذه حدود التطبيق وليست ضمانات لنسخ المزوّد الاحتياطية أو سجلات البنية التحتية أو النسخ الخارجية. يقفل تسجيل الخروج بيانات الحساب المحلية ويحذف بيانات تسجيل الدخول الحالية ويغلق الاتصالات المحلية، لكنه لا يوقف التشغيل البعيد أو يحذفه ولا يزيل جميع الملفات وبيانات الجلسة المرتبطة بالحساب. بعد التأكد من انتهاء الجلسة يمكن للتطبيق حذف سجلها المحلي وبيانات اعتمادها. لا يعني ذلك حذف سجلات تشغيل GitHub أو الإيداعات أو صفوف Supabase أو سجل المزوّد أو الملاحظات المحلية المراجَعة. لم يُتحقق من وجود حذف كامل للحساب أو البيانات السحابية بضغطة واحدة في هذا الإصدار.',
        },
      },
      {
        title: { en: '8. Your controls and questions', ar: '8. خيارات التحكم والاستفسارات' },
        body: {
          en: 'Stop a session and wait for confirmation; separately cancel a workflow in GitHub if needed. You can revoke your PAT in GitHub, remove provider credentials through the provider, and use applicable account, repository and provider privacy controls. Ask the project operator through the distribution channel for data access, correction or deletion questions. A dedicated verified privacy contact and complete cloud retention/deletion process must be supplied before public release. Data may be handled in locations where the infrastructure and agents operate; exact region and cross-border disclosures need operator review. No security or regulatory certification is claimed.',
          ar: 'أوقف الجلسة وانتظر التأكيد؛ ويمكنك إلغاء سير العمل عبر GitHub بشكل منفصل عند الحاجة. تستطيع إلغاء رمز PAT من GitHub وإزالة بيانات اعتماد المزوّد من خلاله واستخدام ضوابط الخصوصية المتاحة لحسابك ومستودعاتك ومزوّديك. وجّه أسئلة الوصول إلى البيانات أو تصحيحها أو حذفها إلى مشغّل المشروع عبر قناة التوزيع. يجب توفير جهة تواصل موثوقة مخصصة للخصوصية وإجراءات كاملة للاحتفاظ بالبيانات السحابية وحذفها قبل النشر العام. قد تُعالج البيانات في المواقع التي تعمل فيها البنية التحتية والوكلاء؛ وتحتاج تفاصيل المناطق ونقل البيانات عبر الحدود إلى مراجعة المشغّل. لا ندّعي شهادة أمنية أو امتثالًا تنظيميًا.',
        },
      },
    ],
    links: [
      { title: { en: 'GitHub Privacy Statement', ar: 'بيان خصوصية GitHub' }, url: 'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement' },
      { title: { en: 'Cloudflare Privacy Policy', ar: 'سياسة خصوصية Cloudflare' }, url: 'https://www.cloudflare.com/privacypolicy/' },
      { title: { en: 'Supabase Privacy Notice', ar: 'بيان خصوصية Supabase' }, url: 'https://supabase.com/privacy' },
    ],
  },
};
export function getLegalDocument(value: unknown): LegalDocumentId | null {
  return value === 'terms' || value === 'privacy' ? value : null;
}
