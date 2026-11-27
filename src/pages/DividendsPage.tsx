import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { Trash2, PlusCircle, ArrowLeft, Pencil, Check, X, Loader2, RefreshCw, Save, Database, Banknote, Sparkles, TrendingUp, DownloadCloud, Search, Info, HelpCircle, ArrowUpDown, Layers, Calendar, ChevronDown, ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { DividendSparkline } from '@/components/DividendSparkline';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
    fetchPortfolioDividends,
    refreshDividendAnnouncements,
    PortfolioDividendsResponse,
} from '@/services/receivedDividendsApi';
import {
    fetchPortfolioRightShares,
    refreshRightShares,
    getManualRightShares,
    addManualRightShare,
    deleteManualRightShare,
    PortfolioRightSharesResponse,
    PortfolioRightShare,
    ManualRightShareEntry,
    RightShareStatus,
} from '@/services/rightSharesApi';
import { exerciseRightShare } from '@/services/portfolioDb';
import { fetchMultipleStockData } from '@/services/sharebazaarApi';
import { StockSymbolLink } from '@/components/StockSymbolLink';
import {
    getManualDividends,
    addManualDividend,
    updateManualDividend,
    deleteManualDividend,
    isManualDividendServerAvailable,
    ManualDividendEntry
} from '@/services/manualDividendDb';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { StockHolding, portfolioHoldings as localHoldings } from '@/data/portfolioData';
import { DynamicGradientBorder } from '@/components/DynamicGradientBorder';
import { IPOTable } from '@/components/IPOTable';

interface DividendRow {
    id: string;
    symbol: string;
    companyName: string;
    fiscalYear: string;
    bonusPercent: number;
    cashPercent: number;
    cashIncome: number;
    disabled?: boolean;
    disabledReason?: string;
}

