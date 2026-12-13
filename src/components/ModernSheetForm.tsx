import React, { useState } from "react";
import { SheetRecord, TillRowData } from "../types";
import {
  calculateGrandTotals,
  formatCurrency,
  formatToUKDate,
  getFinancialYear,
  getRowActualTotal,
  getRowExpectedTotal,
  getRowVariance,
  getYesterdayFloat,
  getWeekStartAndEnd,
} from "../utils/calculations";
import { exportDaySheetToPDF } from "../utils/pdfExport";
import { RecordAuditQrCode } from "./RecordAuditQrCode";
import {
  Calculator,
  Lock,
  Unlock,
  Save,
  Plus,
  Trash2,
  FileSpreadsheet,
  BarChart3,
  List,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Scale,
  CheckCircle2,
  User,
  Users,
  RefreshCw,
  Printer,
  Coins,
  FileText,
  Loader2,
  Calendar,
  Receipt,
  Undo2,
  Download,
  Globe,
  Store,
} from "lucide-react";
import { DecimalInput } from "./DecimalInput";
import { CashCalculatorModal, TargetFieldType } from "./CashCalculatorModal";
import { OperatorModal } from "./OperatorModal";
import { DaySheetPrintModal } from "./DaySheetPrintModal";
import { ThermalReceiptModal } from "./ThermalReceiptModal";
import { GoToDateModal } from "./GoToDateModal";
import { FinancialYearFormat } from "./FinancialYearSwitcher";
import { PdfAttachmentHolder } from "./PdfAttachmentHolder";

interface ModernSheetFormProps {
  record: SheetRecord;
  allRecords?: SheetRecord[];
  selectedYear?: string;
  onSelectYear?: (year: string) => void;
  financialYearFormat?: FinancialYearFormat;
  onChangeFinancialYearFormat?: (format: FinancialYearFormat) => void;
  onChangeRecord: (updated: SheetRecord, immediate?: boolean) => void;
  onSaveRecord: (targetRecord?: SheetRecord) => void;
  onToggleLock?: (targetRecord?: SheetRecord) => void;
  onAddRecord: () => void;
  onDeleteRecord: () => void;
  onOpenWeeklyReport: () => void;
  onOpenMonthlyReport?: () => void;
  onOpenMonthSheetReport?: () => void;
  onExportExcel: () => void;
  onPrevRecord: () => void;
  onNextRecord: () => void;
  onOpenRecordsList: () => void;
  onGoToDate?: (date: string) => void;
  onUndo?: () => void;
  canUndo?: boolean;
  operators: string[];
  onAddOperator: (name: string) => void;
  onDeleteOperator: (name: string) => void;
  onEditOperator?: (oldName: string, newName: string) => void;
  onRecalculatePageValues?: () => void;
  onBackupJSON?: () => void;
}

