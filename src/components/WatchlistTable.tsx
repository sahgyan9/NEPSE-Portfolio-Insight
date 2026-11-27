import { useState, useEffect, useMemo } from "react";
import { AlertTriangle, ArrowUpDown, Info, Loader2, Plus, RefreshCw, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { TableCell, TableHead, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fetchMultipleFundamentals, MerolaganiFundamentals } from "@/services/merolaganiApi";
import { StockSymbolLink } from "@/components/StockSymbolLink";
import { BackfilledRatioBadge } from "@/components/BackfilledRatioBadge";
import { toast } from "@/hooks/use-toast";
import { getCachedStockData } from "@/services/sharebazaarApi";
import { computeLivePbRatio, computeLivePeRatio } from "@/lib/finance";
import { Link } from "react-router-dom";

interface WatchlistEntry {
  symbol: string;
  company: string;
  dateAdded: string;
}

// A price is only meaningful if somebody actually traded at it recently. NEPSE
// has many thinly-traded names whose "last price" is months old and often set by
// a single-share trade -- their P/E and P/B are arithmetically correct and
// economically meaningless, and they sweep any cheapness screen. 5 calendar days
// ~= one full NEPSE trading week (Sun-Thu), which also absorbs viewing the table
// on a Friday or Saturday. Kept in sync with STALE_PRICE_DAYS in
// tools/archive_fundamentals.py.
const STALE_PRICE_DAYS = 5;

/** Days between the last actual trade and today, or null if unknown. */
const daysSinceTrade = (lastTradeDate?: string | null): number | null => {
  if (!lastTradeDate) return null;
  const then = Date.parse(`${lastTradeDate}T00:00:00Z`);
  if (Number.isNaN(then)) return null;
  const today = new Date();
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((now - then) / 86_400_000);
};

/**
 * Amber "Stale" chip shown beside the LTP when the last actual trade is older
 * than STALE_PRICE_DAYS. Renders nothing for normally-traded stocks, so the
 * table stays quiet and the badge means something when it does appear.
 */
const StalePriceBadge = ({ fundamentals }: { fundamentals?: MerolaganiFundamentals | null }) => {
  const days = daysSinceTrade(fundamentals?.lastTradeDate);
  if (days === null || days <= STALE_PRICE_DAYS) return null;

  const volume = fundamentals?.tradeVolume;
  const turnover = fundamentals?.tradeTurnover;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge
          variant="outline"
          className="h-5 gap-1 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] font-medium text-amber-600 dark:text-amber-400"
        >
          <AlertTriangle className="h-3 w-3" />
          Stale
        </Badge>
      </TooltipTrigger>
      <TooltipContent className="max-w-[260px]">
        <p className="font-medium">Last traded {days} days ago ({fundamentals?.lastTradeDate})</p>
        {volume != null && (
          <p className="text-xs text-muted-foreground mt-1">
            {volume.toLocaleString("en-NP")} share{volume === 1 ? "" : "s"} changed hands
            {turnover != null && ` \u2014 Rs. ${turnover.toLocaleString("en-NP", { maximumFractionDigits: 0 })} turnover`}
          </p>
        )}
        <p className="text-xs text-muted-foreground mt-1">
          P/E and P/B are computed from this price, so treat them as indicative only.
        </p>
      </TooltipContent>
    </Tooltip>
  );
};

interface EnhancedWatchlistEntry extends WatchlistEntry {
  fundamentals?: MerolaganiFundamentals | null;
  ltp?: number;
  isLoading: boolean;
}

