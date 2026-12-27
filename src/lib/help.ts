export const HELP = [
  {
    id: "quotes",
    title: "Where the prices come from",
    category: "Markets",
    body: "The board shows quotes the desk could publish from its feeds. If a bid or a volume is missing, the cell says so. Nothing on the board is typed in to look live.",
  },
  {
    id: "chart",
    title: "Open a chart",
    category: "Charts",
    body: "Use Chart in the navigation, or search a symbol and open it. Timeframes and chart type sit above the candles. Drawings stay in this browser. A saved layout and a named template stay on the account.",
  },
  {
    id: "paper",
    title: "Paper orders",
    category: "Account",
    body: "Buy and sell on the chart ticket use virtual funds. A fill is recorded on your account only. It is not sent to a broker.",
  },
  {
    id: "alerts",
    title: "Price alerts",
    category: "Account",
    body: "An alert is checked when the desk next reads quotes. It does not run while the server is closed, and no email is sent.",
  },
  {
    id: "sign-in",
    title: "Sign in and recovery",
    category: "Account",
    body: "You can sign in with email or username. Password recovery shows a code on the forgot-password page because this deployment has no mail server. The authenticator, if you turn it on, is asked again on a new browser.",
  },
  {
    id: "language",
    title: "Language",
    category: "Preferences",
    body: "Navigation, the welcome screen, and the opening lines follow the language in Preferences. Charts, tickets, and market tables stay in English so numbers and labels do not get mistranslated. Urdu and Arabic switch the page direction.",
  },
] as const;