export const ModernSheetForm: React.FC<ModernSheetFormProps> = ({
  record,
  allRecords = [],
  selectedYear = "all",
  onSelectYear,
  financialYearFormat = "calendar",
  onChangeFinancialYearFormat,
  onChangeRecord,
  onSaveRecord,
  onToggleLock,
  onAddRecord,
  onDeleteRecord,
  onOpenWeeklyReport,
  onOpenMonthlyReport,
  onOpenMonthSheetReport,
  onExportExcel,
  onPrevRecord,
  onNextRecord,
  onOpenRecordsList,
  onGoToDate,
  onUndo,
  canUndo = false,
  operators = [],
  onAddOperator,
  onDeleteOperator,
  onEditOperator,
  onRecalculatePageValues,
  onBackupJSON,
}) => {
  const [calcModalOpen, setCalcModalOpen] = useState(false);
  const [selectedTillIndex, setSelectedTillIndex] = useState<number | null>(
    null,
  );
  const [calcTargetField, setCalcTargetField] =
    useState<TargetFieldType>("col4BankingCash");
  const [mobileViewMode, setMobileViewMode] = useState<"cards" | "table">(
    "cards",
  );
  const [isOperatorModalOpen, setIsOperatorModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isThermalModalOpen, setIsThermalModalOpen] = useState(false);
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [isGoToDateModalOpen, setIsGoToDateModalOpen] = useState(false);

  const handleExportPDF = async () => {
    setIsExportingPDF(true);
    try {
      await exportDaySheetToPDF(record, allRecords);
    } catch (err) {
      console.error("Failed to export PDF:", err);
    } finally {
      setIsExportingPDF(false);
    }
  };

  const totals = calculateGrandTotals(record.rows, record, allRecords);
  const isLocked = record.isSaved;
  const onlineSalesIdx = record.rows.findIndex((r) => r.isOnlineOrders);
  const onlineSalesRow = onlineSalesIdx >= 0 ? record.rows[onlineSalesIdx] : null;

  const currentWeekInfo = React.useMemo(() => {
    if (!record.date) return null;
    return getWeekStartAndEnd(record.date);
  }, [record.date]);

  const weekOnlineSalesTotal = React.useMemo(() => {
    if (!currentWeekInfo) return 0;
    const weekRecords = (allRecords || []).filter(
      (r) => r.date && r.date >= currentWeekInfo.mondayISO && r.date <= currentWeekInfo.sundayISO
    );
    let total = 0;
    let foundCurrent = false;
    weekRecords.forEach((r) => {
      if (r.id === record.id) {
        foundCurrent = true;
        total += onlineSalesRow ? (onlineSalesRow.col2ExpectedCard || onlineSalesRow.col6ActualCard || 0) : 0;
      } else {
        const row = r.rows.find((ro) => ro.isOnlineOrders);
        if (row) {
          total += row.col2ExpectedCard || row.col6ActualCard || 0;
        }
      }
    });
    if (!foundCurrent && onlineSalesRow) {
      total += onlineSalesRow.col2ExpectedCard || onlineSalesRow.col6ActualCard || 0;
    }
    return total;
  }, [currentWeekInfo, allRecords, record.id, onlineSalesRow]);

  const toggleLock = () => {
    if (onToggleLock) {
      onToggleLock(record);
    } else {
      onChangeRecord({
        ...record,
        isSaved: !record.isSaved,
      });
    }
  };

  const handleSave = () => {
    onSaveRecord(record);
  };

  const handleRowValueChange = (
    index: number,
    field: keyof TillRowData,
    valStr: string,
  ) => {
    if (isLocked) return;
    const num = parseFloat(valStr);
    const val = isNaN(num) ? 0 : num;

    const updatedRows = [...record.rows];
    if (field === "col2ExpectedCard") {
      updatedRows[index] = {
        ...updatedRows[index],
        col2ExpectedCard: val,
        col6ActualCard: val, // Cell 6 automatically equals Cell 2
      };
    } else if (field === "col6ActualCard") {
      updatedRows[index] = {
        ...updatedRows[index],
        col6ActualCard: val,
        col2ExpectedCard: val, // Cell 2 automatically equals Cell 6
      };
    } else {
      updatedRows[index] = {
        ...updatedRows[index],
        [field]: val,
      };
    }

    onChangeRecord({
      ...record,
      rows: updatedRows,
    });
  };

  const handleRowNumericChange = (
    index: number,
    field: keyof TillRowData,
    numVal: number,
  ) => {
    if (isLocked) return;
    const updatedRows = [...record.rows];
    if (field === "col2ExpectedCard") {
      updatedRows[index] = {
        ...updatedRows[index],
        col2ExpectedCard: numVal,
        col6ActualCard: numVal,
      };
    } else if (field === "col6ActualCard") {
      updatedRows[index] = {
        ...updatedRows[index],
        col6ActualCard: numVal,
        col2ExpectedCard: numVal,
      };
    } else {
      updatedRows[index] = {
        ...updatedRows[index],
        [field]: numVal,
      };
    }

    onChangeRecord({
      ...record,
      rows: updatedRows,
    });
  };

  const handleOpenCalcForField = (
    index: number,
    field: TargetFieldType = "col4BankingCash",
  ) => {
    setSelectedTillIndex(index);
    setCalcTargetField(field);
    setCalcModalOpen(true);
  };

  const handleOpenCalc = (index: number) => {
    handleOpenCalcForField(index, "col4BankingCash");
  };

  const handleApplyCalc = (amount: number, targetField: TargetFieldType) => {
    if (selectedTillIndex === null || isLocked) return;
    const updatedRows = [...record.rows];
    const roundedAmount = Number(amount.toFixed(2));

    if (targetField === "col1ExpectedCash") {
      updatedRows[selectedTillIndex].col1ExpectedCash = roundedAmount;
    } else if (targetField === "col2ExpectedCard") {
      updatedRows[selectedTillIndex].col2ExpectedCard = roundedAmount;
      updatedRows[selectedTillIndex].col6ActualCard = roundedAmount;
    } else if (targetField === "col4BankingCash") {
      updatedRows[selectedTillIndex].col4BankingCash = roundedAmount;
    } else if (targetField === "col5FloatCash") {
      updatedRows[selectedTillIndex].col5FloatCash = roundedAmount;
    }

    onChangeRecord({
      ...record,
      rows: updatedRows,
    });
  };

  return (
    <div className="w-full max-w-full ml-0 mr-auto p-2 sm:p-4 lg:p-6 space-y-4 sm:space-y-6">
      {/* Automatic Print Summary Header */}
      <div className="hidden print:block print-summary-header">
        <div className="print-summary-header-top">
          <div>
            <div className="print-summary-brand">Retail Operations • Till Cashing &amp; Reconciliation</div>
            <h1 className="print-summary-title">Daily Till Reconciliation Report</h1>
            <div className="print-summary-subtitle">Official Daily Cash Register Audit, Float Verification &amp; Card Settlement</div>
          </div>
          <div className="print-summary-meta-box">
            <div className="print-summary-badge">Financial Year: {getFinancialYear(record.date, financialYearFormat)}</div>
            <div className="text-[7.5pt] font-mono text-zinc-700 mt-1">
              Record ID: <strong>{record.id}</strong> | Status: <strong>{record.isSaved ? "LOCKED AUDIT" : "ACTIVE"}</strong>
            </div>
          </div>
        </div>
        <div className="print-summary-details-grid">
          <div className="print-summary-detail-item">
            <span className="print-summary-detail-label">Trading Date</span>
            <span className="print-summary-detail-value">{formatToUKDate(record.date)}</span>
          </div>
          <div className="print-summary-detail-item">
            <span className="print-summary-detail-label">Cashier / Operator</span>
            <span className="print-summary-detail-value">{record.operator || "Unassigned Staff"}</span>
          </div>
          <div className="print-summary-detail-item">
            <span className="print-summary-detail-label">Registers / Tills</span>
            <span className="print-summary-detail-value">{record.rows.length} Tills Active</span>
          </div>
          <div className="print-summary-detail-item">
            <span className="print-summary-detail-label">Generated / Printed</span>
            <span className="print-summary-detail-value">{new Date().toLocaleDateString("en-GB")} {new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>
          </div>
        </div>
      </div>

      {/* Top Banner when Record is Locked */}
      {isLocked && (
        <div className="bg-amber-100/95 border-2 border-black text-amber-950 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="bg-amber-400 p-1.5 border-2 border-black text-black shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <div className="font-bold text-xs sm:text-sm uppercase tracking-wide flex items-center gap-1.5">
                <span>This Sheet is Saved &amp; Locked</span>
                <span className="text-[10px] font-mono bg-black text-amber-400 px-1.5 py-0.5 rounded font-bold">
                  FINALIZED
                </span>
              </div>
              <div className="text-xs text-zinc-700 font-medium">
                Protected against accidental edits. Click unlock to make changes.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={toggleLock}
            className="bg-black hover:bg-zinc-800 text-amber-400 font-bold text-xs uppercase tracking-wider px-3.5 py-1.5 border-2 border-black active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
          >
            <Unlock className="w-3.5 h-3.5" />
            Unlock Sheet to Edit
          </button>
        </div>
      )}

      {/* Editorial Title Banner */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between border-b-2 border-black pb-4 gap-4">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-500 mb-1">
            Financial Control & Audit
          </div>
          <h2 className="font-serif italic text-3xl sm:text-4xl font-bold text-black tracking-tight">
            Daily Till Reconciliation
          </h2>
          <p className="text-xs text-zinc-600 mt-1 font-medium">
            Delta Database Cashing Up Sheet — Audit Date:{" "}
            <span className="font-mono font-bold text-black">
              {formatToUKDate(record.date)}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="bg-amber-400 text-black px-1.5 py-0.5 rounded font-mono text-xs font-bold border border-black shadow-xs">
            A
          </span>
          <div className="flex items-center gap-1 bg-white border-2 border-black px-2 py-1">
            <input
              type="date"
              disabled={isLocked}
              value={record.date}
              onChange={(e) =>
                onChangeRecord({ ...record, date: e.target.value })
              }
              className="font-mono font-bold text-xs bg-transparent text-black focus:outline-none focus:bg-amber-50"
            />
            <span className="text-[10px] font-mono font-black px-1.5 py-0.2 bg-black text-amber-400 rounded">
              {getFinancialYear(record.date, financialYearFormat)}
            </span>
          </div>

          {/* Operator Database Field */}
          <div className="flex items-center gap-1 bg-white border-2 border-black px-2 py-1">
            <User className="w-3.5 h-3.5 text-black shrink-0" />
            <select
              disabled={isLocked}
              value={record.operator || ""}
              onChange={(e) => {
                if (e.target.value === "__MANAGE_OPERATORS__") {
                  setIsOperatorModalOpen(true);
                } else {
                  onChangeRecord({ ...record, operator: e.target.value });
                }
              }}
              className="font-mono font-bold text-xs bg-transparent text-black focus:outline-none cursor-pointer disabled:bg-zinc-100 max-w-[150px] truncate"
            >
              <option value="">-- Select Operator --</option>
              {record.operator && !operators.includes(record.operator) && (
                <option value={record.operator}>{record.operator}</option>
              )}
              {operators.map((op) => (
                <option key={op} value={op}>
                  {op}
                </option>
              ))}
              <option
                value="__MANAGE_OPERATORS__"
                className="font-bold text-amber-900 bg-amber-100"
              >
                ⚙️ Manage Operators...
              </option>
            </select>

            <button
              type="button"
              onClick={() => setIsOperatorModalOpen(true)}
              className="flex items-center gap-1 bg-black hover:bg-zinc-800 text-amber-400 font-bold text-[11px] px-2 py-0.5 border border-black cursor-pointer transition-colors shrink-0 ml-1"
              title="Edit staff roster and operators database"
            >
              <Users className="w-3 h-3 text-amber-400" />
              Edit Staff
            </button>
          </div>

          {/* Day Till Total and Day Online Sales Quick Reference Tokens */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div
              className="flex items-center gap-1 bg-white border-2 border-black px-2 py-1 shadow-xs"
              title={`Day Till Total: ${formatCurrency(totals.totalCol3Expected)} (Sys Col 3 Expected Takings, Tills 1-5 only)`}
            >
              <span className="text-[9px] font-mono font-black uppercase text-zinc-600">Till Total (1-5):</span>
              <span className="font-mono font-bold text-xs text-black">{formatCurrency(totals.totalCol3Expected)}</span>
            </div>
            {onlineSalesRow && (
              <div
                className="flex items-center gap-1 bg-sky-100 border-2 border-sky-600 px-2 py-1 shadow-xs text-sky-950"
                title={`Day Online Sales: ${formatCurrency(onlineSalesRow.col2ExpectedCard || 0)} (Card only • Separate from till drawer)`}
              >
                <Globe className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                <span className="text-[9px] font-mono font-black uppercase text-sky-900">Day Online:</span>
                <span className="font-mono font-black text-xs text-sky-950">{formatCurrency(onlineSalesRow.col2ExpectedCard || 0)}</span>
              </div>
            )}
            {onlineSalesRow && (
              <div
                className="flex items-center gap-1 bg-emerald-100 border-2 border-emerald-600 px-2 py-1 shadow-xs text-emerald-950"
                title={`Combined Business Day Total: ${formatCurrency((totals.totalCol3Expected || 0) + (onlineSalesRow.col2ExpectedCard || 0))} (Tills 1-5 + Online Card Sales)`}
              >
                <span className="text-[9px] font-mono font-black uppercase text-emerald-900">Combined Day:</span>
                <span className="font-mono font-black text-xs text-emerald-950">{formatCurrency((totals.totalCol3Expected || 0) + (onlineSalesRow.col2ExpectedCard || 0))}</span>
              </div>
            )}
            {onlineSalesRow && (
              <div
                className="flex items-center gap-1 bg-sky-100 border-2 border-sky-600 px-2 py-1 shadow-xs text-sky-950 cursor-pointer hover:bg-sky-200 transition-colors"
                onClick={onOpenWeeklyReport}
                title={`Week Online Sales: ${formatCurrency(weekOnlineSalesTotal)} (Click to view Weekly Report)`}
              >
                <Globe className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                <span className="text-[9px] font-mono font-black uppercase text-sky-900">Week Online:</span>
                <span className="font-mono font-black text-xs text-sky-950">{formatCurrency(weekOnlineSalesTotal)}</span>
              </div>
            )}
          </div>

        <div className="flex flex-wrap items-center gap-1.5 ml-auto">
          {/* Recalculate Page Values Button */}
          {onRecalculatePageValues && (
            <button
              onClick={onRecalculatePageValues}
              className="flex items-center gap-1 bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs px-2 py-1 border-2 border-black shadow-[1px_1px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 transition-all cursor-pointer"
              title="Recalculate all row totals and page variances"
            >
              <RefreshCw className="w-3 h-3 text-black" />
              Recalc
            </button>
          )}

          {/* Desktop Calculator Toolbar Button */}
          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              setSelectedTillIndex(0);
              setCalcTargetField("col1ExpectedCash");
              setCalcModalOpen(true);
            }}
            className="flex items-center gap-1 bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs px-2 py-1 border-2 border-black shadow-[1px_1px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 transition-all cursor-pointer"
            title="Open Desktop Calculator"
          >
            <Calculator className="w-3 h-3 text-black" />
            Calc
          </button>

          {/* Print & Export Segmented Group */}
          <div className="flex items-center bg-black border-2 border-black p-0.5 shadow-[1px_1px_0px_0px_rgba(0,0,0,1)]">
            <button
              onClick={() => setIsPrintModalOpen(true)}
              className="flex items-center gap-1 px-2 py-0.5 text-xs font-bold text-amber-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
              title="Print current day sheet"
            >
              <Printer className="w-3 h-3 text-amber-400" />
              Print
            </button>
            {onOpenMonthSheetReport && (
              <>
                <span className="w-px h-3.5 bg-zinc-700" />
                <button
                  type="button"
                  onClick={onOpenMonthSheetReport}
                  className="flex items-center gap-1 px-2 py-0.5 text-xs font-bold text-sky-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                  title="Monthly Cashing Sheet (Daily Report format with custom dates)"
                >
                  <Calendar className="w-3 h-3 text-sky-400" />
                  Month
                </button>
              </>
            )}
            <span className="w-px h-3.5 bg-zinc-700" />
            <button
              type="button"
              onClick={() => setIsThermalModalOpen(true)}
              className="flex items-center gap-1 px-2 py-0.5 text-xs font-bold text-amber-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
              title="Print-friendly POS slip"
            >
              <Receipt className="w-3 h-3 text-amber-400" />
              Slip
            </button>
            <span className="w-px h-3.5 bg-zinc-700" />
            <button
              onClick={handleExportPDF}
              disabled={isExportingPDF}
              className="flex items-center gap-1 px-2 py-0.5 text-xs font-bold text-emerald-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50"
              title="Export current day sheet to PDF"
            >
              {isExportingPDF ? (
                <Loader2 className="w-3 h-3 animate-spin text-emerald-400" />
              ) : (
                <FileText className="w-3 h-3 text-emerald-400" />
              )}
              PDF
            </button>
          </div>

          {/* Backup Button */}
          {onBackupJSON && (
            <button
              type="button"
              onClick={onBackupJSON}
              className="flex items-center gap-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-2 py-1 border-2 border-black shadow-[1px_1px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 transition-all cursor-pointer"
              title="Quick backup to JSON file"
            >
              <Download className="w-3 h-3 text-white" />
              <span>Backup</span>
            </button>
          )}

          {/* Status Badge - Clickable Toggle */}
          <button
            type="button"
            onClick={toggleLock}
            title={isLocked ? "Sheet is Locked. Click to Unlock for edits." : "Sheet is Unlocked. Click to Lock and prevent edits."}
            className={`text-xs px-2.5 py-1 font-bold uppercase tracking-wider border-2 transition-all cursor-pointer active:scale-95 ${
              isLocked
                ? "bg-amber-400 border-black text-black hover:bg-amber-300"
                : "bg-white border-black text-emerald-800 hover:bg-emerald-50"
            } flex items-center gap-1.5`}
          >
            {isLocked ? (
              <>
                <Lock className="w-3.5 h-3.5" />
                <span>Locked (Unlock)</span>
              </>
            ) : (
              <>
                <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                <span>Editable (Lock)</span>
              </>
            )}
          </button>

          {/* Quick Save Sheet Button in Header */}
          <button
            type="button"
            onClick={handleSave}
            title={isLocked ? "Sheet is Saved & Locked" : "Save & Lock current sheet to cloud & device"}
            className={`text-xs px-3 py-1 font-black uppercase tracking-wider border-2 transition-all cursor-pointer active:scale-95 shadow-[1px_1px_0px_0px_rgba(0,0,0,1)] ${
              isLocked
                ? "bg-emerald-600 border-black text-white hover:bg-emerald-700"
                : "bg-red-600 border-black text-white hover:bg-red-700"
            } flex items-center gap-1.5`}
          >
            {isLocked ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-200" />
                <span>Saved</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5 text-amber-300" />
                <span>Save Sheet</span>
              </>
            )}
          </button>
        </div>
        </div>
      </div>

      {/* Top Banner Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 border-2 border-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-600 mb-1">
            <span>Till Totals (Expected)</span>
            <Scale className="w-4 h-4 text-black" />
          </div>
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <p className="text-2xl font-mono font-bold text-black">
              {formatCurrency(totals.totalCol3Expected)}
            </p>
            {onlineSalesRow && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-mono font-black bg-sky-100 text-sky-950 border border-sky-400 px-2 py-0.5 rounded shadow-2xs"
                  title={`Day Online Sales: ${formatCurrency(onlineSalesRow.col2ExpectedCard || 0)} (Card only • Separate from till drawer)`}
                >
                  <Globe className="w-3.5 h-3.5 text-sky-700" />
                  <span>Day: {formatCurrency(onlineSalesRow.col2ExpectedCard || 0)}</span>
                </span>
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-mono font-black bg-sky-100 text-sky-950 border border-sky-400 px-2 py-0.5 rounded shadow-2xs cursor-pointer hover:bg-sky-200 transition-colors"
                  onClick={onOpenWeeklyReport}
                  title={`Week Online Sales: ${formatCurrency(weekOnlineSalesTotal)} (Click to view Weekly Report)`}
                >
                  <Globe className="w-3.5 h-3.5 text-sky-700" />
                  <span>Week: {formatCurrency(weekOnlineSalesTotal)}</span>
                </span>
              </div>
            )}
          </div>
          <p className="text-[11px] font-mono text-zinc-500 mt-1">
            Cash: {formatCurrency(totals.totalCol1Cash)} | Card:{" "}
            {formatCurrency(totals.totalCol2Card)}
          </p>
        </div>

        <div className="bg-white p-5 border-2 border-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-600 mb-1">
            <span>Actual Counted</span>
            <CheckCircle2 className="w-4 h-4 text-black" />
          </div>
          <p className="text-2xl font-mono font-bold text-black">
            {formatCurrency(totals.totalCol7Actual)}
          </p>
          <p className="text-[11px] font-mono text-zinc-500 mt-1">
            Banked: {formatCurrency(totals.totalCol4Banking)} | Float:{" "}
            {formatCurrency(totals.totalCol5Float)}
          </p>
        </div>

        {/* Net Variance / Total Variance Card */}
        <div
          data-total-variance="true"
          className="bg-white p-5 border-2 border-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] total-variance-highlight"
        >
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-600 mb-1">
            <span className="font-extrabold text-black">
              Total Variance / Till Difference
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 border total-variance-badge ${
                totals.totalVariance < 0
                  ? "bg-rose-100 border-rose-600 text-rose-800"
                  : totals.totalVariance > 0
                    ? "bg-emerald-100 border-emerald-600 text-emerald-900"
                    : "bg-zinc-100 border-zinc-400 text-black"
              }`}
            >
              {totals.totalVariance < 0 ? (
                <TrendingDown className="w-3 h-3 text-rose-600 shrink-0" />
              ) : totals.totalVariance > 0 ? (
                <TrendingUp className="w-3 h-3 text-emerald-700 shrink-0" />
              ) : (
                <CheckCircle2 className="w-3 h-3 text-black shrink-0" />
              )}
              {totals.totalVariance < 0
                ? "Short"
                : totals.totalVariance > 0
                  ? "Over"
                  : "Balanced"}
            </span>
          </div>
          <p
            className={`text-2xl sm:text-3xl font-mono font-black ${
              totals.totalVariance < 0
                ? "text-rose-600"
                : totals.totalVariance > 0
                  ? "text-emerald-700"
                  : "text-black"
            }`}
          >
            {formatCurrency(totals.totalVariance, true)}
          </p>
          <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-600 mt-1">
            {totals.totalVariance === 0
              ? "Balanced (Till Reconciled)"
              : totals.totalVariance > 0
                ? "Cash Over (+)"
                : "Cash Short (-)"}
          </p>
        </div>

        <div className="bg-black text-white p-5 border-2 border-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] flex flex-col justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-400 mb-1">
              Audit Record ID
            </div>
            <p className="font-mono text-sm text-zinc-300 truncate">
              {record.id || "Current Entry"}
            </p>
          </div>
          <div className="mt-3 pt-2 border-t border-zinc-800 flex items-center justify-between text-xs">
            <span className="text-zinc-400 uppercase tracking-wider text-[10px] font-bold">
              Rows Audited
            </span>
            <span className="font-mono font-bold text-amber-400">
              {record.rows.length} Tills
            </span>
          </div>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-white border-2 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] overflow-hidden">
        {/* Table Header Controls */}
        <div className="p-4 bg-zinc-100 border-b-2 border-black flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h3 className="font-serif italic font-bold text-lg text-black">
              Register Audit Detail
            </h3>

            {/* Mobile View Toggle */}
            <div className="flex md:hidden items-center border-2 border-black bg-white p-0.5 text-xs font-bold">
              <button
                onClick={() => setMobileViewMode("cards")}
                className={`px-2 py-0.5 ${
                  mobileViewMode === "cards"
                    ? "bg-amber-400 text-black"
                    : "text-zinc-600"
                }`}
              >
                Cards
              </button>
              <button
                onClick={() => setMobileViewMode("table")}
                className={`px-2 py-0.5 ${
                  mobileViewMode === "table"
                    ? "bg-amber-400 text-black"
                    : "text-zinc-600"
                }`}
              >
                Table
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onPrevRecord}
              className="p-1.5 bg-white border-2 border-black hover:bg-zinc-100 text-black active:scale-95 transition-all cursor-pointer"
              title="Previous Day"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={onNextRecord}
              className="p-1.5 bg-white border-2 border-black hover:bg-zinc-100 text-black active:scale-95 transition-all cursor-pointer"
              title="Next Day"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <div className="h-5 w-px bg-zinc-400 mx-1" />

            {/* Undo Changes Button */}
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo || isLocked}
              className={`flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider px-3 py-1.5 border-2 active:scale-95 transition-all cursor-pointer ${
                canUndo && !isLocked
                  ? "bg-zinc-100 hover:bg-zinc-200 text-black border-black shadow-xs"
                  : "bg-zinc-100 text-zinc-400 border-zinc-300 opacity-60 cursor-not-allowed"
              }`}
              title={
                isLocked
                  ? "Unlock sheet to undo changes"
                  : canUndo
                  ? "Undo recent changes on this sheet (Ctrl+Z)"
                  : "No changes to undo"
              }
            >
              <Undo2 className="w-3.5 h-3.5 text-zinc-700" />
              <span>Undo Changes</span>
            </button>

            {/* Lock / Unlock Toggle Button */}
            <button
              type="button"
              onClick={toggleLock}
              className={`flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider px-3 py-1.5 border-2 border-black active:scale-95 transition-all cursor-pointer ${
                isLocked
                  ? "bg-amber-400 hover:bg-amber-300 text-black shadow-xs font-black"
                  : "bg-white hover:bg-zinc-100 text-black shadow-xs"
              }`}
              title={
                isLocked
                  ? "Sheet is Locked. Click to Unlock for edits."
                  : "Sheet is Unlocked. Click to Lock and prevent edits."
              }
            >
              {isLocked ? (
                <>
                  <Unlock className="w-3.5 h-3.5 text-black" />
                  <span>Unlock Sheet to Edit</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 text-black" />
                  <span>Lock Sheet</span>
                </>
              )}
            </button>

            {/* Date Goto Button */}
            <button
              type="button"
              onClick={() => setIsGoToDateModalOpen(true)}
              className="flex items-center gap-1.5 bg-black hover:bg-zinc-800 text-amber-400 text-xs font-bold uppercase tracking-wider px-3 py-1.5 border-2 border-black active:scale-95 transition-all cursor-pointer"
              title="Go to specific date sheet"
            >
              <Calendar className="w-3.5 h-3.5 text-amber-400" />
              <span>Go to Date</span>
            </button>

            <button
              onClick={handleSave}
              className={`flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider px-3.5 py-1.5 border-2 border-black active:scale-95 transition-all cursor-pointer ${
                isLocked
                  ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                  : "bg-black hover:bg-zinc-800 text-white"
              }`}
              title={isLocked ? "Sheet is finalized and locked" : "Save and lock current sheet"}
            >
              {isLocked ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-200" />
                  <span>✓ Saved &amp; Locked</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5 text-amber-400" />
                  <span>Save Sheet</span>
                </>
              )}
            </button>

            <button
              onClick={onAddRecord}
              className="flex items-center gap-1.5 bg-white hover:bg-zinc-100 text-black text-xs font-bold uppercase tracking-wider px-3 py-1.5 border-2 border-black active:scale-95 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Entry
            </button>

            <button
              onClick={onOpenRecordsList}
              className="flex items-center gap-1.5 bg-white hover:bg-amber-50 text-black text-xs font-bold uppercase tracking-wider px-3 py-1.5 border-2 border-black active:scale-95 transition-all cursor-pointer"
            >
              <List className="w-3.5 h-3.5" />
              Archive
            </button>

            <button
              onClick={onOpenWeeklyReport}
              className="flex items-center gap-1.5 bg-white hover:bg-amber-50 text-black text-xs font-bold uppercase tracking-wider px-3 py-1.5 border-2 border-black active:scale-95 transition-all cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Weekly
            </button>

            <button
              onClick={onExportExcel}
              className="flex items-center gap-1.5 bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold uppercase tracking-wider px-3 py-1.5 border-2 border-black active:scale-95 transition-all cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {/* ========================================================= */}
        {/* TOP SECTION: ONLINE SALES (Completely Separate) */}
        {/* ========================================================= */}
        {onlineSalesRow && onlineSalesIdx >= 0 && (
          <div
            data-online-sales="true"
            data-row-type="online-sales"
            className="online-sales-section mx-4 mt-4 p-4 bg-white border-2 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] print:shadow-none print:m-0 print:p-2"
          >
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-3 border-b-2 border-black">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-black text-amber-400 border border-black shadow-xs shrink-0">
                  <Globe className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-lg font-black text-black uppercase tracking-wide">
                      Online Sales
                    </h2>
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-sky-100 text-sky-950 border border-sky-400 px-2 py-0.5 rounded">
                      Card Settlement &amp; VAT
                    </span>
                  </div>
                  <p className="text-xs text-zinc-600 hidden sm:block">
                    E-Commerce and direct online card takings (card only • no float or cash drawer)
                  </p>
                </div>
              </div>

              {/* Status */}
              <div className="flex items-center gap-2 text-xs">
                {Math.abs((onlineSalesRow.col2ExpectedCard || 0) - (onlineSalesRow.col6ActualCard || 0)) < 0.005 ? (
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-800 bg-emerald-100 border border-emerald-500 px-2.5 py-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Card Takings Match ({formatCurrency(onlineSalesRow.col2ExpectedCard || 0)})</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-bold text-amber-900 bg-amber-100 border border-amber-500 px-2.5 py-1">
                    <TrendingDown className="w-3.5 h-3.5 text-amber-700" />
                    <span>
                      Diff: £{((onlineSalesRow.col6ActualCard || 0) - (onlineSalesRow.col2ExpectedCard || 0)).toFixed(2)}
                    </span>
                  </span>
                )}
              </div>
            </div>

            {/* Online Sales Fields Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {/* Sys Card (2) */}
              <div className="bg-sky-50 p-2.5 border-2 border-sky-300 rounded flex flex-col justify-between">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-xs text-sky-900">Sys Card (2)</span>
                  {!isLocked && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => handleOpenCalcForField(onlineSalesIdx, "col2ExpectedCard")}
                      className="bg-sky-400 text-black px-1.5 py-0.5 hover:bg-sky-300 border border-black shadow-xs font-bold text-[10px] flex items-center gap-0.5 cursor-pointer active:scale-95 transition-all"
                      title="Open Slips Adder / Calculator for Online Card Takings"
                    >
                      <Calculator className="w-2.5 h-2.5" />
                      <span>Calc</span>
                    </button>
                  )}
                </div>
                <div className="bg-white border-2 border-sky-400 px-2 py-1 flex items-center rounded">
                  <span className="text-sky-700 font-bold mr-1 text-xs">£</span>
                  <DecimalInput
                    disabled={isLocked}
                    value={onlineSalesRow.col2ExpectedCard}
                    onChange={(val) => handleRowNumericChange(onlineSalesIdx, "col2ExpectedCard", val)}
                    placeholder="0.00"
                    className="w-full text-right font-mono font-bold text-sky-950 focus:outline-none text-sm"
                  />
                </div>
              </div>

              {/* Sys Total (3) */}
              <div className="bg-sky-50 p-2.5 border-2 border-sky-300 rounded flex flex-col justify-between">
                <span className="font-bold text-xs text-sky-900 mb-1">Sys Total (3)</span>
                <div className="bg-sky-200 border-2 border-sky-400 text-sky-950 px-2 py-1 text-right font-mono font-bold text-sm rounded truncate">
                  {formatCurrency(onlineSalesRow.col2ExpectedCard || 0)}
                </div>
              </div>

              {/* Card PDQ (6) */}
              <div className="bg-sky-50 p-2.5 border-2 border-sky-300 rounded flex flex-col justify-between">
                <span className="font-bold text-xs text-sky-900 mb-1">Card PDQ (6)</span>
                <div className="bg-white border-2 border-sky-400 px-2 py-1 flex items-center rounded">
                  <span className="text-sky-700 font-bold mr-1 text-xs">£</span>
                  <DecimalInput
                    disabled={isLocked}
                    value={onlineSalesRow.col6ActualCard}
                    onChange={(val) => handleRowNumericChange(onlineSalesIdx, "col6ActualCard", val)}
                    placeholder="0.00"
                    className="w-full text-right font-mono font-bold text-sky-950 focus:outline-none text-sm"
                  />
                </div>
              </div>

              {/* Counted Total (7) */}
              <div className="bg-sky-50 p-2.5 border-2 border-sky-300 rounded flex flex-col justify-between">
                <span className="font-bold text-xs text-sky-900 mb-1">Count Total (7)</span>
                <div className="bg-sky-200 border-2 border-sky-400 text-sky-950 px-2 py-1 text-right font-mono font-bold text-sm rounded truncate">
                  {formatCurrency(onlineSalesRow.col6ActualCard || 0)}
                </div>
              </div>

              {/* VAT Field (8) */}
              <div className="bg-sky-50 p-2.5 border-2 border-sky-300 rounded flex flex-col justify-between col-span-2 sm:col-span-1">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-xs text-sky-900">VAT Value (8)</span>
                  <span className="text-[9px] font-black uppercase tracking-tight text-sky-900 bg-sky-200 px-1 py-0.5 rounded border border-sky-400">
                    VAT
                  </span>
                </div>
                <div className="bg-white border-2 border-sky-400 px-2 py-1 flex items-center rounded">
                  <span className="text-sky-700 font-bold mr-1 text-xs">£</span>
                  <DecimalInput
                    disabled={isLocked}
                    value={onlineSalesRow.vat || 0}
                    onChange={(val) => handleRowNumericChange(onlineSalesIdx, "vat", val)}
                    placeholder="0.00"
                    className="w-full text-right font-mono font-bold text-sky-950 focus:outline-none text-sm"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Section Heading: Normal Sales (Till Registers) */}
        <div className="mx-4 mt-4 mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1 bg-black text-amber-400 border border-black shadow-xs">
              <Store className="w-3.5 h-3.5" />
            </div>
            <h2 className="text-sm sm:text-base font-black text-black tracking-wide uppercase">
              Normal Sales (Till Registers)
            </h2>
            <span className="text-[10px] font-bold bg-zinc-200 text-black px-2 py-0.5 border border-black">
              Physical In-Store Registers
            </span>
          </div>
        </div>

        {/* Mobile Cards View */}
        <div
          className={`mobile-cards-container ${mobileViewMode === "cards" ? "block md:hidden" : "hidden"} mx-4 mb-4 p-4 space-y-4 bg-zinc-50 border-2 border-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] print:hidden`}
        >
          {record.rows.map((row, idx) => {
            if (row.isOnlineOrders) {
              // Online Sales is rendered in the dedicated top section
              return null;
            }

            if (row.isYard) {
              const yardVar = row.customVariance || 0;
              return (
                <div
                  key={row.id || idx}
                  className="bg-amber-50 p-4 border-2 border-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] space-y-2"
                >
                  <div className="flex items-center justify-between border-b-2 border-black pb-2">
                    <span className="font-serif italic font-bold text-lg text-black">
                      {row.name}
                    </span>
                    <span className="text-xs font-bold uppercase tracking-wider text-zinc-600">
                      Special Adjustment
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs font-bold text-black">
                      Variance (Difference):
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      disabled={isLocked}
                      value={yardVar === 0 ? "" : yardVar}
                      onChange={(e) =>
                        handleRowValueChange(
                          idx,
                          "customVariance",
                          e.target.value,
                        )
                      }
                      placeholder="0.00"
                      className="w-28 text-right font-mono font-bold bg-white border-2 border-black p-1.5 text-sm"
                    />
                  </div>
                </div>
              );
            }

            const expTotal = getRowExpectedTotal(row);
            const actTotal = getRowActualTotal(row);
            const variance = getRowVariance(row, record, allRecords);

            return (
              <div
                key={row.id || idx}
                className="bg-white p-4 border-2 border-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] space-y-3"
              >
                <div className="flex items-center justify-between border-b-2 border-black pb-2">
                  <span className="font-serif italic font-bold text-lg text-black">
                    {row.name}
                  </span>
                  {!isLocked && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => handleOpenCalc(idx)}
                      className="flex items-center gap-1 text-xs font-bold bg-amber-400 border border-black px-2 py-1 shadow-xs"
                    >
                      <Calculator className="w-3.5 h-3.5" /> Cash Calc
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-bold text-zinc-600">
                        <span className="bg-amber-400 text-black px-1 rounded font-mono mr-1">
                          B
                        </span>
                        Sys Cash (1)
                      </label>
                      <span
                        className="text-[9px] font-mono font-bold text-zinc-800 bg-zinc-200 border border-zinc-300 px-1.5 py-0.5 rounded select-none pointer-events-none"
                        title="Protected field: Yesterday's Float"
                      >
                        Yest: £
                        {getYesterdayFloat(row, record, allRecords).toFixed(2)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <DecimalInput
                        disabled={isLocked}
                        value={row.col1ExpectedCash}
                        onChange={(val) =>
                          handleRowNumericChange(idx, "col1ExpectedCash", val)
                        }
                        placeholder="0.00"
                        className="w-full text-right font-mono font-bold bg-zinc-50 border-2 border-black p-1.5"
                      />
                      {!isLocked && (
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() =>
                            handleOpenCalcForField(idx, "col1ExpectedCash")
                          }
                          title="Open Calculator for Sys Cash (1)"
                          className="bg-amber-400 hover:bg-amber-300 text-black p-1.5 border border-black shadow-xs shrink-0 cursor-pointer"
                        >
                          <Calculator className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-zinc-600 block mb-1">
                      <span className="bg-amber-400 text-black px-1 rounded font-mono mr-1">
                        C
                      </span>
                      Sys Card (2)
                    </label>
                    <div className="flex items-center gap-1">
                      <DecimalInput
                        disabled={isLocked}
                        value={row.col2ExpectedCard}
                        onChange={(val) =>
                          handleRowNumericChange(idx, "col2ExpectedCard", val)
                        }
                        placeholder="0.00"
                        className="w-full text-right font-mono font-bold bg-zinc-50 border-2 border-black p-1.5"
                      />
                      {!isLocked && (
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() =>
                            handleOpenCalcForField(idx, "col2ExpectedCard")
                          }
                          title="Open Slips Adder / Calculator for Sys Card (2)"
                          className="bg-amber-400 hover:bg-amber-300 text-black p-1.5 border border-black shadow-xs shrink-0 cursor-pointer"
                        >
                          <Calculator className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="bg-zinc-100 border border-black p-2 flex justify-between items-center text-xs font-mono font-bold">
                  <span>
                    <span className="bg-amber-400 text-black px-1 rounded font-mono mr-1">
                      D
                    </span>
                    Sys Total (3):
                  </span>
                  <span>{formatCurrency(expTotal)}</span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-xs">
                  <div>
                    <label className="text-[9px] font-bold text-zinc-600 block mb-1 truncate">
                      <span className="bg-amber-400 text-black px-1 rounded font-mono mr-0.5">
                        E
                      </span>
                      Banking (4)
                    </label>
                    <div className="flex items-center gap-0.5">
                      <DecimalInput
                        disabled={isLocked}
                        value={row.col4BankingCash}
                        onChange={(val) =>
                          handleRowNumericChange(idx, "col4BankingCash", val)
                        }
                        placeholder="0.00"
                        className="w-full text-right font-mono font-bold bg-zinc-50 border-2 border-black p-1 text-xs"
                      />
                      {!isLocked && (
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() =>
                            handleOpenCalcForField(idx, "col4BankingCash")
                          }
                          title="Count Cash for Banking (4)"
                          className="bg-amber-400 hover:bg-amber-300 text-black p-1 border border-black shadow-xs shrink-0 cursor-pointer"
                        >
                          <Calculator className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="text-[9px] font-bold text-zinc-600 block mb-1 truncate">
                      <span className="bg-amber-400 text-black px-1 rounded font-mono mr-0.5">
                        F
                      </span>
                      Float (5)
                    </label>
                    <div className="flex items-center gap-0.5">
                      <DecimalInput
                        disabled={isLocked}
                        value={row.col5FloatCash}
                        onChange={(val) =>
                          handleRowNumericChange(idx, "col5FloatCash", val)
                        }
                        placeholder="0.00"
                        className="w-full text-right font-mono font-bold bg-zinc-50 border-2 border-black p-1 text-xs"
                      />
                      {!isLocked && (
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() =>
                            handleOpenCalcForField(idx, "col5FloatCash")
                          }
                          title="Count Cash for Float (5)"
                          className="bg-amber-400 hover:bg-amber-300 text-black p-1 border border-black shadow-xs shrink-0 cursor-pointer"
                        >
                          <Calculator className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="text-[9px] font-bold text-zinc-600 block mb-1 truncate">
                      <span className="bg-amber-400 text-black px-1 rounded font-mono mr-0.5">
                        G
                      </span>
                      Card (6)
                    </label>
                    <DecimalInput
                      disabled={isLocked}
                      value={row.col6ActualCard}
                      onChange={(val) =>
                        handleRowNumericChange(idx, "col6ActualCard", val)
                      }
                      placeholder="0.00"
                      className="w-full text-right font-mono font-bold bg-zinc-200 border-2 border-black p-1 text-xs"
                    />
                  </div>
                </div>

                <div className="bg-zinc-100 border border-black p-2 flex justify-between items-center text-xs font-mono font-bold">
                  <span>
                    <span className="bg-amber-400 text-black px-1 rounded font-mono mr-1">
                      H
                    </span>
                    Counted Total (7):
                  </span>
                  <span>{formatCurrency(actTotal)}</span>
                </div>

                <div className="border-2 border-black p-2 flex justify-between items-center text-xs font-bold">
                  <span className="flex items-center gap-1">
                    <span className="bg-amber-400 text-black px-1 rounded font-mono text-[10px]">
                      I
                    </span>
                    Variance (8):
                  </span>
                  <span
                    className={`font-mono ${
                      variance < 0
                        ? "text-rose-600"
                        : variance > 0
                          ? "text-emerald-700"
                          : "text-black"
                    }`}
                  >
                    {formatCurrency(variance, true)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Table Content */}
        <div
          className={`tills-table-container ${mobileViewMode === "table" ? "block" : "hidden md:block"} mx-4 mb-4 overflow-x-auto border-2 border-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] print:block print:overflow-visible print:m-0 print:shadow-none`}
        >
          <table className="w-full min-w-[960px] xl:min-w-full text-left text-xs sm:text-sm border-collapse">
            <thead className="bg-black text-white border-b-2 border-black text-xs font-sans">
              <tr>
                <th className="py-2.5 px-3 lg:px-4 font-bold">Register</th>
                <th className="py-2.5 px-2 lg:px-3 text-right font-bold">
                  <span className="bg-amber-400 text-black px-1 py-0.5 rounded font-mono text-[10px] mr-1">
                    B
                  </span>
                  System Cash (1)
                </th>
                <th className="py-2.5 px-2 lg:px-3 text-right font-bold">
                  <span className="bg-amber-400 text-black px-1 py-0.5 rounded font-mono text-[10px] mr-1">
                    C
                  </span>
                  System Card (2)
                </th>
                <th className="py-2.5 px-2 lg:px-3 text-right font-bold bg-zinc-900 text-amber-400">
                  <span className="bg-amber-400 text-black px-1 py-0.5 rounded font-mono text-[10px] mr-1">
                    D
                  </span>
                  System Total (3)
                </th>
                <th className="py-2.5 px-2 lg:px-3 text-right font-bold">
                  <span className="bg-amber-400 text-black px-1 py-0.5 rounded font-mono text-[10px] mr-1">
                    E
                  </span>
                  Banking Cash (4)
                </th>
                <th className="py-2.5 px-2 lg:px-3 text-right font-bold">
                  <span className="bg-amber-400 text-black px-1 py-0.5 rounded font-mono text-[10px] mr-1">
                    F
                  </span>
                  Float Cash (5)
                </th>
                <th className="py-2.5 px-2 lg:px-3 text-right font-bold">
                  <span className="bg-amber-400 text-black px-1 py-0.5 rounded font-mono text-[10px] mr-1">
                    G
                  </span>
                  Card PDQ (6)
                </th>
                <th className="py-2.5 px-2 lg:px-3 text-right font-bold bg-zinc-900 text-amber-400">
                  <span className="bg-amber-400 text-black px-1 py-0.5 rounded font-mono text-[10px] mr-1">
                    H
                  </span>
                  Counted Total (7)
                </th>
                <th className="py-2.5 px-3 lg:px-4 text-right font-bold w-32 md:w-36">
                  <span className="bg-amber-400 text-black px-1 py-0.5 rounded font-mono text-[10px] mr-1">
                    I
                  </span>
                  Variance (8)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-black font-medium">
              {record.rows.map((row, idx) => {
                if (row.isOnlineOrders) {
                  // Online Sales is rendered in the dedicated top section
                  return null;
                }

                if (row.isYard) {
                  return (
                    <tr
                      key={row.id || idx}
                      className="bg-amber-100/60 font-medium border-y border-black"
                    >
                      <td
                        colSpan={9}
                        className="py-3 px-4 font-serif italic font-bold text-black"
                      >
                        {row.name}
                      </td>
                    </tr>
                  );
                }

                const expTotal = getRowExpectedTotal(row);
                const actTotal = getRowActualTotal(row);
                const variance = getRowVariance(row, record, allRecords);

                return (
                  <tr
                    key={row.id || idx}
                    data-till-row="true"
                    className="till-row hover:bg-zinc-50 transition-colors print:table-row"
                  >
                    <td className="py-3 px-4 font-bold text-black flex items-center justify-between">
                      <span className="font-sans">{row.name}</span>
                      {!isLocked && (
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => handleOpenCalc(idx)}
                          title="Open Cash Calculator"
                          className="text-zinc-500 hover:text-black p-1 rounded transition-colors"
                        >
                          <Calculator className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>

                    {/* Col 1 */}
                    <td className="py-2 px-2 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <div
                          className="bg-zinc-100 text-zinc-800 border border-zinc-300 rounded px-1.5 py-0.5 text-right font-mono text-[10px] shrink-0 select-none pointer-events-none"
                          title="Protected field: Yesterday's Float (5)"
                        >
                          <span className="text-[8px] text-zinc-500 block font-sans font-bold uppercase leading-none">
                            Yest Float
                          </span>
                          <span className="font-bold text-zinc-800">
                            £
                            {getYesterdayFloat(row, record, allRecords).toFixed(
                              2,
                            )}
                          </span>
                        </div>
                        <DecimalInput
                          disabled={isLocked}
                          value={row.col1ExpectedCash}
                          onChange={(val) =>
                            handleRowNumericChange(idx, "col1ExpectedCash", val)
                          }
                          placeholder="0.00"
                          className="w-20 text-right font-mono font-semibold bg-zinc-50 border border-zinc-300 px-1.5 py-1 text-black focus:outline-none focus:border-black focus:bg-white text-xs"
                        />
                        {!isLocked && (
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={() =>
                              handleOpenCalcForField(idx, "col1ExpectedCash")
                            }
                            title="Open Calculator for Sys Cash (1)"
                            className="bg-amber-400 hover:bg-amber-300 text-black p-1 border border-black shadow-xs shrink-0 cursor-pointer"
                          >
                            <Calculator className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>

                    {/* Col 2 */}
                    <td className="py-2 px-2 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <DecimalInput
                          disabled={isLocked}
                          value={row.col2ExpectedCard}
                          onChange={(val) =>
                            handleRowNumericChange(idx, "col2ExpectedCard", val)
                          }
                          placeholder="0.00"
                          className="w-20 text-right font-mono font-semibold bg-zinc-50 border border-zinc-300 px-1.5 py-1 text-black focus:outline-none focus:border-black focus:bg-white text-xs"
                        />
                        {!isLocked && (
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={() =>
                              handleOpenCalcForField(idx, "col2ExpectedCard")
                            }
                            title="Open Slips Adder / Calculator for Sys Card (2)"
                            className="bg-amber-400 hover:bg-amber-300 text-black p-1 border border-black shadow-xs shrink-0 cursor-pointer"
                          >
                            <Calculator className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>

                    {/* Col 3 */}
                    <td className="py-2 px-3 text-right font-mono font-bold bg-zinc-100 border-x border-zinc-200">
                      {formatCurrency(expTotal)}
                    </td>

                    {/* Col 4 */}
                    <td className="py-2 px-2 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <DecimalInput
                          disabled={isLocked}
                          value={row.col4BankingCash}
                          onChange={(val) =>
                            handleRowNumericChange(idx, "col4BankingCash", val)
                          }
                          placeholder="0.00"
                          className="w-20 text-right font-mono font-semibold bg-zinc-50 border border-zinc-300 px-1.5 py-1 text-black focus:outline-none focus:border-black focus:bg-white text-xs"
                        />
                        {!isLocked && (
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={() =>
                              handleOpenCalcForField(idx, "col4BankingCash")
                            }
                            title="Count Cash for Banking (4)"
                            className="bg-amber-400 hover:bg-amber-300 text-black p-1 border border-black shadow-xs shrink-0 cursor-pointer"
                          >
                            <Calculator className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>

                    {/* Col 5 */}
                    <td className="py-2 px-2 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <DecimalInput
                          disabled={isLocked}
                          value={row.col5FloatCash}
                          onChange={(val) =>
                            handleRowNumericChange(idx, "col5FloatCash", val)
                          }
                          placeholder="0.00"
                          className="w-20 text-right font-mono font-semibold bg-zinc-50 border border-zinc-300 px-1.5 py-1 text-black focus:outline-none focus:border-black focus:bg-white text-xs"
                        />
                        {!isLocked && (
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={() =>
                              handleOpenCalcForField(idx, "col5FloatCash")
                            }
                            title="Count Cash for Float (5)"
                            className="bg-amber-400 hover:bg-amber-300 text-black p-1 border border-black shadow-xs shrink-0 cursor-pointer"
                          >
                            <Calculator className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>

                    {/* Col 6 */}
                    <td className="py-2 px-3 text-right">
                      <DecimalInput
                        disabled={isLocked}
                        value={row.col6ActualCard}
                        onChange={(val) =>
                          handleRowNumericChange(idx, "col6ActualCard", val)
                        }
                        placeholder="0.00"
                        className="w-24 text-right font-mono font-semibold bg-zinc-50 border border-zinc-300 px-2 py-1 text-black focus:outline-none focus:border-black focus:bg-white"
                      />
                    </td>

                    {/* Col 7 */}
                    <td className="py-2 px-3 text-right font-mono font-bold bg-zinc-100 border-x border-zinc-200">
                      {formatCurrency(actTotal)}
                    </td>

                    {/* Col 8 Variance */}
                    <td className="py-2 px-4 text-right font-mono font-bold">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold border ${
                          variance < 0
                            ? "bg-rose-100 border-rose-600 text-rose-800"
                            : variance > 0
                              ? "bg-emerald-100 border-emerald-600 text-emerald-900"
                              : "bg-zinc-100 border-zinc-400 text-black"
                        }`}
                      >
                        {variance < 0 ? (
                          <TrendingDown className="w-3.5 h-3.5 shrink-0 text-rose-600" />
                        ) : variance > 0 ? (
                          <TrendingUp className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-black" />
                        )}
                        <span>{formatCurrency(variance, true)}</span>
                        <span className="text-[10px] uppercase font-mono tracking-wider opacity-80">
                          (
                          {variance < 0
                            ? "Short"
                            : variance > 0
                              ? "Over"
                              : "Ok"}
                          )
                        </span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>

            {/* Grand Totals Footer */}
            <tfoot className="bg-black text-white font-mono font-bold border-t-2 border-black">
              <tr>
                <td className="py-3.5 px-4 uppercase text-xs tracking-wider text-amber-400 font-sans font-black">
                  <span>Till Totals</span>
                  <span className="block text-[9px] text-zinc-400 font-normal lowercase">(tills 1–5)</span>
                </td>
                <td className="py-3.5 px-3 text-right">
                  {formatCurrency(totals.totalCol1Cash)}
                </td>
                <td className="py-3.5 px-3 text-right">
                  {formatCurrency(totals.totalCol2Card)}
                </td>
                <td className="py-3.5 px-3 text-right text-amber-400 bg-zinc-900 border-x border-zinc-800">
                  {formatCurrency(totals.totalCol3Expected)}
                </td>
                <td className="py-3.5 px-3 text-right">
                  {formatCurrency(totals.totalCol4Banking)}
                </td>
                <td className="py-3.5 px-3 text-right">
                  {formatCurrency(totals.totalCol5Float)}
                </td>
                <td className="py-3.5 px-3 text-right">
                  {formatCurrency(totals.totalCol6Card)}
                </td>
                <td className="py-3.5 px-3 text-right text-amber-400 bg-zinc-900 border-x border-zinc-800">
                  {formatCurrency(totals.totalCol7Actual)}
                </td>
                <td
                  className="py-3.5 px-4 text-right variance-total-cell"
                  data-total-variance="true"
                >
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 text-sm font-bold border border-white total-variance-badge ${
                      totals.totalVariance < 0
                        ? "bg-rose-600 text-white"
                        : totals.totalVariance > 0
                          ? "bg-emerald-600 text-white"
                          : "bg-zinc-800 text-amber-400"
                    }`}
                  >
                    {totals.totalVariance < 0 ? (
                      <TrendingDown className="w-4 h-4 shrink-0" />
                    ) : totals.totalVariance > 0 ? (
                      <TrendingUp className="w-4 h-4 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-amber-400" />
                    )}
                    <span>{formatCurrency(totals.totalVariance, true)}</span>
                    <span className="text-[10px] uppercase tracking-wider ml-0.5">
                      {totals.totalVariance < 0
                        ? "Short"
                        : totals.totalVariance > 0
                          ? "Over"
                          : "Balanced"}
                    </span>
                  </span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Distinct Area Summary Banner: Tills vs Online Sales */}
        <div className="mt-3 bg-zinc-900 text-white p-3 border-2 border-black flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1.5">
              <span className="bg-amber-400 text-black font-black text-[10px] px-1.5 py-0.5 uppercase tracking-wider">
                Till Takings
              </span>
              <span className="font-mono font-bold text-amber-200">
                Expected: {formatCurrency(totals.totalCol3Expected)} • Counted: {formatCurrency(totals.totalCol7Actual)}
              </span>
            </div>

            <span className="text-zinc-600 hidden sm:inline">|</span>

            <div className="flex items-center gap-1.5">
              <span className="bg-sky-500/20 text-sky-300 border border-sky-400/40 font-bold text-[10px] px-1.5 py-0.5 uppercase tracking-wider">
                Online Sales (Separate Area)
              </span>
              <span className="font-mono font-bold text-sky-200">
                Card: {formatCurrency(onlineSalesRow?.col2ExpectedCard || onlineSalesRow?.col6ActualCard || 0)}
                {((onlineSalesRow?.vat || 0) > 0) && ` (VAT: ${formatCurrency(onlineSalesRow?.vat || 0)})`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 font-mono font-black text-xs">
            <span className="text-[11px] text-zinc-400 font-sans font-bold uppercase">Combined Business Total:</span>
            <span className="bg-black border border-zinc-700 px-2 py-0.5 text-amber-300">
              {formatCurrency((totals.totalCol3Expected || 0) + (onlineSalesRow?.col2ExpectedCard || onlineSalesRow?.col6ActualCard || 0))}
            </span>
          </div>
        </div>
      </div>

      {/* Manager Notes & Audit Verification Section with PDF File Holder */}
      <div className="bg-white p-5 border-2 border-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] flex flex-col gap-4">
        <div className="flex flex-col md:flex-row gap-4 items-start justify-between">
          <div className="flex-1 w-full">
            <label className="block text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-600 mb-2">
              Audit Notes & Manager Remarks
            </label>
            <textarea
              disabled={isLocked}
              value={record.notes || ""}
              onChange={(e) =>
                onChangeRecord({ ...record, notes: e.target.value })
              }
              placeholder="Enter shift notes, explanations for variances, staff on duty..."
              className="w-full h-20 p-3 bg-zinc-50 border-2 border-black text-sm font-mono focus:outline-none focus:bg-white text-black"
            />
          </div>
          <div className="shrink-0 flex flex-col items-center justify-center p-2 bg-zinc-50 border border-black">
            <RecordAuditQrCode
              record={record}
              totals={totals}
              size={72}
              showCaption={true}
              className="border-none shadow-none bg-transparent"
            />
          </div>
        </div>

        {/* Attached PDF File Holder */}
        <div className="pt-3 border-t-2 border-zinc-200">
          <PdfAttachmentHolder
            record={record}
            isLocked={isLocked}
            onChangeRecord={onChangeRecord}
            variant="modern"
          />
        </div>
      </div>

      {/* Physical Filing Verification & Approval Footer (Print Only) */}
      <div className="hidden print:flex print-signature-block">
        <div className="print-signature-grid">
          {/* Operator Signature Box */}
          <div className="print-signature-box">
            <div className="print-signature-box-header">
              <span>1. Cashier / Operator</span>
              <span>Till Count Certification</span>
            </div>
            <div className="text-[7pt] text-zinc-500 mb-3">
              I certify that all cash drawer counts, safe takings, and card terminal batch records are accurate.
            </div>
            <div className="print-sign-line">
              <div>Signature: ___________________________</div>
              <div className="print-sign-meta">Name: {record.operator || "Staff Member"} | Date: {formatToUKDate(record.date)}</div>
            </div>
          </div>

          {/* Shift Supervisor Box */}
          <div className="print-signature-box">
            <div className="print-signature-box-header">
              <span>2. Shift Supervisor</span>
              <span>Safe Drop &amp; Float Witness</span>
            </div>
            <div className="text-[7pt] text-zinc-500 mb-3">
              Physical floats, opening balance consistency, and cash banking envelopes witnessed and verified.
            </div>
            <div className="print-sign-line">
              <div>Signature: ___________________________</div>
              <div className="print-sign-meta">Witness Name: _________________ | Date: ___/___/______</div>
            </div>
          </div>

          {/* Store Manager / Auditor Box */}
          <div className="print-signature-box">
            <div className="print-signature-box-header">
              <span>3. Manager / Auditor</span>
              <span>Reconciliation Sign-Off</span>
            </div>
            <div className="text-[7pt] text-zinc-500 mb-3">
              Financial audit complete. Daily register balance variance of {formatCurrency(totals.totalVariance, true)} reviewed and posted.
            </div>
            <div className="print-sign-line">
              <div>Signature: ___________________________</div>
              <div className="print-sign-meta">Manager Name: _________________ | Date: ___/___/______</div>
            </div>
          </div>

          {/* Audit Stamp & QR Code Card */}
          <div className="print-audit-stamp-card">
            <RecordAuditQrCode
              record={record}
              totals={totals}
              size={56}
              showCaption={false}
              className="border-none shadow-none p-0 bg-transparent"
            />
            <div className="print-audit-stamp border-none p-0 bg-transparent text-left" data-total-variance="true">
              <div className="text-[6.5pt] font-mono text-zinc-500 uppercase tracking-wider">Net Day Variance</div>
              <div className="font-mono text-sm font-black text-black">
                {formatCurrency(totals.totalVariance, true)}
              </div>
              <div className="text-[7pt] font-mono text-zinc-700 mt-0.5">
                ID: <strong>{record.id}</strong>
              </div>
              <div className="inline-block mt-1 px-1.5 py-0.5 bg-black text-white text-[7pt] font-mono font-black uppercase">
                {totals.totalVariance < 0 ? "SHORT" : totals.totalVariance > 0 ? "OVER" : "BALANCED"}
              </div>
            </div>
          </div>
        </div>

        <div className="print-compliance-statement">
          Official Till Cashing &amp; Reconciliation Record • Retain for Statutory Audit &amp; Accounting Compliance
        </div>
      </div>

      {/* Cash Calculator Modal */}
      {selectedTillIndex !== null && (
        <CashCalculatorModal
          isOpen={calcModalOpen}
          onClose={() => {
            setCalcModalOpen(false);
            setSelectedTillIndex(null);
          }}
          tillName={record.rows[selectedTillIndex]?.name || "Till"}
          initialTargetField={calcTargetField}
          onApply={handleApplyCalc}
        />
      )}

      {/* Operator Database Modal */}
      <OperatorModal
        isOpen={isOperatorModalOpen}
        onClose={() => setIsOperatorModalOpen(false)}
        operators={operators}
        onAddOperator={onAddOperator}
        onDeleteOperator={onDeleteOperator}
        onEditOperator={onEditOperator}
        selectedOperator={record.operator}
        onSelectOperator={(name) => {
          onChangeRecord({ ...record, operator: name });
        }}
      />

      {/* Day Sheet Print Modal */}
      <DaySheetPrintModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        record={record}
        allRecords={allRecords}
      />

      {/* Print-Friendly Thermal Slip Modal */}
      <ThermalReceiptModal
        isOpen={isThermalModalOpen}
        onClose={() => setIsThermalModalOpen(false)}
        record={record}
        allRecords={allRecords}
        financialYearFormat={financialYearFormat}
      />

      {/* Date Go To Jump Modal */}
      <GoToDateModal
        isOpen={isGoToDateModalOpen}
        onClose={() => setIsGoToDateModalOpen(false)}
        currentDate={record.date}
        records={allRecords}
        onSelectDate={(targetDate) => {
          if (onGoToDate) {
            onGoToDate(targetDate);
          } else {
            onChangeRecord({ ...record, date: targetDate });
          }
        }}
        financialYearFormat={financialYearFormat}
      />
    </div>
  );
};
