"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, FileSpreadsheet, Upload, X } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { TactileButton } from "@/components/ui";
import { useLocale } from "@/lib/locale/LocaleProvider";
import { HIFI_EASE } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface ImportSummary {
  totalRows: number;
  validTracks: number;
  hydratedCount: number;
  skippedRows: number;
}

export interface ImportCsvModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}

export function ImportCsvModal({
  open,
  onClose,
  onImported,
}: ImportCsvModalProps) {
  const { t } = useLocale();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);

  const reset = () => {
    setError(null);
    setSummary(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const handleClose = () => {
    if (uploading) return;
    reset();
    onClose();
  };

  const uploadFile = async (file: File) => {
    setUploading(true);
    setError(null);
    setSummary(null);

    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/exportify/import", {
        method: "POST",
        body: form,
      });
      if (!res.ok) {
        setError(t.dashboard.importModal.error);
        return;
      }
      const data = (await res.json()) as ImportSummary;
      setSummary(data);
      onImported();
    } catch {
      setError(t.dashboard.importModal.error);
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void uploadFile(file);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: HIFI_EASE }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={handleClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.22, ease: HIFI_EASE }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-csv-title"
            className="w-full max-w-lg rounded-lg border border-border bg-bg p-5 text-text-primary shadow-xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="h-4 w-4 text-signal" strokeWidth={1.75} />
                  <h2 id="import-csv-title" className="font-serif text-2xl leading-none">
                    {t.dashboard.importModal.title}
                  </h2>
                </div>
                <p className="text-xs leading-relaxed text-text-secondary">
                  {t.dashboard.importModal.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label={t.common.close}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm border border-border bg-surface text-text-secondary hover:text-text-primary"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="mt-5">
              {summary ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" strokeWidth={2} />
                    <span>{t.dashboard.importModal.doneTitle}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-md border border-border bg-surface p-3">
                      <p className="font-mono text-[10px] uppercase text-text-secondary">
                        {t.dashboard.importModal.rowsRead}
                      </p>
                      <p className="mt-1 font-mono text-xl tabular-nums">{summary.totalRows}</p>
                    </div>
                    <div className="rounded-md border border-border bg-surface p-3">
                      <p className="font-mono text-[10px] uppercase text-text-secondary">
                        {t.dashboard.importModal.validTracks}
                      </p>
                      <p className="mt-1 font-mono text-xl tabular-nums">{summary.validTracks}</p>
                    </div>
                    <div className="rounded-md border border-signal/50 bg-surface p-3">
                      <p className="font-mono text-[10px] uppercase text-signal">
                        {t.dashboard.importModal.hydrated}
                      </p>
                      <p className="mt-1 font-mono text-xl tabular-nums text-signal">
                        {summary.hydratedCount}
                      </p>
                    </div>
                    <div className="rounded-md border border-border bg-surface p-3">
                      <p className="font-mono text-[10px] uppercase text-text-secondary">
                        {t.dashboard.importModal.skipped}
                      </p>
                      <p className="mt-1 font-mono text-xl tabular-nums">{summary.skippedRows}</p>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <TactileButton variant="ghost" size="sm" onClick={reset}>
                      {t.dashboard.importModal.importAnother}
                    </TactileButton>
                    <TactileButton variant="primary" size="sm" onClick={handleClose}>
                      {t.common.close}
                    </TactileButton>
                  </div>
                </div>
              ) : (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => !uploading && inputRef.current?.click()}
                  className={cn(
                    "hifi-surface-transition flex cursor-pointer flex-col items-center justify-center gap-3 rounded-md border border-dashed px-5 py-10 text-center",
                    dragging
                      ? "border-signal bg-signal/8"
                      : "border-border bg-surface hover:border-text-secondary/70",
                  )}
                >
                  <Upload className="h-6 w-6 text-signal" strokeWidth={1.75} />
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-text-primary">
                      {uploading
                        ? t.dashboard.importModal.uploading
                        : t.dashboard.importModal.dropHint}
                    </p>
                    <p className="font-mono text-[11px] text-text-secondary">
                      {t.dashboard.importModal.fileLimit}
                    </p>
                  </div>
                  <input
                    ref={inputRef}
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    disabled={uploading}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void uploadFile(file);
                    }}
                  />
                </div>
              )}

              {error && (
                <p className="mt-3 rounded-md border border-signal/50 bg-surface px-3 py-2 font-mono text-xs text-signal">
                  {error}
                </p>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
