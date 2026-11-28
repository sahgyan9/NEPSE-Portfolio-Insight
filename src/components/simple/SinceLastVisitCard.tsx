import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownRight, ArrowUpRight, CalendarClock, Check, Clock, Newspaper, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n";
import { fmtDate, fmtMoney, fmtPercent } from "@/i18n/format";
import type { LivePortfolioSummary, LiveStockHolding } from "@/types";
import {
  getTransactions,
  getVisitCheckpoint,
  saveVisitCheckpoint,
  type DBTransaction,
  type VisitCheckpoint,
} from "@/services/portfolioDb";
import { useNewsEvents } from "@/services/newsEventsApi";
import { cn } from "@/lib/utils";

interface Props {
  holdings: LiveStockHolding[];
  summary: LivePortfolioSummary;
  loading?: boolean;
  isPreview?: boolean;
}

const buildCheckpoint = (
  holdings: LiveStockHolding[],
  summary: LivePortfolioSummary,
  seenEventIds: string[],
): VisitCheckpoint => {
  const map: VisitCheckpoint["holdings"] = {};
  for (const h of holdings) {
    map[h.scrip] = {
      quantity: h.quantity,
      currentPrice: h.currentPrice,
      currentValue: h.currentValue,
    };
  }
  return {
    timestamp: new Date().toISOString(),
    totalValue: Math.round(summary.currentValue * 100) / 100,
    totalInvested: Math.round(summary.totalInvested * 100) / 100,
    holdingsCount: holdings.length,
    holdings: map,
    seenEventIds,
  };
};

/**
 * Compares the current portfolio against the last saved visit checkpoint in db/portfolio.json.
 * Separates market price moves from recorded buys/sells, highlights the biggest mover,
 * and surfaces new corporate notices or upcoming book closures since the last visit.
 */