const DividendsPage = () => {
    const [rows, setRows] = useState<DividendRow[]>([]);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editDraft, setEditDraft] = useState<DividendRow | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [serverAvailable, setServerAvailable] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [ltpMap, setLtpMap] = useState<Map<string, number>>(new Map());
    const [searchQuery, setSearchQuery] = useState('');
    const [sortKey, setSortKey] = useState<string>('symbol');
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
    const { toast } = useToast();

    // Auto dividends - defaults to current year 2026 (FY 082-083)
    const [fiscalYear, setFiscalYear] = useState('082-083');
    const [portfolioData, setPortfolioData] = useState<PortfolioDividendsResponse | null>(null);
    const [isFetchingAuto, setIsFetchingAuto] = useState(true);
    const [isRefreshingAuto, setIsRefreshingAuto] = useState(false);
    const [holdings, setHoldings] = useState<StockHolding[]>([]);

    // Right Shares state
    const [rightSharesData, setRightSharesData] = useState<PortfolioRightSharesResponse | null>(null);
    const [manualRightShares, setManualRightShares] = useState<ManualRightShareEntry[]>([]);
    const [isFetchingRightShares, setIsFetchingRightShares] = useState(true);
    const [exercisingIssueId, setExercisingIssueId] = useState<string | null>(null);
    const [isSavingManualRight, setIsSavingManualRight] = useState(false);
    const [manualRightDraft, setManualRightDraft] = useState({
        symbol: '',
        companyName: '',
        ratioRaw: '1:0.50',
        issuePrice: '100',
        bookClosureDateAD: '',
        openingDateAD: '',
        closingDateAD: '',
        eligibleQtyOverride: '',
        notes: '',
    });

    const [draft, setDraft] = useState<Omit<DividendRow, 'id'>>({
        symbol: '',
        companyName: '',
        fiscalYear: '082-083',
        bonusPercent: 0,
        cashPercent: 0,
        cashIncome: 0,
    });

    useEffect(() => {
        const loadData = async () => {
            // Load manual entries
            const available = await isManualDividendServerAvailable();
            setServerAvailable(available);
            const data = await getManualDividends();
            setRows(data);
            setIsLoading(false);

            // Load portfolio holdings to calculate yields
            try {
                setHoldings(localHoldings);
            } catch (e) {
                console.error("Failed to load portfolio holdings", e);
            }
        };

        loadData();
    }, []);

    const loadRightShares = async () => {
        setIsFetchingRightShares(true);
        try {
            const [rsRes, manualRes] = await Promise.allSettled([
                fetchPortfolioRightShares(),
                getManualRightShares(),
            ]);
            if (rsRes.status === 'fulfilled') {
                setRightSharesData(rsRes.value);
            } else {
                console.warn("Right shares unavailable:", rsRes.reason);
            }
            if (manualRes.status === 'fulfilled') {
                setManualRightShares(manualRes.value);
            } else {
                console.warn("Manual right shares unavailable:", manualRes.reason);
            }
        } finally {
            setIsFetchingRightShares(false);
        }
    };

    // Load auto dividends and right shares
    useEffect(() => {
        const fetchAuto = async () => {
            setIsFetchingAuto(true);
            try {
                const data = await fetchPortfolioDividends(fiscalYear);
                setPortfolioData(data);
            } catch (error: any) {
                console.error("Failed to load portfolio dividends:", error);
            } finally {
                setIsFetchingAuto(false);
            }
        };
        fetchAuto();
    }, [fiscalYear, rows]); // Re-fetch auto when rows change (manual entries merged backend)

    useEffect(() => {
        loadRightShares();
    }, []);

    // Load LTP for all symbols in portfolio (dividends + right shares)
    useEffect(() => {
        const symSet = new Set<string>();
        portfolioData?.companies.forEach(c => symSet.add(c.symbol));
        rightSharesData?.issues.forEach(i => symSet.add(i.symbol));
        const symbols = Array.from(symSet);
        if (symbols.length === 0) return;

        const loadLTPs = async () => {
            const stockMap = await fetchMultipleStockData(symbols);
            const newLtpMap = new Map<string, number>();
            stockMap.forEach((data, sym) => {
                if (data && data.ltp > 0) {
                    newLtpMap.set(sym, data.ltp);
                }
            });
            setLtpMap(newLtpMap);
        };
        loadLTPs();
    }, [portfolioData, rightSharesData]);

    const handleRefreshAuto = async () => {
        setIsRefreshingAuto(true);
        try {
            const [divRefresh, rsRefresh] = await Promise.allSettled([
                refreshDividendAnnouncements(),
                refreshRightShares(),
            ]);
            const [divData] = await Promise.all([
                fetchPortfolioDividends(fiscalYear),
                loadRightShares(),
            ]);
            setPortfolioData(divData);

            const failures: string[] = [];
            if (divRefresh.status === 'rejected') failures.push('dividends');
            if (rsRefresh.status === 'rejected') failures.push('right shares');

            if (failures.length === 0) {
                toast({ title: "Success", description: "Dividends and right share announcements refreshed." });
            } else if (failures.length < 2) {
                toast({
                    title: "Partial Refresh",
                    description: `Refreshed data; ${failures.join(', ')} refresh returned an error.`,
                });
            } else {
                toast({ title: "Error", description: "Failed to refresh announcements", variant: "destructive" });
            }
        } catch (error: unknown) {
            toast({ title: "Error", description: error instanceof Error ? error.message : "Failed to refresh", variant: "destructive" });
        } finally {
            setIsRefreshingAuto(false);
        }
    };

    const handleLogRightAllotment = async (issue: PortfolioRightShare) => {
        if (!issue.entitledShares || issue.entitledShares <= 0) return;
        setExercisingIssueId(issue.issueId);
        try {
            await exerciseRightShare({
                symbol: issue.symbol,
                quantity: issue.entitledShares,
                issuePrice: issue.issuePrice,
                date: new Date().toISOString().slice(0, 10),
                issueId: issue.issueId,
                company: issue.companyName,
            });
            toast({
                title: "Allotment Logged",
                description: `Added +${issue.entitledShares} right shares of ${issue.symbol} at Rs. ${issue.issuePrice}.`,
            });
            await loadRightShares();
        } catch (error: unknown) {
            toast({
                title: "Allotment Failed",
                description: error instanceof Error ? error.message : "Could not log right share allotment.",
                variant: "destructive",
            });
        } finally {
            setExercisingIssueId(null);
        }
    };

    const handleAddManualRightShare = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!manualRightDraft.symbol.trim() || !manualRightDraft.ratioRaw.trim() || !manualRightDraft.bookClosureDateAD.trim()) {
            toast({
                title: "Missing Fields",
                description: "Symbol, Ratio, and Book Closure Date are required.",
                variant: "destructive",
            });
            return;
        }
        setIsSavingManualRight(true);
        try {
            const overrideQty = manualRightDraft.eligibleQtyOverride.trim()
                ? Number(manualRightDraft.eligibleQtyOverride)
                : null;
            await addManualRightShare({
                symbol: manualRightDraft.symbol.trim().toUpperCase(),
                companyName: manualRightDraft.companyName.trim() || undefined,
                ratioRaw: manualRightDraft.ratioRaw.trim(),
                issuePrice: Number(manualRightDraft.issuePrice) || 100,
                bookClosureDateAD: manualRightDraft.bookClosureDateAD.trim(),
                openingDateAD: manualRightDraft.openingDateAD.trim() || undefined,
                closingDateAD: manualRightDraft.closingDateAD.trim() || undefined,
                eligibleQtyOverride: overrideQty !== null && !Number.isNaN(overrideQty) ? overrideQty : null,
                notes: manualRightDraft.notes.trim() || undefined,
            });
            setManualRightDraft({
                symbol: '',
                companyName: '',
                ratioRaw: '1:0.50',
                issuePrice: '100',
                bookClosureDateAD: '',
                openingDateAD: '',
                closingDateAD: '',
                eligibleQtyOverride: '',
                notes: '',
            });
            toast({ title: "Added", description: "Manual right share entry saved." });
            await loadRightShares();
        } catch (error: unknown) {
            toast({
                title: "Error",
                description: error instanceof Error ? error.message : "Failed to save manual right share.",
                variant: "destructive",
            });
        } finally {
            setIsSavingManualRight(false);
        }
    };

    const handleDeleteManualRightShare = async (id: string) => {
        setIsSavingManualRight(true);
        try {
            await deleteManualRightShare(id);
            toast({ title: "Removed", description: "Manual right share entry deleted." });
            await loadRightShares();
        } catch (error: unknown) {
            toast({
                title: "Error",
                description: error instanceof Error ? error.message : "Failed to delete manual right share.",
                variant: "destructive",
            });
        } finally {
            setIsSavingManualRight(false);
        }
    };

    // Manual Entry functions
    const addRow = async () => {
        if (!draft.symbol) return;
        const newEntry = { ...draft, symbol: draft.symbol.toUpperCase() };
        setIsSaving(true);
        try {
            const updatedEntries = await addManualDividend(newEntry as ManualDividendEntry);
            setRows(updatedEntries);
            setDraft({ ...draft, symbol: '', companyName: '', bonusPercent: 0, cashPercent: 0, cashIncome: 0 });
            toast({ title: "Success", description: "Manual dividend entry added." });
        } catch (error: any) {
            setSaveError(error.message);
        } finally {
            setIsSaving(false);
        }
    };

    const deleteRow = async (id: string) => {
        setIsSaving(true);
        try {
            const updatedEntries = await deleteManualDividend(id);
            setRows(updatedEntries);
            toast({ title: "Success", description: "Entry removed." });
        } catch (error: any) {
            setSaveError(error.message);
        } finally {
            setIsSaving(false);
        }
    };

    const startEditing = (row: DividendRow) => {
        setEditingId(row.id);
        setEditDraft({ ...row });
    };

    const cancelEditing = () => {
        setEditingId(null);
        setEditDraft(null);
    };

    const saveEditing = async () => {
        if (!editDraft) return;
        setIsSaving(true);
        try {
            const updatedEntry = { ...editDraft, symbol: editDraft.symbol.toUpperCase() };
            const updatedEntries = await updateManualDividend(editDraft.id, updatedEntry as ManualDividendEntry);
            setRows(updatedEntries);
            toast({ title: "Success", description: "Entry updated." });
        } catch (error: any) {
            setSaveError(error.message);
        } finally {
            setIsSaving(false);
            setEditingId(null);
            setEditDraft(null);
        }
    };

    const statusLabel: Record<string, { text: string; className: string }> = {
        'announced': { text: 'Announced', className: 'bg-amber-500/10 text-amber-500' },
        'book-closure-upcoming': { text: 'Upcoming BC', className: 'bg-blue-500/10 text-blue-500' },
        'book-closed': { text: 'Book Closed', className: 'bg-emerald-500/10 text-emerald-500' },
    };

    const rightShareStatusLabel: Record<RightShareStatus, { text: string; className: string }> = {
        'announced': { text: 'Announced', className: 'bg-amber-500/10 text-amber-600 dark:text-amber-400' },
        'book-closure-upcoming': { text: 'Upcoming BC', className: 'bg-blue-500/10 text-blue-600 dark:text-blue-400' },
        'book-closed-pending-open': { text: 'Book Closed', className: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400' },
        'open-now': { text: 'Open Now', className: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
        'closed-pending-allotment': { text: 'Closed', className: 'bg-muted text-muted-foreground' },
        'allotted': { text: 'Allotted', className: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
    };

    const totalCashIncome = useMemo(() => rows.reduce((sum, r) => sum + (r.cashIncome || 0), 0), [rows]);

    return (
        <div className="min-h-screen bg-background">
            <Header onRefresh={handleRefreshAuto} isRefreshing={isRefreshingAuto} />

            <main className="container px-4 py-6 space-y-6">
                <div className="flex items-center justify-between">
                    <Link to="/">
                        <Button variant="ghost" size="sm" className="gap-2"><ArrowLeft className="h-4 w-4" /> Back to Dashboard</Button>
                    </Link>
                </div>

                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                        <h1 className="text-3xl font-bold tracking-tight">Dividends & Income</h1>
                        <p className="text-muted-foreground text-sm">
                            Auto-tracked dividends for your holdings. Bonus shares are valued using real-time market prices (LTP).
                        </p>
                    </div>
                </div>

                {/* Auto Dividends Dashboard Header & Controls */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                    <div>
                        <h2 className="text-2xl font-bold flex items-center gap-2">
                            <Sparkles className="h-6 w-6 text-emerald-500" />
                            Portfolio Income Dashboard
                        </h2>
                        <p className="text-sm text-muted-foreground mt-1">Auto-calculated based on your current portfolio holdings.</p>
                    </div>
                </div>
                        {isFetchingAuto ? (
                            <div className="h-40 flex items-center justify-center">
                                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground/50" />
                            </div>
                        ) : portfolioData ? (
                            <>
                                {(() => {
                                    const { totals, companies } = portfolioData;

                                    const enhancedCompanies = companies.map(c => {
                                        const ltp = ltpMap.get(c.symbol) || 100; // fallback par value
                                        const trueBonusValue = c.received.bonusShares * ltp;
                                        return { ...c, trueBonusValue, ltp };
                                    });

                                    let filteredCompanies = enhancedCompanies;
                                    if (searchQuery) {
                                        const q = searchQuery.toLowerCase();
                                        filteredCompanies = enhancedCompanies.filter(c => c.symbol.toLowerCase().includes(q) || c.companyName.toLowerCase().includes(q));
                                    }

                                    const totalTrueBonusValue = enhancedCompanies.reduce((acc, c) => acc + c.trueBonusValue, 0);
                                    const totalPortfolioValue = holdings.reduce((acc, h) => acc + (h.currentValue || 0), 0);
                                    const totalTrueIncomeForYear = totals.cashNet + totalTrueBonusValue;
                                    const dividendYield = totalPortfolioValue > 0 ? (totalTrueIncomeForYear / totalPortfolioValue) * 100 : 0;

                                    const handleSort = (key: string) => {
                                        if (sortKey === key) {
                                            setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                                        } else {
                                            setSortKey(key);
                                            setSortOrder('desc'); 
                                        }
                                    };

                                    const sortedCompanies = [...filteredCompanies].sort((a, b) => {
                                        let aVal: any = a[sortKey as keyof typeof a];
                                        let bVal: any = b[sortKey as keyof typeof b];

                                        if (sortKey === 'cashNet') {
                                            aVal = a.received.cashNet;
                                            bVal = b.received.cashNet;
                                        } else if (sortKey === 'bonusShares') {
                                            aVal = a.received.bonusShares;
                                            bVal = b.received.bonusShares;
                                        }

                                        if (typeof aVal === 'string' && typeof bVal === 'string') {
                                            return sortOrder === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
                                        }
                                        return sortOrder === 'asc' ? (aVal as number) - (bVal as number) : (bVal as number) - (aVal as number);
                                    });

                                    const columnColors = {
                                        symbol: "text-primary",
                                        announced: "text-amber-500",
                                        bookClosure: "text-muted-foreground",
                                        bonusShares: "text-emerald-500",
                                        cashNet: "text-blue-500",
                                        status: "text-slate-400",
                                    };

                                    const SortableHeader = ({ label, sortKeyName, colorClass }: { label: string; sortKeyName: string; colorClass?: string }) => (
                                        <button onClick={() => handleSort(sortKeyName)} className={cn("flex items-center gap-1 hover:opacity-80 transition-colors font-semibold outline-none", colorClass)}>
                                            {label}
                                            <ArrowUpDown className="h-3 w-3" />
                                        </button>
                                    );

                                    return (
                                        <div className="space-y-6">
                                            {/* KPI Section */}
                                            <section id="dividend-kpis">
                                                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                                    <Card className="border-border shadow-sm hover:shadow-md transition-all relative overflow-hidden">
                                                        <DynamicGradientBorder />
                                                        <CardContent className="p-4 flex flex-col justify-center relative z-10">
                                                            <div className="flex items-center gap-2 text-xs text-muted-foreground uppercase tracking-wider mb-2"><Banknote className="h-4 w-4" /> Cash Received (net)</div>
                                                            <div className="text-2xl font-bold font-mono">Rs. {totals.cashNet.toLocaleString('en-NP', { maximumFractionDigits: 0 })}</div>
                                                            <div className="text-[11px] text-muted-foreground font-mono mt-1">gross Rs. {totals.cashGross.toLocaleString('en-NP', { maximumFractionDigits: 0 })} − 5% tax</div>
                                                        </CardContent>
                                                    </Card>
                                                    <Card className="border-border shadow-sm hover:shadow-md transition-all relative overflow-hidden">
                                                        <DynamicGradientBorder />
                                                        <CardContent className="p-4 flex flex-col justify-center relative z-10">
                                                            <div className="flex items-center gap-2 text-xs text-muted-foreground uppercase tracking-wider mb-2"><TrendingUp className="h-4 w-4" /> Bonus Shares Added</div>
                                                            <div className="text-2xl font-bold font-mono text-emerald-500">+{totals.bonusShares}</div>
                                                            <div className="text-[11px] text-muted-foreground font-mono mt-1">true value Rs. {totalTrueBonusValue.toLocaleString('en-NP', { maximumFractionDigits: 0 })}</div>
                                                        </CardContent>
                                                    </Card>
                                                    <Card className="border-border shadow-sm hover:shadow-md transition-all relative overflow-hidden">
                                                        <DynamicGradientBorder />
                                                        <CardContent className="p-4 flex flex-col justify-center relative z-10">
                                                            <div className="flex items-center gap-2 text-xs text-muted-foreground uppercase tracking-wider mb-2">Avg Portfolio Yield</div>
                                                            <div className="text-2xl font-bold font-mono text-blue-500">{dividendYield.toFixed(2)}%</div>
                                                            <div className="text-[11px] text-muted-foreground mt-1">True Income / Portfolio Value</div>
                                                        </CardContent>
                                                    </Card>
                                                    <Card className="border-emerald-500/30 bg-emerald-500/5 shadow-sm hover:shadow-md transition-all relative overflow-hidden">
                                                        <DynamicGradientBorder />
                                                        <CardContent className="p-4 flex flex-col justify-center relative z-10">
                                                            <div className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold uppercase tracking-wider mb-2">Total True Value</div>
                                                            <div className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400">Rs. {totalTrueIncomeForYear.toLocaleString('en-NP', { maximumFractionDigits: 0 })}</div>
                                                            <div className="text-[11px] text-emerald-600/70 dark:text-emerald-400/70 mt-1">bonus valued at current LTP</div>
                                                        </CardContent>
                                                    </Card>
                                                </div>
                                            </section>
                                            
                                            {/* Table Section */}
                                            <section id="dividend-table">
                                                <Card className="border-border shadow-sm relative overflow-hidden">
                                                    <DynamicGradientBorder />
                                                    <CardContent className="p-0 relative z-10">
                                                        <div className="p-4 border-b border-border bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                                            <div className="relative w-full max-w-sm">
                                                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                                                <Input placeholder="Search dividends..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-9 h-9 bg-background" />
                                                            </div>
                                                            <div className="flex items-center gap-3 bg-background p-1.5 rounded-lg border">
                                                                <Label htmlFor="fy-select" className="text-xs font-semibold px-2 text-muted-foreground">FISCAL YEAR</Label>
                                                                <select
                                                                    id="fy-select"
                                                                    className="h-8 bg-background border rounded-md text-sm px-3 outline-none focus:ring-1 focus:ring-primary font-mono font-medium"
                                                                    value={fiscalYear}
                                                                    onChange={(e) => setFiscalYear(e.target.value)}
                                                                >
                                                                    <option value="082-083">082-083 (Current / 2026)</option>
                                                                    <option value="081-082">081-082</option>
                                                                    <option value="080-081">080-081</option>
                                                                    <option value="079-080">079-080</option>
                                                                    <option value="078-079">078-079</option>
                                                                </select>
                                                                <Button variant="outline" size="sm" onClick={handleRefreshAuto} disabled={isRefreshingAuto} className="h-8 gap-2 bg-background">
                                                                    <RefreshCw className={`h-3 w-3 ${isRefreshingAuto ? 'animate-spin' : ''}`} />
                                                                    <span className="hidden sm:inline">Refresh</span>
                                                                </Button>
                                                            </div>
                                                        </div>

                                                        <div className="overflow-x-auto">
                                                <TooltipProvider delayDuration={300}>
                                                    <Table>
                                                        <TableHeader>
                                                            <TableRow>
                                                                <TableHead><SortableHeader label="Symbol" sortKeyName="symbol" colorClass={columnColors.symbol} /></TableHead>
                                                                <TableHead><SortableHeader label="Announced" sortKeyName="totalPercent" colorClass={columnColors.announced} /></TableHead>
                                                                <TableHead className={cn("hidden md:table-cell", columnColors.bookClosure)}>Book Closure</TableHead>
                                                                <TableHead><SortableHeader label="Shares Added" sortKeyName="bonusShares" colorClass={columnColors.bonusShares} /></TableHead>
                                                                <TableHead><SortableHeader label="Cash Received" sortKeyName="cashNet" colorClass={columnColors.cashNet} /></TableHead>
                                                                <TableHead className="hidden md:table-cell"><SortableHeader label="Status" sortKeyName="status" colorClass={columnColors.status} /></TableHead>
                                                                <TableHead className="text-center font-bold text-foreground">Chart</TableHead>
                                                            </TableRow>
                                                        </TableHeader>
                                                        <TableBody>
                                                            {sortedCompanies.map((c) => (
                                                                <TableRow key={c.symbol}>
                                                                    <TableCell>
                                                                        <div className="font-semibold underline decoration-dashed hover:decoration-solid hover:text-primary transition-all cursor-pointer">
                                                                            <Link to={`/quarterly?symbol=${c.symbol}&tab=dividends`} className={cn("inline-flex items-center gap-1 hover:underline hover:opacity-80 transition-all", columnColors.symbol)}>
                                                                                {c.symbol}
                                                                            </Link>
                                                                        </div>
                                                                        <div className="text-[11px] text-muted-foreground max-w-[140px] truncate hidden md:block" title={c.companyName}>{c.companyName}</div>
                                                                        <div className="text-[10px] text-muted-foreground font-mono">{c.quantity} sh held</div>
                                                                    </TableCell>
                                                                    <TableCell>
                                                                        <div className="flex flex-col gap-0.5">
                                                                            <div className={cn("font-medium", columnColors.announced)}>{c.totalPercent.toFixed(1)}% Total</div>
                                                                            <div className="text-[11px] text-muted-foreground flex gap-2"><span>B: {c.bonusPercent}%</span><span>C: {c.cashPercent}%</span></div>
                                                                        </div>
                                                                    </TableCell>
                                                                    <TableCell className={cn("hidden md:table-cell text-sm", columnColors.bookClosure)}>
                                                                        {c.bookClosureDateAD ? (
                                                                            <div className="flex flex-col">
                                                                                <span>{c.bookClosureDateAD}</span>
                                                                                <span className="text-[10px] text-muted-foreground">{c.bookClosureDateBS}</span>
                                                                            </div>
                                                                        ) : c.source === 'manual' ? (
                                                                            <span className="text-muted-foreground/60 italic">Manually logged</span>
                                                                        ) : (<span className="text-muted-foreground/60 italic">Upcoming</span>)}
                                                                    </TableCell>
                                                                    <TableCell>
                                                                        {c.received.bonusShares > 0 ? (
                                                                            <div className="flex flex-col gap-0.5">
                                                                                <div className={cn("font-mono font-bold", columnColors.bonusShares)}>+{c.received.bonusShares}</div>
                                                                                {c.received.bonusSharesExact !== c.received.bonusShares && (
                                                                                    <Tooltip>
                                                                                        <TooltipTrigger asChild>
                                                                                            <div className="text-[10px] text-muted-foreground cursor-help flex items-center gap-1 w-fit text-left">
                                                                                                (was {c.received.bonusSharesExact.toFixed(2)})
                                                                                                <Info className="h-2.5 w-2.5" />
                                                                                            </div>
                                                                                        </TooltipTrigger>
                                                                                        <TooltipContent side="top">
                                                                                            <p className="text-xs"><strong>Fractional shares</strong><br />NEPSE pays fractions as cash.</p>
                                                                                        </TooltipContent>
                                                                                    </Tooltip>
                                                                                )}
                                                                                <div className="text-[10px] text-muted-foreground">Value: Rs. {c.trueBonusValue.toLocaleString('en-NP', { maximumFractionDigits: 0 })}</div>
                                                                            </div>
                                                                        ) : (<span className="text-muted-foreground">-</span>)}
                                                                    </TableCell>
                                                                    <TableCell>
                                                                        {c.received.cashGross > 0 ? (
                                                                            <div className="flex flex-col gap-0.5">
                                                                                <div className={cn("font-mono font-medium", columnColors.cashNet)}>Rs. {c.received.cashNet.toLocaleString('en-NP', { maximumFractionDigits: 0 })}</div>
                                                                                <Tooltip>
                                                                                    <TooltipTrigger asChild>
                                                                                        <div className="text-[10px] text-muted-foreground cursor-help flex items-center gap-1 w-fit text-left">
                                                                                            gross Rs. {c.received.cashGross.toLocaleString('en-NP', { maximumFractionDigits: 0 })}
                                                                                            <Info className="h-2.5 w-2.5" />
                                                                                        </div>
                                                                                    </TooltipTrigger>
                                                                                    <TooltipContent side="top" className="max-w-xs">
                                                                                        <p className="text-xs"><strong>Dividend Tax Breakdown</strong><br />5% tax on cash and bonus par value.</p>
                                                                                    </TooltipContent>
                                                                                </Tooltip>
                                                                            </div>
                                                                        ) : (<span className="text-muted-foreground">-</span>)}
                                                                    </TableCell>
                                                                    <TableCell className="hidden md:table-cell">
                                                                        <Badge variant="outline" className={`text-[10px] border-0 px-1.5 py-0 ${statusLabel[c.status]?.className || ''}`}>
                                                                            {statusLabel[c.status]?.text || c.status}
                                                                        </Badge>
                                                                    </TableCell>
                                                                    <TableCell className="min-w-[130px] p-2 text-center">
                                                                        <div className="flex items-center justify-center">
                                                                            <DividendSparkline trend={c.dividendTrend} />
                                                                        </div>
                                                                    </TableCell>
                                                                </TableRow>
                                                            ))}
                                                        </TableBody>
                                                    </Table>
                                                </TooltipProvider>
                                                        </div>
                                                    </CardContent>
                                                </Card>
                                            </section>
                                        </div>
                                    );
                                })()}
                            </>
                        ) : null}

                {/* Right Shares (Portfolio Entitlements) Section */}
                <section id="right-shares-section" className="space-y-4 pt-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                            <h2 className="text-xl font-bold flex items-center gap-2">
                                <Layers className="h-5 w-5 text-blue-500" />
                                Right Shares (Portfolio Entitlements)
                            </h2>
                            <p className="text-sm text-muted-foreground">
                                Pre-book-closure eligibility, subscription cost, and allotment logging into portfolio holdings.
                            </p>
                        </div>
                    </div>

                    {/* 3 Compact Summary KPI Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <Card className="border-border shadow-sm relative overflow-hidden">
                            <DynamicGradientBorder />
                            <CardContent className="p-4 flex flex-col justify-center relative z-10">
                                <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1">
                                    Eligible Issues
                                </div>
                                <div className="text-2xl font-bold font-mono">
                                    {rightSharesData?.totals.activeIssues ?? 0}
                                </div>
                                <div className="text-[11px] text-muted-foreground font-mono mt-1">
                                    {rightSharesData?.issues.length ?? 0} tracked in portfolio
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="border-border shadow-sm relative overflow-hidden">
                            <DynamicGradientBorder />
                            <CardContent className="p-4 flex flex-col justify-center relative z-10">
                                <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1">
                                    Entitled Right Shares
                                </div>
                                <div className="text-2xl font-bold font-mono text-blue-500">
                                    +{rightSharesData?.totals.entitledShares ?? 0}
                                </div>
                                <div className="text-[11px] text-muted-foreground font-mono mt-1">
                                    {rightSharesData?.totals.pendingAllotmentShares ?? 0} pending allotment
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="border-border shadow-sm relative overflow-hidden">
                            <DynamicGradientBorder />
                            <CardContent className="p-4 flex flex-col justify-center relative z-10">
                                <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1">
                                    Total Cost to Apply
                                </div>
                                <div className="text-2xl font-bold font-mono">
                                    Rs. {(rightSharesData?.totals.totalCostToApply ?? 0).toLocaleString('en-NP', { maximumFractionDigits: 0 })}
                                </div>
                                <div className="text-[11px] text-muted-foreground font-mono mt-1">
                                    pending Rs. {(rightSharesData?.totals.pendingCostToApply ?? 0).toLocaleString('en-NP', { maximumFractionDigits: 0 })}
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                    <Card className="border-border shadow-sm relative overflow-hidden">
                        <DynamicGradientBorder />
                        <CardContent className="p-0 relative z-10">
                            {isFetchingRightShares ? (
                                <div className="h-32 flex items-center justify-center">
                                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                                </div>
                            ) : rightSharesData && rightSharesData.issues.length > 0 ? (
                                <div className="overflow-x-auto">
                                    <TooltipProvider delayDuration={300}>
                                        <Table>
                                            <TableHeader>
                                                <TableRow className="bg-muted/30">
                                                    <TableHead className="text-primary font-semibold">Symbol</TableHead>
                                                    <TableHead className="font-semibold">Ratio &amp; Price</TableHead>
                                                    <TableHead className="font-semibold">Book Closure &amp; Window</TableHead>
                                                    <TableHead className="text-blue-500 font-semibold">Entitled Shares</TableHead>
                                                    <TableHead className="font-semibold">Cost to Apply</TableHead>
                                                    <TableHead className="font-semibold">Status</TableHead>
                                                    <TableHead className="text-right font-semibold">Action</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {rightSharesData.issues.map((issue) => {
                                                    const ltp = ltpMap.get(issue.symbol.toUpperCase()) || 0;
                                                    const estMarketValue = ltp > 0 ? issue.entitledShares * ltp : 0;
                                                    const statusMeta = rightShareStatusLabel[issue.status] || {
                                                        text: issue.status,
                                                        className: 'bg-muted text-muted-foreground',
                                                    };
                                                    const canLogAllotment =
                                                        !issue.allotted &&
                                                        issue.entitledShares > 0 &&
                                                        ['book-closed-pending-open', 'open-now', 'closed-pending-allotment'].includes(issue.status);
                                                    const isExercising = exercisingIssueId === issue.issueId;

                                                    return (
                                                        <TableRow key={issue.issueId} className="hover:bg-muted/20">
                                                            <TableCell>
                                                                <div className="font-semibold">
                                                                    <StockSymbolLink symbol={issue.symbol} className="text-primary" />
                                                                </div>
                                                                <div
                                                                    className="text-[11px] text-muted-foreground max-w-[160px] truncate hidden md:block"
                                                                    title={issue.companyName}
                                                                >
                                                                    {issue.companyName}
                                                                </div>
                                                                <div className="text-[10px] text-muted-foreground font-mono">
                                                                    {issue.eligibleQty} sh pre-BC
                                                                </div>
                                                            </TableCell>
                                                            <TableCell>
                                                                <div className="font-mono font-medium text-sm">
                                                                    {issue.ratioRaw} <span className="text-muted-foreground text-xs">@ Rs. {issue.issuePrice}</span>
                                                                </div>
                                                                {issue.issueManager && (
                                                                    <div className="text-[10px] text-muted-foreground max-w-[160px] truncate">
                                                                        {issue.issueManager}
                                                                    </div>
                                                                )}
                                                            </TableCell>
                                                            <TableCell className="text-xs font-mono">
                                                                <div className="flex items-center gap-1">
                                                                    <Calendar className="h-3 w-3 text-muted-foreground" />
                                                                    <span>BC: {issue.bookClosureDateAD || 'TBA'}</span>
                                                                </div>
                                                                <div className="text-[10px] text-muted-foreground mt-0.5">
                                                                    {issue.openingDateAD || 'TBA'} / {issue.closingDateAD || 'TBA'}
                                                                </div>
                                                            </TableCell>
                                                            <TableCell>
                                                                {issue.entitledShares > 0 ? (
                                                                    <div className="flex flex-col gap-0.5">
                                                                        <div className="font-mono font-bold text-blue-500">
                                                                            +{issue.entitledShares}
                                                                        </div>
                                                                        {issue.entitledSharesExact !== issue.entitledShares && (
                                                                            <div className="text-[10px] text-muted-foreground font-mono">
                                                                                (exact {issue.entitledSharesExact.toFixed(2)})
                                                                            </div>
                                                                        )}
                                                                        {estMarketValue > 0 && (
                                                                            <div className="text-[10px] text-muted-foreground font-mono">
                                                                                Est. val: Rs. {estMarketValue.toLocaleString('en-NP', { maximumFractionDigits: 0 })}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                ) : (
                                                                    <span className="text-xs text-muted-foreground">0</span>
                                                                )}
                                                            </TableCell>
                                                            <TableCell className="font-mono text-sm">
                                                                {issue.costToApply > 0
                                                                    ? `Rs. ${issue.costToApply.toLocaleString('en-NP', { maximumFractionDigits: 0 })}`
                                                                    : '-'}
                                                            </TableCell>
                                                            <TableCell>
                                                                <Badge
                                                                    variant="outline"
                                                                    className={cn('text-[10px] border-0 px-1.5 py-0', statusMeta.className)}
                                                                >
                                                                    {statusMeta.text}
                                                                </Badge>
                                                                {issue.announcementLink && (
                                                                    <a
                                                                        href={issue.announcementLink}
                                                                        target="_blank"
                                                                        rel="noreferrer"
                                                                        className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground hover:text-primary mt-1 ml-1.5"
                                                                    >
                                                                        <ExternalLink className="h-2.5 w-2.5" />
                                                                    </a>
                                                                )}
                                                            </TableCell>
                                                            <TableCell className="text-right">
                                                                {issue.allotted || issue.status === 'allotted' ? (
                                                                    <div className="inline-flex flex-col items-end">
                                                                        <Badge
                                                                            variant="outline"
                                                                            className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 gap-1 text-[11px]"
                                                                        >
                                                                            <Check className="h-3 w-3" />
                                                                            Allotted (+{issue.allottedQty || issue.entitledShares})
                                                                        </Badge>
                                                                        {issue.allottedDate && (
                                                                            <span className="text-[10px] text-muted-foreground font-mono mt-0.5">
                                                                                {issue.allottedDate}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                ) : canLogAllotment ? (
                                                                    <Button
                                                                        size="sm"
                                                                        variant="outline"
                                                                        disabled={isExercising}
                                                                        onClick={() => handleLogRightAllotment(issue)}
                                                                        className="h-7 text-xs gap-1.5 border-blue-500/30 text-blue-600 dark:text-blue-400 hover:bg-blue-500/10"
                                                                    >
                                                                        {isExercising ? (
                                                                            <Loader2 className="h-3 w-3 animate-spin" />
                                                                        ) : (
                                                                            <PlusCircle className="h-3 w-3" />
                                                                        )}
                                                                        Log Allotment
                                                                    </Button>
                                                                ) : issue.entitledShares > 0 ? (
                                                                    <span className="text-xs text-muted-foreground">Pending BC</span>
                                                                ) : (
                                                                    <span className="text-xs text-muted-foreground">-</span>
                                                                )}
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                })}
                                            </TableBody>
                                        </Table>
                                    </TooltipProvider>
                                </div>
                            ) : (
                                <div className="py-8 px-4 text-center text-sm text-muted-foreground">
                                    No right share entitlements found for your current holdings. Use the panel below to add a manual right share entry.
                                </div>
                            )}

                            {/* Compact Collapsible Add Manual Right Share Panel */}
                            <details className="group border-t border-border bg-muted/10">
                                <summary className="cursor-pointer px-4 py-3 hover:bg-muted/30 transition-colors flex items-center justify-between text-sm font-medium">
                                    <span className="flex items-center gap-2">
                                        <PlusCircle className="h-4 w-4 text-blue-500" />
                                        Add Manual Right Share
                                        {manualRightShares.length > 0 && (
                                            <Badge variant="secondary" className="text-[10px] font-mono">
                                                {manualRightShares.length} saved
                                            </Badge>
                                        )}
                                    </span>
                                    <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
                                </summary>
                                <div className="p-4 border-t border-border space-y-4">
                                    <form onSubmit={handleAddManualRightShare} className="space-y-3">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                                            <div>
                                                <Label htmlFor="rs-symbol" className="text-xs">Symbol *</Label>
                                                <Input
                                                    id="rs-symbol"
                                                    placeholder="e.g. NICA"
                                                    value={manualRightDraft.symbol}
                                                    onChange={(e) => setManualRightDraft({ ...manualRightDraft, symbol: e.target.value })}
                                                    className="h-8 text-sm"
                                                    required
                                                />
                                            </div>
                                            <div>
                                                <Label htmlFor="rs-ratio" className="text-xs">Ratio *</Label>
                                                <Input
                                                    id="rs-ratio"
                                                    placeholder="1:0.50"
                                                    value={manualRightDraft.ratioRaw}
                                                    onChange={(e) => setManualRightDraft({ ...manualRightDraft, ratioRaw: e.target.value })}
                                                    className="h-8 text-sm font-mono"
                                                    required
                                                />
                                            </div>
                                            <div>
                                                <Label htmlFor="rs-price" className="text-xs">Issue Price (Rs.)</Label>
                                                <Input
                                                    id="rs-price"
                                                    type="number"
                                                    step="0.01"
                                                    value={manualRightDraft.issuePrice}
                                                    onChange={(e) => setManualRightDraft({ ...manualRightDraft, issuePrice: e.target.value })}
                                                    className="h-8 text-sm font-mono"
                                                />
                                            </div>
                                            <div>
                                                <Label htmlFor="rs-bc" className="text-xs">Book Closure (AD) *</Label>
                                                <Input
                                                    id="rs-bc"
                                                    type="date"
                                                    value={manualRightDraft.bookClosureDateAD}
                                                    onChange={(e) => setManualRightDraft({ ...manualRightDraft, bookClosureDateAD: e.target.value })}
                                                    className="h-8 text-sm font-mono"
                                                    required
                                                />
                                            </div>
                                            <div>
                                                <Label htmlFor="rs-open" className="text-xs">Opening Date (AD)</Label>
                                                <Input
                                                    id="rs-open"
                                                    type="date"
                                                    value={manualRightDraft.openingDateAD}
                                                    onChange={(e) => setManualRightDraft({ ...manualRightDraft, openingDateAD: e.target.value })}
                                                    className="h-8 text-sm font-mono"
                                                />
                                            </div>
                                            <div>
                                                <Label htmlFor="rs-close" className="text-xs">Closing Date (AD)</Label>
                                                <Input
                                                    id="rs-close"
                                                    type="date"
                                                    value={manualRightDraft.closingDateAD}
                                                    onChange={(e) => setManualRightDraft({ ...manualRightDraft, closingDateAD: e.target.value })}
                                                    className="h-8 text-sm font-mono"
                                                />
                                            </div>
                                            <div>
                                                <Label htmlFor="rs-qty" className="text-xs">Eligible Qty Override</Label>
                                                <Input
                                                    id="rs-qty"
                                                    type="number"
                                                    min="0"
                                                    placeholder="Auto from pre-BC holdings"
                                                    value={manualRightDraft.eligibleQtyOverride}
                                                    onChange={(e) => setManualRightDraft({ ...manualRightDraft, eligibleQtyOverride: e.target.value })}
                                                    className="h-8 text-sm font-mono"
                                                />
                                            </div>
                                            <div>
                                                <Label htmlFor="rs-notes" className="text-xs">Notes</Label>
                                                <Input
                                                    id="rs-notes"
                                                    placeholder="Optional note"
                                                    value={manualRightDraft.notes}
                                                    onChange={(e) => setManualRightDraft({ ...manualRightDraft, notes: e.target.value })}
                                                    className="h-8 text-sm"
                                                />
                                            </div>
                                        </div>
                                        <div className="flex justify-end">
                                            <Button type="submit" size="sm" disabled={isSavingManualRight} className="gap-1.5">
                                                {isSavingManualRight ? (
                                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                ) : (
                                                    <PlusCircle className="h-3.5 w-3.5" />
                                                )}
                                                Save Manual Right Share
                                            </Button>
                                        </div>
                                    </form>

                                    {manualRightShares.length > 0 && (
                                        <div className="overflow-x-auto border rounded-md bg-background">
                                            <Table>
                                                <TableHeader>
                                                    <TableRow>
                                                        <TableHead className="text-xs">Symbol</TableHead>
                                                        <TableHead className="text-xs">Ratio</TableHead>
                                                        <TableHead className="text-xs">Price</TableHead>
                                                        <TableHead className="text-xs">Book Closure</TableHead>
                                                        <TableHead className="text-xs">Qty Override</TableHead>
                                                        <TableHead className="text-xs">Notes</TableHead>
                                                        <TableHead className="text-right text-xs">Delete</TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    {manualRightShares.map((entry) => (
                                                        <TableRow key={entry.id}>
                                                            <TableCell className="font-semibold text-xs text-primary">
                                                                {entry.symbol}
                                                            </TableCell>
                                                            <TableCell className="font-mono text-xs">{entry.ratioRaw}</TableCell>
                                                            <TableCell className="font-mono text-xs">Rs. {entry.issuePrice}</TableCell>
                                                            <TableCell className="font-mono text-xs">{entry.bookClosureDateAD}</TableCell>
                                                            <TableCell className="font-mono text-xs">
                                                                {entry.eligibleQtyOverride != null ? entry.eligibleQtyOverride : 'Auto'}
                                                            </TableCell>
                                                            <TableCell className="text-xs text-muted-foreground max-w-[180px] truncate">
                                                                {entry.notes || '-'}
                                                            </TableCell>
                                                            <TableCell className="text-right">
                                                                <Button
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    disabled={isSavingManualRight}
                                                                    onClick={() => handleDeleteManualRightShare(entry.id)}
                                                                    className="text-destructive h-7 w-7 p-0"
                                                                >
                                                                    <Trash2 className="h-3.5 w-3.5" />
                                                                </Button>
                                                            </TableCell>
                                                        </TableRow>
                                                    ))}
                                                </TableBody>
                                            </Table>
                                        </div>
                                    )}
                                </div>
                            </details>
                        </CardContent>
                    </Card>
                </section>

                {/* Manual Overrides Accordion */}
                <details className="group border rounded-lg overflow-hidden bg-card/30">
                    <summary className="cursor-pointer p-4 hover:bg-muted/50 transition-colors flex items-center justify-between font-semibold border-b border-transparent group-open:border-border">
                        <div className="space-y-1">
                            <h2 className="text-lg">Manual Entries & Overrides</h2>
                            <p className="text-sm text-muted-foreground font-normal">Add missing dividends or override auto-calculated amounts.</p>
                        </div>
                        <div className="text-primary group-open:rotate-180 transition-transform">
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                        </div>
                    </summary>
                    <div className="p-4 space-y-6">
                        <Card>
                            <CardHeader>
                                <CardTitle className="text-lg">Add Override</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-6 gap-4">
                                    <div><Label>Symbol</Label><Input value={draft.symbol} onChange={(e) => setDraft({ ...draft, symbol: e.target.value })} /></div>
                                    <div><Label>Fiscal Year</Label><Input value={draft.fiscalYear} onChange={(e) => setDraft({ ...draft, fiscalYear: e.target.value })} /></div>
                                    <div><Label>Bonus %</Label><Input type="number" step="0.01" value={draft.bonusPercent} onChange={(e) => setDraft({ ...draft, bonusPercent: parseFloat(e.target.value) || 0 })} /></div>
                                    <div><Label>Cash %</Label><Input type="number" step="0.01" value={draft.cashPercent} onChange={(e) => setDraft({ ...draft, cashPercent: parseFloat(e.target.value) || 0 })} /></div>
                                    <div><Label>Cash Income</Label><Input type="number" step="0.01" value={draft.cashIncome} onChange={(e) => setDraft({ ...draft, cashIncome: parseFloat(e.target.value) || 0 })} /></div>
                                </div>
                                <div className="flex gap-2">
                                    <Button onClick={addRow}><PlusCircle className="h-4 w-4 mr-2" />Add</Button>
                                </div>
                            </CardContent>
                        </Card>
                        
                        {rows.length > 0 && (
                            <div className="overflow-x-auto border rounded-lg">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Symbol</TableHead>
                                            <TableHead>FY</TableHead>
                                            <TableHead>Bonus %</TableHead>
                                            <TableHead>Cash %</TableHead>
                                            <TableHead>Cash Income</TableHead>
                                            <TableHead className="text-right">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {rows.map(row => (
                                            <TableRow key={row.id} className={cn(row.disabled && "opacity-50")}>
                                                <TableCell className="font-semibold">
                                                    <div className="flex items-center gap-2">
                                                        <Link to={`/quarterly?symbol=${row.symbol}&tab=dividends`} className="inline-flex items-center gap-1 hover:underline hover:opacity-80 transition-all text-primary">
                                                            {row.symbol}
                                                        </Link>
                                                        {row.disabled && (
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <Badge variant="outline" className="text-[10px] border-0 px-1.5 py-0 bg-muted text-muted-foreground cursor-help">Disabled</Badge>
                                                                </TooltipTrigger>
                                                                <TooltipContent side="top" className="max-w-xs">
                                                                    <p className="text-xs">{row.disabledReason || "Kept for reference, excluded from calculations."}</p>
                                                                </TooltipContent>
                                                            </Tooltip>
                                                        )}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="font-mono text-xs">{row.fiscalYear}</TableCell>
                                                <TableCell className="font-mono text-emerald-500">{row.bonusPercent}%</TableCell>
                                                <TableCell className="font-mono text-amber-500">{row.cashPercent}%</TableCell>
                                                <TableCell className="font-mono">Rs. {row.cashIncome}</TableCell>
                                                <TableCell className="text-right">
                                                    <Button variant="ghost" size="sm" onClick={() => deleteRow(row.id)} className="text-destructive"><Trash2 className="h-4 w-4" /></Button>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        )}
                    </div>
                </details>

                {/* IPO & Corporate Issues Pipeline */}
                <div className="pt-4">
                    <IPOTable />
                </div>
            </main>
            <Footer />
        </div>
    );
};

export default DividendsPage;