export const WatchlistTable = () => {
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);
  const [enhancedWatchlist, setEnhancedWatchlist] = useState<EnhancedWatchlistEntry[]>([]);
  const [isLoadingDB, setIsLoadingDB] = useState(true);
  const [newSymbol, setNewSymbol] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Fetch watchlist from DB
  const fetchWatchlist = async () => {
    try {
      setIsLoadingDB(true);
      const url = import.meta.env.DEV
        ? '/api/portfolio-db/api/watchlist'
        : 'http://localhost:5001/api/watchlist';
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setWatchlist(data.watchlist || []);
      }
    } catch (e) {
      console.error("Failed to load watchlist", e);
    } finally {
      setIsLoadingDB(false);
    }
  };

  useEffect(() => {
    fetchWatchlist();
  }, []);

  // Fetch fundamentals for watchlist symbols
  useEffect(() => {
    const fetchFundamentals = async () => {
      if (watchlist.length === 0) {
        setEnhancedWatchlist([]);
        return;
      }
      
      setEnhancedWatchlist(watchlist.map(w => ({ ...w, isLoading: true })));
      
      try {
        const symbols = watchlist.map(w => w.symbol);
        const fundamentalsMap = await fetchMultipleFundamentals(symbols, true);
        const ltpMap = await getCachedStockData(symbols);
        
        setEnhancedWatchlist(watchlist.map(w => ({
          ...w,
          fundamentals: fundamentalsMap.get(w.symbol) || null,
          ltp: ltpMap.get(w.symbol)?.ltp,
          isLoading: false
        })));
      } catch (e) {
        console.error("Failed to fetch fundamentals for watchlist", e);
        setEnhancedWatchlist(watchlist.map(w => ({ ...w, isLoading: false })));
      }
    };
    
    fetchFundamentals();
  }, [watchlist]);

  // Re-scrape fundamentals for watchlist symbols (direct NepseAlpha fetch,
  // no API key) then reload the table.
  const handleRefreshFundamentals = async () => {
    if (watchlist.length === 0 || isRefreshing) return;
    setIsRefreshing(true);
    try {
      const url = import.meta.env.DEV
        ? '/api/portfolio-db/api/fundamentals/refresh'
        : 'http://localhost:5001/api/fundamentals/refresh';
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbols: watchlist.map(w => w.symbol) })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        toast({ title: "Refreshed", description: "Watchlist fundamentals updated from NepseAlpha." });
        await fetchWatchlist(); // retriggers the fundamentals fetch effect
      } else if (res.ok && data.partial) {
        toast({
          title: "Partially refreshed",
          description: `Updated most symbols; failed: ${(data.failed_symbols || []).join(", ") || "unknown"}. NepseAlpha may be rate-limiting — try again in a minute.`,
        });
        await fetchWatchlist(); // still show what succeeded
      } else {
        toast({
          title: "Refresh failed",
          description: data.error
            || (data.failed_symbols?.length ? `Failed: ${data.failed_symbols.join(", ")}. NepseAlpha may be rate-limiting — try again in a minute.` : "Could not refresh fundamentals. Is the database server running?"),
          variant: "destructive"
        });
      }
    } catch (e) {
      toast({ title: "Refresh failed", description: "Could not reach the database server.", variant: "destructive" });
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleAddSymbol = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSymbol.trim()) return;
    
    const symbol = newSymbol.trim().toUpperCase();
    setIsAdding(true);
    
    try {
      const url = import.meta.env.DEV
        ? '/api/portfolio-db/api/watchlist/add'
        : 'http://localhost:5001/api/watchlist/add';
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol })
      });
      
      if (res.ok) {
        const data = await res.json();
        if (data.action === "exists") {
          toast({ title: "Already exists", description: `${symbol} is already in your watchlist.` });
        } else {
          toast({ title: "Added", description: `${symbol} added to watchlist.` });
          setWatchlist(data.watchlist);
          setNewSymbol("");
        }
      }
    } catch (e) {
      toast({ title: "Error", description: "Could not add to watchlist.", variant: "destructive" });
    } finally {
      setIsAdding(false);
    }
  };

  const handleRemoveSymbol = async (symbol: string) => {
    try {
      const url = import.meta.env.DEV
        ? `/api/portfolio-db/api/watchlist?symbol=${symbol}`
        : `http://localhost:5001/api/watchlist?symbol=${symbol}`;
      const res = await fetch(url, {
        method: "DELETE"
      });
      
      if (res.ok) {
        const data = await res.json();
        toast({ title: "Removed", description: `${symbol} removed from watchlist.` });
        setWatchlist(data.watchlist);
      }
    } catch (e) {
      toast({ title: "Error", description: "Could not remove from watchlist.", variant: "destructive" });
    }
  };

  const formatCurrency = (value?: number | null) => {
    if (value === undefined || value === null) return "N/A";
    return `Rs. ${value.toLocaleString("en-NP", { maximumFractionDigits: 2 })}`;
  };

  return (
    <div className="glass-card overflow-hidden opacity-0 animate-fade-in mt-6" style={{ animationDelay: "700ms" }}>
      <div className="p-4 border-b border-border flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h3 className="text-lg font-semibold flex items-center gap-2">
          Watchlist
          <Badge variant="secondary" className="font-mono">
            {watchlist.length} tracking
          </Badge>
          {isLoadingDB && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        </h3>
        
        <div className="flex gap-2 w-full sm:w-auto items-center">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRefreshFundamentals}
                disabled={isRefreshing || watchlist.length === 0}
                className="shrink-0 h-9"
              >
                <RefreshCw className={cn("h-4 w-4", isRefreshing && "animate-spin")} />
                <span className="hidden sm:inline ml-1">{isRefreshing ? "Refreshing..." : "Refresh"}</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Re-fetch EPS, Book Value, P/E, P/B for all watchlist symbols</TooltipContent>
          </Tooltip>
          <form onSubmit={handleAddSymbol} className="flex gap-2 w-full sm:w-auto">
            <Input
              placeholder="Symbol (e.g. NICA)"
              value={newSymbol}
              onChange={e => setNewSymbol(e.target.value)}
              className="w-full sm:w-48 h-9 text-transform-uppercase"
              maxLength={10}
            />
            <Button type="submit" size="sm" disabled={isAdding || !newSymbol.trim()} className="shrink-0 h-9">
              {isAdding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4 mr-1" />}
              Add
            </Button>
          </form>
        </div>
      </div>
      
      <div className="max-h-[500px] overflow-auto scrollbar-thin relative">
        <table className="w-full caption-bottom text-sm">
          <thead className="sticky top-0 bg-card z-10 shadow-sm [&_tr]:border-b">
            <tr className="border-b transition-colors bg-card">
              <TableHead className="w-12 text-slate-400">#</TableHead>
              <TableHead className="text-primary font-semibold">Symbol</TableHead>
              <TableHead className="hidden lg:table-cell text-muted-foreground font-semibold">Company</TableHead>
              <TableHead className="text-violet-500 font-semibold">LTP</TableHead>
              <TableHead className="text-teal-500 font-semibold">EPS</TableHead>
              <TableHead className="text-pink-500 font-semibold">Book Val</TableHead>
              <TableHead className="text-orange-500 font-semibold">P/B</TableHead>
              <TableHead className="text-blue-500 font-semibold hidden md:table-cell">P/E</TableHead>
              <TableHead className="w-12 text-right"></TableHead>
            </tr>
          </thead>
          <tbody className="[&_tr:last-child]:border-0">
            {enhancedWatchlist.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center h-24 text-muted-foreground">
                  Your watchlist is empty. Add a symbol above to start tracking.
                </TableCell>
              </TableRow>
            ) : (
              enhancedWatchlist.map((item, index) => {
                const ltp = item.ltp ?? item.fundamentals?.lastTradedPrice ?? null;
                const livePb = computeLivePbRatio(ltp, item.fundamentals?.bookValue);
                const livePe = computeLivePeRatio(ltp, item.fundamentals?.eps);
                const pbRatio = livePb ?? item.fundamentals?.pbRatio ?? null;
                const peRatio = livePe ?? item.fundamentals?.peRatio ?? null;
                const pbIsBackfilled = livePb === null && pbRatio !== null && (item.fundamentals?.pbRatioIsBackfilled ?? !item.fundamentals?.isLiveData);
                const peIsBackfilled = livePe === null && peRatio !== null && (item.fundamentals?.peRatioIsBackfilled ?? !item.fundamentals?.isLiveData);

                return (
                <TableRow key={item.symbol} className="table-row-hover">
                  <TableCell className="font-mono text-slate-400">{index + 1}</TableCell>
                  <TableCell>
                    <StockSymbolLink symbol={item.symbol} className="font-semibold text-primary" />
                  </TableCell>
                  <TableCell className="hidden lg:table-cell text-sm max-w-[200px] truncate">
                    <Link
                      to={`/quarterly?symbol=${item.symbol}`}
                      className={cn(
                        "text-muted-foreground",
                        "border-b border-dashed border-muted-foreground/45 hover:border-solid hover:border-primary hover:text-primary transition-all cursor-pointer inline-block max-w-full"
                      )}
                    >
                      {item.company}
                    </Link>
                  </TableCell>
                  <TableCell className="font-mono text-violet-500 font-medium">
                    {item.isLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        {formatCurrency(ltp)}
                        <StalePriceBadge fundamentals={item.fundamentals} />
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-teal-500">
                    {item.isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : (item.fundamentals?.eps ?? "N/A")}
                  </TableCell>
                  <TableCell className="font-mono text-pink-500">
                    {item.isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : formatCurrency(item.fundamentals?.bookValue)}
                  </TableCell>
                  <TableCell className="font-mono text-orange-500">
                    {item.isLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        {pbRatio !== null ? pbRatio.toFixed(2) : "N/A"}
                        {pbIsBackfilled && (
                          <BackfilledRatioBadge note={item.fundamentals?.pbRatioSourceNote} />
                        )}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-blue-500 hidden md:table-cell">
                    {item.isLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        {peRatio !== null ? peRatio.toFixed(2) : "N/A"}
                        {peIsBackfilled && (
                          <BackfilledRatioBadge note={item.fundamentals?.peRatioSourceNote} />
                        )}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="icon" onClick={() => handleRemoveSymbol(item.symbol)} className="h-8 w-8 text-muted-foreground hover:text-destructive">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
