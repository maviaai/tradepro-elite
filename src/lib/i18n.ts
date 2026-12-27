export const LOCALES = [
  { id: "en", label: "English", dir: "ltr" },
  { id: "ur", label: "اردو", dir: "rtl" },
  { id: "ar", label: "العربية", dir: "rtl" },
  { id: "es", label: "Español", dir: "ltr" },
  { id: "fr", label: "Français", dir: "ltr" },
  { id: "de", label: "Deutsch", dir: "ltr" },
  { id: "zh", label: "中文", dir: "ltr" },
] as const;

export type LocaleId = (typeof LOCALES)[number]["id"];

const en = {
  board: "Board",
  workspace: "Workspace",
  account: "Account",
  watchlist: "Watchlist",
  markets: "All markets",
  screener: "Screener",
  scanner: "Scanner",
  forex: "Forex",
  gold: "Gold",
  silver: "Silver",
  metals: "Metals",
  chart: "Chart",
  analysis: "Analysis",
  intelligence: "Intelligence",
  timeframes: "Timeframes",
  lab: "Lab",
  report: "Report",
  community: "Community",
  alerts: "Alerts",
  ideas: "Ideas",
  calendar: "Calendar",
  news: "News",
  calculators: "Calculators",
  journal: "Journal",
  blotter: "Blotter",
  holdings: "Holdings",
  funds: "Funds",
  inbox: "Inbox",
  profile: "Profile",
  help: "Help",
  preferences: "Preferences",
  signIn: "Sign in",
  createAccount: "Create account",
  browse: "Browse the public board",
  forgot: "Forgot password",
  privacy: "Privacy",
  terms: "Terms",
  welcomeTitle: "Forex, gold, and silver.",
  welcomeBody: "A private paper book with published quotes. Create an account to keep positions, or read the board without one.",
  bootTitle: "TradePro Elite",
  bootLead: "The desk is opening.",
  continue: "Continue",
  skip: "Skip",
};

type Key = keyof typeof en;

const TABLES: Record<LocaleId, Record<Key, string>> = {
  en,
  ur: { ...en, board: "بورڈ", workspace: "میز", account: "اکاؤنٹ", watchlist: "واچ لسٹ", markets: "تمام مارکیٹ", forex: "فاریکس", gold: "سونا", silver: "چاندی", chart: "چارٹ", help: "مدد", preferences: "ترجیحات", signIn: "سائن ان", createAccount: "اکاؤنٹ بنائیں", browse: "عوامی بورڈ دیکھیں", forgot: "پاس ورڈ بھول گئے", privacy: "رازداری", terms: "شرائط", welcomeTitle: "فاریکس، سونا، اور چاندی۔", welcomeBody: "شائع شدہ قیمتوں کے ساتھ ایک نجی پیپر بک۔", bootLead: "میز کھل رہی ہے۔", continue: "آگے", skip: "چھوڑیں" },
  ar: { ...en, board: "اللوحة", workspace: "مساحة العمل", account: "الحساب", watchlist: "قائمة المتابعة", markets: "كل الأسواق", forex: "الفوركس", gold: "الذهب", silver: "الفضة", chart: "الرسم", help: "المساعدة", preferences: "التفضيلات", signIn: "دخول", createAccount: "إنشاء حساب", browse: "تصفح اللوحة العامة", forgot: "نسيت كلمة المرور", privacy: "الخصوصية", terms: "الشروط", welcomeTitle: "فوركس، وذهب، وفضة.", welcomeBody: "دفتر ورقي خاص مع أسعار منشورة.", bootLead: "المكتب يُفتح.", continue: "متابعة", skip: "تخطي" },
  es: { ...en, board: "Tablero", workspace: "Espacio", account: "Cuenta", watchlist: "Lista", markets: "Mercados", forex: "Forex", gold: "Oro", silver: "Plata", chart: "Gráfico", help: "Ayuda", preferences: "Preferencias", signIn: "Entrar", createAccount: "Crear cuenta", browse: "Ver el tablero público", forgot: "Olvidé la contraseña", privacy: "Privacidad", terms: "Términos", welcomeTitle: "Forex, oro y plata.", welcomeBody: "Un libro de papel privado con cotizaciones publicadas.", bootLead: "La mesa se está abriendo.", continue: "Continuar", skip: "Omitir" },
  fr: { ...en, board: "Tableau", workspace: "Espace", account: "Compte", watchlist: "Liste", markets: "Marchés", forex: "Forex", gold: "Or", silver: "Argent", chart: "Graphique", help: "Aide", preferences: "Préférences", signIn: "Connexion", createAccount: "Créer un compte", browse: "Voir le tableau public", forgot: "Mot de passe oublié", privacy: "Confidentialité", terms: "Conditions", welcomeTitle: "Forex, or et argent.", welcomeBody: "Un carnet papier privé, avec des cours publiés.", bootLead: "Le bureau s’ouvre.", continue: "Continuer", skip: "Passer" },
  de: { ...en, board: "Tafel", workspace: "Arbeitsplatz", account: "Konto", watchlist: "Liste", markets: "Märkte", forex: "Devisen", gold: "Gold", silver: "Silber", chart: "Chart", help: "Hilfe", preferences: "Einstellungen", signIn: "Anmelden", createAccount: "Konto erstellen", browse: "Öffentliche Tafel ansehen", forgot: "Passwort vergessen", privacy: "Datenschutz", terms: "Bedingungen", welcomeTitle: "Devisen, Gold und Silber.", welcomeBody: "Ein privates Papierbuch mit veröffentlichten Kursen.", bootLead: "Der Schreibtisch öffnet sich.", continue: "Weiter", skip: "Überspringen" },
  zh: { ...en, board: "看板", workspace: "工作区", account: "账户", watchlist: "自选", markets: "全部市场", forex: "外汇", gold: "黄金", silver: "白银", chart: "图表", help: "帮助", preferences: "偏好", signIn: "登录", createAccount: "创建账户", browse: "查看公开看板", forgot: "忘记密码", privacy: "隐私", terms: "条款", welcomeTitle: "外汇、黄金与白银。", welcomeBody: "使用已发布报价的私人模拟账户。", bootLead: "正在打开交易台。", continue: "继续", skip: "跳过" },
};

const BY_ENGLISH: Record<string, Key> = {
  Board: "board", Workspace: "workspace", Account: "account", Watchlist: "watchlist", "All markets": "markets", Screener: "screener", Scanner: "scanner", Forex: "forex", Gold: "gold", Silver: "silver", Metals: "metals", Chart: "chart", Analysis: "analysis", Intelligence: "intelligence", Timeframes: "timeframes", Lab: "lab", Report: "report", Community: "community", Alerts: "alerts", Ideas: "ideas", Calendar: "calendar", News: "news", Calculators: "calculators", Journal: "journal", Blotter: "blotter", Holdings: "holdings", Funds: "funds", Inbox: "inbox", Profile: "profile", Help: "help", Preferences: "preferences",
};

export function isLocale(value: string): value is LocaleId {
  return LOCALES.some((item) => item.id === value);
}

export function t(locale: string, key: Key): string {
  const table = isLocale(locale) ? TABLES[locale] : TABLES.en;
  return table[key] ?? TABLES.en[key];
}

export function navLabel(locale: string, english: string): string {
  const key = BY_ENGLISH[english];
  return key ? t(locale, key) : english;
}

export function localeDir(locale: string): "rtl" | "ltr" {
  return LOCALES.find((item) => item.id === locale)?.dir ?? "ltr";
}
