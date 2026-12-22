declare module '*/shared/portfolio.js' {
  import type { PortfolioItem, PortfolioValue, RiskResult, ScenarioRequest, ScenarioResult } from '@/api';
  type Rates = Record<string, number>;
  export function nativeCurrency(item: { type: string; symbol: string }): string;
  export function valuePortfolio(
    items: PortfolioItem[], prices: { price: number | null; currency: string }[], rates: Rates | null,
  ): PortfolioValue;
  export function analyzeRisk(items: PortfolioItem[], rates: Rates): RiskResult;
  export function runScenario(items: PortfolioItem[], scenarios: Required<ScenarioRequest['scenarios']>, rates: Rates): ScenarioResult;
}
declare module '*/shared/calendar.js' {
  import type { CalendarEvent } from '@/api';
  export function getCalendar(fetchJSON: (url: string) => Promise<unknown>): Promise<CalendarEvent[]>;
}
declare module '*/shared/macro-turkey.js' {
  import type { MacroTurkeyData } from '@/api';
  export function getTurkeyMacro(fetchJSON: (url: string) => Promise<unknown>): Promise<MacroTurkeyData>;
}
declare module '*/shared/symbols.js' {
  export const CRYPTO_ALIASES: Record<string, string>;
}
