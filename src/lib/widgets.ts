export const WIDGETS = [
  { id: "markets", title: "Market overview", href: "/markets", text: "Published quotes across forex, metals, indices, and crypto." },
  { id: "charts", title: "Live charts", href: "/trade/XAUUSD", text: "Candles from the published history, with the timeframes this feed supports." },
  { id: "watchlist", title: "Watchlist", href: "/watchlist", text: "Named lists stored on your account. Another user cannot open them." },
  { id: "portfolio", title: "My portfolio", href: "/holdings", text: "Holdings you type in yourself. Separate from the paper book." },
  { id: "analysis", title: "Technical analysis", href: "/analysis", text: "Rule reads from the candle window. Not a forecast." },
  { id: "indicators", title: "Indicators", href: "/trade/EURUSD", text: "SMA, EMA, RSI, MACD, and the rest live on the chart." },
  { id: "drawings", title: "Drawing tools", href: "/trade/EURUSD", text: "Trend, Fibonacci, channel, and text stay with the chart." },
  { id: "alerts", title: "Price alerts", href: "/alerts", text: "Levels checked when the desk reads quotes. Not a push service." },
  { id: "journal", title: "Trading journal", href: "/journal", text: "Notes on your own closed paper trades." },
  { id: "calendar", title: "Economic calendar", href: "/calendar", text: "Published event times, with the source named on the page." },
  { id: "news", title: "Market news", href: "/news", text: "Headlines from the feeds this desk actually fetches." },
  { id: "layouts", title: "Saved charts", href: "/trade/XAUUSD", text: "Save symbol, timeframe, and pane count on the account from the chart." },
  { id: "ideas", title: "Trading ideas", href: "/ideas", text: "Your own notes. This desk does not publish other people's ideas." },
  { id: "screener", title: "Market screener", href: "/screener", text: "Filter the published board by move, class, and session range." },
  { id: "account", title: "My account", href: "/dashboard", text: "Paper balance, margin, and closed P&L for this login only." },
  { id: "settings", title: "Settings", href: "/profile", text: "Name, password, sessions, and theme." },
] as const;

export type WidgetId = (typeof WIDGETS)[number]["id"];