export const SinceLastVisitCard = ({ holdings, summary, loading, isPreview }: Props) => {
  const { t } = useT();
  const [checkpoint, setCheckpoint] = useState<VisitCheckpoint | null>(null);
  const [transactions, setTransactions] = useState<DBTransaction[]>([]);
  const [acknowledged, setAcknowledged] = useState(false);
  const [saving, setSaving] = useState(false);
  const initializedRef = useRef(false);

  const symbols = useMemo(() => holdings.map((h) => h.scrip).sort(), [holdings]);
  const { data: newsData } = useNewsEvents(symbols, symbols.length > 0 && !isPreview);

  const allEventIds = useMemo(() => {
    const ids = new Set<string>();
    for (const ev of newsData?.events ?? []) ids.add(`${ev.id}-${ev.symbol}`);
    for (const ev of newsData?.upcoming ?? []) ids.add(`${ev.symbol}-${ev.action_kind}-${ev.action_date}`);
    return Array.from(ids);
  }, [newsData]);

  useEffect(() => {
    if (loading || isPreview || holdings.length === 0 || initializedRef.current) return;
    initializedRef.current = true;

    let cancelled = false;
    (async () => {
      try {
        const [cp, txns] = await Promise.all([
          getVisitCheckpoint(),
          getTransactions("1m").catch(() => [] as DBTransaction[]),
        ]);
        if (cancelled) return;
        setTransactions(txns);
        if (!cp) {
          // First visit with checkpoint support: save baseline silently without showing a diff.
          await saveVisitCheckpoint(buildCheckpoint(holdings, summary, allEventIds)).catch(() => {});
          return;
        }
        setCheckpoint(cp);
      } catch {
        // Non-critical card; ignore if server is momentarily unavailable.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loading, isPreview, holdings, summary, allEventIds]);

  const diff = useMemo(() => {
    if (!checkpoint) return null;

    const totalDelta = summary.currentValue - checkpoint.totalValue;
    const investedDelta = summary.totalInvested - checkpoint.totalInvested;
    const marketDelta = totalDelta - investedDelta;

    const cpDate = checkpoint.timestamp.slice(0, 10);
    const recentTxns = transactions.filter((tx) => (tx.date || "").slice(0, 10) >= cpDate);

    // Find biggest % price move among holdings that existed in the previous checkpoint
    let topMover: { symbol: string; pct: number } | null = null;
    for (const h of holdings) {
      const prev = checkpoint.holdings?.[h.scrip];
      if (!prev || prev.currentPrice <= 0 || h.currentPrice <= 0) continue;
      const pct = ((h.currentPrice - prev.currentPrice) / prev.currentPrice) * 100;
      if (Math.abs(pct) >= 2 && (!topMover || Math.abs(pct) > Math.abs(topMover.pct))) {
        topMover = { symbol: h.scrip, pct };
      }
    }

    const seenSet = new Set(checkpoint.seenEventIds ?? []);
    const newEventsCount = (newsData?.events ?? []).filter((ev) => !seenSet.has(`${ev.id}-${ev.symbol}`)).length;
    const upcomingCount = (newsData?.upcoming ?? []).length;

    const hasMeaningfulChange =
      Math.abs(totalDelta) >= 100 ||
      Math.abs(investedDelta) >= 100 ||
      recentTxns.length > 0 ||
      topMover !== null ||
      newEventsCount > 0 ||
      upcomingCount > 0;

    return {
      totalDelta,
      investedDelta,
      marketDelta,
      recentTxnsCount: recentTxns.length,
      topMover,
      newEventsCount,
      upcomingCount,
      hasMeaningfulChange,
    };
  }, [checkpoint, summary, holdings, transactions, newsData]);

  const handleAcknowledge = async () => {
    setSaving(true);
    try {
      await saveVisitCheckpoint(buildCheckpoint(holdings, summary, allEventIds));
      setAcknowledged(true);
    } catch {
      setAcknowledged(true);
    } finally {
      setSaving(false);
    }
  };

  if (isPreview || acknowledged || !checkpoint || !diff) return null;

  const sinceDate = fmtDate(checkpoint.timestamp.slice(0, 10));
  const valueUp = diff.totalDelta >= 0;
  const ValueIcon = valueUp ? ArrowUpRight : ArrowDownRight;

  return (
    <section
      aria-label={t("simple.sinceTitle")}
      className="surface space-y-3 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-foreground">
            {t("simple.sinceTitle")} <span className="font-normal text-muted-foreground">({sinceDate})</span>
          </h2>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleAcknowledge}
          disabled={saving}
          className="h-8 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground"
        >
          {saving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Check className="h-3.5 w-3.5" aria-hidden="true" />}
          {t("simple.sinceCaughtUp")}
        </Button>
      </div>

      {!diff.hasMeaningfulChange ? (
        <p className="text-sm leading-relaxed text-muted-foreground">{t("simple.sinceQuiet")}</p>
      ) : (
        <ul className="space-y-2 text-sm leading-relaxed">
          {Math.abs(diff.totalDelta) >= 100 && (
            <li className="flex items-start gap-2">
              <ValueIcon
                className={cn("mt-0.5 h-4 w-4 shrink-0", valueUp ? "text-success" : "text-destructive")}
                aria-hidden="true"
              />
              <span>
                {t(valueUp ? "simple.sinceValueUp" : "simple.sinceValueDown", {
                  amount: fmtMoney(Math.abs(diff.totalDelta)),
                })}
                {Math.abs(diff.investedDelta) >= 100 && (
                  <span className="text-muted-foreground">
                    {" "}
                    {t("simple.sinceSplitNote", {
                      market: `${diff.marketDelta >= 0 ? "+" : "-"}${fmtMoney(Math.abs(diff.marketDelta))}`,
                      added: `${diff.investedDelta >= 0 ? "+" : "-"}${fmtMoney(Math.abs(diff.investedDelta))}`,
                    })}
                  </span>
                )}
              </span>
            </li>
          )}

          {diff.topMover && (
            <li className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
              <span>
                {t(diff.topMover.pct >= 0 ? "simple.sinceMoverUp" : "simple.sinceMoverDown", {
                  symbol: diff.topMover.symbol,
                  percent: fmtPercent(Math.abs(diff.topMover.pct), 1, false),
                })}{" "}
                <Link to={`/quarterly?symbol=${diff.topMover.symbol}`} className="font-medium text-primary hover:underline">
                  {t("simple.sinceInspect")}
                </Link>
              </span>
            </li>
          )}

          {diff.recentTxnsCount > 0 && (
            <li className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
              <span>{t("simple.sinceTxns", { count: diff.recentTxnsCount })}</span>
            </li>
          )}

          {diff.newEventsCount > 0 && (
            <li className="flex items-start gap-2">
              <Newspaper className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{t("simple.sinceNotices", { count: diff.newEventsCount })}</span>
            </li>
          )}

          {diff.upcomingCount > 0 && (
            <li className="flex items-start gap-2">
              <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
              <span>
                {t("simple.sinceUpcoming", { count: diff.upcomingCount })}{" "}
                <Link to="/dividends" className="font-medium text-primary hover:underline">
                  {t("nav.dividends")}
                </Link>
              </span>
            </li>
          )}
        </ul>
      )}
    </section>
  );
};
