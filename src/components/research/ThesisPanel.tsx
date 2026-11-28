import { useEffect, useState } from "react";
import { BookOpen, ChevronDown, Edit3, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteThesis,
  getThesis,
  saveThesis,
  type StockThesis,
  type ThesisSnapshot,
} from "@/services/portfolioDb";
import { useT } from "@/i18n";
import { fmtDate, fmtMoney } from "@/i18n/format";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

interface ThesisPanelProps {
  symbol: string;
  currentSnapshot?: ThesisSnapshot | null;
  defaultOpen?: boolean;
  className?: string;
}

const fmtRatio = (v?: number | null) =>
  v != null && Number.isFinite(v) ? v.toFixed(2) : "-";

const fmtRs = (v?: number | null) =>
  v != null && Number.isFinite(v) ? fmtMoney(v, true) : "-";

/**
 * Local investment thesis & reflection journal for a single stock.
 * Saves reasoning, risks, exit rules, review date, and an automatic valuation snapshot to db/portfolio.json.
 */
export const ThesisPanel = ({ symbol, currentSnapshot, defaultOpen = false, className }: ThesisPanelProps) => {
  const { t } = useT();
  const sym = symbol.trim().toUpperCase();
  const [open, setOpen] = useState(defaultOpen);
  const [thesis, setThesis] = useState<StockThesis | null>(null);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [whyBought, setWhyBought] = useState("");
  const [keyRisks, setKeyRisks] = useState("");
  const [exitRule, setExitRule] = useState("");
  const [reviewDate, setReviewDate] = useState("");

  useEffect(() => {
    if (!sym) return;
    let cancelled = false;
    setLoading(true);
    getThesis(sym)
      .then((res) => {
        if (cancelled) return;
        setThesis(res);
        setEditing(false);
        if (res) {
          setWhyBought(res.whyBought || "");
          setKeyRisks(res.keyRisks || "");
          setExitRule(res.exitRule || "");
          setReviewDate(res.reviewDate || "");
        } else {
          setWhyBought("");
          setKeyRisks("");
          setExitRule("");
          setReviewDate("");
        }
      })
      .catch(() => {
        if (!cancelled) setThesis(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sym]);

  if (!sym) return null;

  const startEdit = () => {
    setWhyBought(thesis?.whyBought || "");
    setKeyRisks(thesis?.keyRisks || "");
    setExitRule(thesis?.exitRule || "");
    setReviewDate(thesis?.reviewDate || "");
    setEditing(true);
    setOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whyBought.trim() && !keyRisks.trim() && !exitRule.trim()) return;
    setSaving(true);
    try {
      const saved = await saveThesis({
        symbol: sym,
        whyBought: whyBought.trim(),
        keyRisks: keyRisks.trim(),
        exitRule: exitRule.trim(),
        reviewDate: reviewDate.trim(),
        snapshot: thesis?.snapshot ?? currentSnapshot ?? null,
      });
      setThesis(saved);
      setEditing(false);
      toast({ title: t("research.thesisSavedTitle"), description: t("research.thesisSavedBody", { symbol: sym }) });
    } catch {
      toast({ title: t("common.error"), description: t("research.thesisSaveErr"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      await deleteThesis(sym);
      setThesis(null);
      setWhyBought("");
      setKeyRisks("");
      setExitRule("");
      setReviewDate("");
      setEditing(false);
      toast({ title: t("research.thesisDeletedTitle"), description: t("research.thesisDeletedBody", { symbol: sym }) });
    } catch {
      toast({ title: t("common.error"), description: t("research.thesisSaveErr"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const snap = thesis?.snapshot;
  const hasSnapshot = snap && (snap.price != null || snap.pe != null || snap.pb != null || snap.eps != null);

  return (
    <div className={cn("rounded-md border border-border bg-card", className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm font-medium"
      >
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <BookOpen className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>{t("research.thesisTitle", { symbol: sym })}</span>
          {thesis && (
            <span className="text-xs font-normal text-muted-foreground">
              {t("research.thesisSavedBadge", { date: fmtDate(thesis.savedAt.slice(0, 10)) })}
            </span>
          )}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground", open && "rotate-180")} aria-hidden="true" />
      </button>

      {open && (
        <div className="space-y-4 border-t border-border p-4 text-sm">
          {loading ? (
            <p className="text-xs text-muted-foreground">{t("common.loading")}</p>
          ) : editing || !thesis ? (
            <form onSubmit={handleSave} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor={`thesis-why-${sym}`}>{t("research.thesisWhyLabel")}</Label>
                <Textarea
                  id={`thesis-why-${sym}`}
                  value={whyBought}
                  onChange={(e) => setWhyBought(e.target.value)}
                  placeholder={t("research.thesisWhyPh")}
                  rows={2}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`thesis-risks-${sym}`}>{t("research.thesisRisksLabel")}</Label>
                <Textarea
                  id={`thesis-risks-${sym}`}
                  value={keyRisks}
                  onChange={(e) => setKeyRisks(e.target.value)}
                  placeholder={t("research.thesisRisksPh")}
                  rows={2}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`thesis-exit-${sym}`}>{t("research.thesisExitLabel")}</Label>
                <Textarea
                  id={`thesis-exit-${sym}`}
                  value={exitRule}
                  onChange={(e) => setExitRule(e.target.value)}
                  placeholder={t("research.thesisExitPh")}
                  rows={2}
                />
              </div>
              <div className="max-w-xs space-y-1.5">
                <Label htmlFor={`thesis-review-${sym}`}>{t("research.thesisReviewLabel")}</Label>
                <Input
                  id={`thesis-review-${sym}`}
                  type="date"
                  value={reviewDate}
                  onChange={(e) => setReviewDate(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button type="submit" size="sm" disabled={saving || (!whyBought.trim() && !keyRisks.trim() && !exitRule.trim())}>
                  <Save className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {t("research.thesisSaveBtn")}
                </Button>
                {thesis && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
                    {t("common.cancel")}
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{t("research.thesisLocalNote")}</p>
            </form>
          ) : (
            <div className="space-y-3">
              {thesis.whyBought && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground">{t("research.thesisWhyLabel")}</p>
                  <p className="mt-0.5 leading-relaxed text-foreground">{thesis.whyBought}</p>
                </div>
              )}
              {thesis.keyRisks && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground">{t("research.thesisRisksLabel")}</p>
                  <p className="mt-0.5 leading-relaxed text-foreground">{thesis.keyRisks}</p>
                </div>
              )}
              {thesis.exitRule && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground">{t("research.thesisExitLabel")}</p>
                  <p className="mt-0.5 leading-relaxed text-foreground">{thesis.exitRule}</p>
                </div>
              )}
              {thesis.reviewDate && (
                <p className="text-xs text-muted-foreground">
                  {t("research.thesisReviewAt", { date: fmtDate(thesis.reviewDate) })}
                </p>
              )}

              {hasSnapshot && (
                <div className="rounded-md border border-border bg-muted/30 p-3">
                  <p className="text-xs font-semibold text-foreground">{t("research.thesisSnapshotTitle")}</p>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    <div>
                      <span className="text-muted-foreground">{t("research.thesisSnapPrice")}</span>
                      <p className="font-mono font-medium">
                        {fmtRs(snap.price)}
                        {currentSnapshot?.price != null && (
                          <span className="ml-1 text-muted-foreground">→ {fmtRs(currentSnapshot.price)}</span>
                        )}
                      </p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">P/E</span>
                      <p className="font-mono font-medium">
                        {fmtRatio(snap.pe)}
                        {currentSnapshot?.pe != null && (
                          <span className="ml-1 text-muted-foreground">→ {fmtRatio(currentSnapshot.pe)}</span>
                        )}
                      </p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">P/B</span>
                      <p className="font-mono font-medium">
                        {fmtRatio(snap.pb)}
                        {currentSnapshot?.pb != null && (
                          <span className="ml-1 text-muted-foreground">→ {fmtRatio(currentSnapshot.pb)}</span>
                        )}
                      </p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">EPS</span>
                      <p className="font-mono font-medium">
                        {fmtRs(snap.eps)}
                        {currentSnapshot?.eps != null && (
                          <span className="ml-1 text-muted-foreground">→ {fmtRs(currentSnapshot.eps)}</span>
                        )}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button type="button" variant="outline" size="sm" onClick={startEdit}>
                  <Edit3 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {t("research.thesisEditBtn")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleDelete}
                  disabled={saving}
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {t("research.thesisDeleteBtn")}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
