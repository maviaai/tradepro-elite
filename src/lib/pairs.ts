export type MarketSource = "binance" | "coingecko" | "simulated";

export type Pair = {
  symbol: string;
  base: string;
  quote: "USDT";
  name: string;
  coingeckoId: string;
};

export const PAIRS: readonly Pair[] = [
  { symbol: "BTCUSDT", base: "BTC", quote: "USDT", name: "Bitcoin", coingeckoId: "bitcoin" },
  { symbol: "ETHUSDT", base: "ETH", quote: "USDT", name: "Ethereum", coingeckoId: "ethereum" },
  { symbol: "SOLUSDT", base: "SOL", quote: "USDT", name: "Solana", coingeckoId: "solana" },
  { symbol: "BNBUSDT", base: "BNB", quote: "USDT", name: "BNB", coingeckoId: "binancecoin" },
  { symbol: "XRPUSDT", base: "XRP", quote: "USDT", name: "XRP", coingeckoId: "ripple" },
  { symbol: "DOGEUSDT", base: "DOGE", quote: "USDT", name: "Dogecoin", coingeckoId: "dogecoin" },
  { symbol: "ADAUSDT", base: "ADA", quote: "USDT", name: "Cardano", coingeckoId: "cardano" },
  { symbol: "AVAXUSDT", base: "AVAX", quote: "USDT", name: "Avalanche", coingeckoId: "avalanche-2" },
  { symbol: "LINKUSDT", base: "LINK", quote: "USDT", name: "Chainlink", coingeckoId: "chainlink" },
  { symbol: "DOTUSDT", base: "DOT", quote: "USDT", name: "Polkadot", coingeckoId: "polkadot" },
  { symbol: "TONUSDT", base: "TON", quote: "USDT", name: "Toncoin", coingeckoId: "the-open-network" },
  { symbol: "LTCUSDT", base: "LTC", quote: "USDT", name: "Litecoin", coingeckoId: "litecoin" },
  { symbol: "SUIUSDT", base: "SUI", quote: "USDT", name: "Sui", coingeckoId: "sui" },
  { symbol: "NEARUSDT", base: "NEAR", quote: "USDT", name: "NEAR", coingeckoId: "near" },
] as const;

export const PAIR_MAP: Record<string, Pair> = Object.fromEntries(PAIRS.map((p) => [p.symbol, p]));

export const INTERVALS = ["1m", "5m", "15m", "1h", "4h", "1d", "1w"] as const;
export type Interval = (typeof INTERVALS)[number];

export function getPair(symbol: string): Pair | null {
  return PAIR_MAP[symbol.toUpperCase()] ?? null;
}

export type Ticker = {
  symbol: string;
  base: string;
  quote: string;
  name: string;
  price: number;
  changePct: number;
  high: number;
  low: number;
  volume: number;
  marketCap: number | null;
  marketCapIllustrative: boolean;
  enabled: boolean;
};

export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type BookLevel = { price: number; size: number };

export type PublicTrade = {
  price: number;
  quantity: number;
  time: number;
  side: "buy" | "sell";
};

export type MarketPayload = {
  source: MarketSource;
  note: string;
  updatedAt: string;
  tickers: Ticker[];
};

export const FEE_RATE = 0.001;
export const PAPER_SEED_USDT = 100_000;
export const MIN_NOTIONAL = 5;
