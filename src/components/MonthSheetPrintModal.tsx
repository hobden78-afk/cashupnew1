import React, { useEffect, useMemo, useState } from "react";
import { SheetRecord, TillRowData } from "../types";
import {
  formatCurrency,
  formatToUKDate,
  getDayOfWeekName,
  getRowActualTotal,
  getRowExpectedTotal,
  getRowVariance,
  sortRecordsByDate,
} from "../utils/calculations";
import {
  exportMonthSheetToPDF,
  MonthSheetRegisterRow,
} from "../utils/pdfExport";
import { triggerBrowserPrint, openPrintableTab } from "../utils/printHelper";
import {
  Printer,
  ExternalLink,
  Download,
  X,
  FileText,
  Loader2,
  Calendar,
  Filter,
  Globe,
} from "lucide-react";

interface MonthSheetPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  records: SheetRecord[];
  operators?: string[];
  initialStartDate?: string;
  initialEndDate?: string;
  initialOperator?: string;
  referenceDate?: string;
  financialYearFormat?: "calendar" | "uk_tax";
}

const isOnlineOrdersRow = (r: TillRowData): boolean =>
  !!r.isOnlineOrders ||
  r.id === "online-orders" ||
  (!!r.name &&
    (r.name.toLowerCase() === "online orders" ||
      r.name.toLowerCase() === "online sales"));

function getMonthBoundsISO(isoDate: string): { start: string; end: string } {
  if (isoDate && isoDate.includes("-")) {
    const parts = isoDate.split("-");
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    if (!isNaN(y) && !isNaN(m) && m >= 1 && m <= 12) {
      const start = `${y}-${String(m).padStart(2, "0")}-01`;
      const lastDay = new Date(y, m, 0).getDate();
      const end = `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
      return { start, end };
    }
  }
  const today = new Date();
  const y = today.getFullYear();
  const m = today.getMonth() + 1;
  const start = `${y}-${String(m).padStart(2, "0")}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const end = `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  return { start, end };
}

export const MonthSheetPrintModal: React.FC<MonthSheetPrintModalProps> = ({
  isOpen,
  onClose,
  records = [],
  operators = [],
  initialStartDate,
  initialEndDate,
  initialOperator = "all",
  referenceDate,
  financialYearFormat = "calendar",
}) => {
  // Chronological oldest -> newest
  const sortedRecords = useMemo(() => {
    return sortRecordsByDate(records).reverse();
  }, [records]);

  const computeDefaultDates = () => {
    if (initialStartDate && initialEndDate) {
      return { start: initialStartDate, end: initialEndDate };
    }
    if (referenceDate) {
      return getMonthBoundsISO(referenceDate);
    }
    if (sortedRecords.length > 0) {
      return getMonthBoundsISO(sortedRecords[sortedRecords.length - 1].date);
    }
    return getMonthBoundsISO("");
  };

  const defaults = computeDefaultDates();
  const [startDate, setStartDate] = useState<string>(defaults.start);
  const [endDate, setEndDate] = useState<string>(defaults.end);
  const [selectedOperator, setSelectedOperator] =
    useState<string>(initialOperator);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [isExportingPDF, setIsExportingPDF] = useState(false);

  // Sync dates whenever modal opens
  useEffect(() => {
    if (isOpen) {
      const nextDefaults = computeDefaultDates();
      setStartDate(nextDefaults.start);
      setEndDate(nextDefaults.end);
      setSelectedOperator(initialOperator || "all");
    }
  }, [isOpen, initialStartDate, initialEndDate, initialOperator, referenceDate]);

  // Unique available months in dataset + current month for quick picker
  const availableMonths = useMemo(() => {
    const map = new Map<
      string,
      { label: string; year: number; month: number; count: number }
    >();
    const monthNames = [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ];

    sortedRecords.forEach((r) => {
      if (!r.date || !r.date.includes("-")) return;
      const parts = r.date.split("-");
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      if (isNaN(y) || isNaN(m) || m < 1 || m > 12) return;
      const key = `${y}-${String(m).padStart(2, "0")}`;
      if (!map.has(key)) {
        map.set(key, {
          label: `${monthNames[m - 1]} ${y}`,
          year: y,
          month: m,
          count: 0,
        });
      }
      map.get(key)!.count += 1;
    });

    const cur = new Date();
    const curKey = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}`;
    if (!map.has(curKey)) {
      map.set(curKey, {
        label: `${monthNames[cur.getMonth()]} ${cur.getFullYear()}`,
        year: cur.getFullYear(),
        month: cur.getMonth() + 1,
        count: 0,
      });
    }

    return Array.from(map.entries())
      .sort((a, b) => (b[0] || "").localeCompare(a[0] || ""))
      .map(([key, data]) => ({ key, ...data }));
  }, [sortedRecords]);

  // Filtered records for chosen custom date range & operator
  const filteredRecords = useMemo(() => {
    return sortedRecords.filter((rec) => {
      const inRange =
        (!startDate || rec.date >= startDate) &&
        (!endDate || rec.date <= endDate);
      const matchesOp =
        selectedOperator === "all" || rec.operator === selectedOperator;
      return inRange && matchesOp;
    });
  }, [sortedRecords, startDate, endDate, selectedOperator]);

  // Aggregate physical till rows & online sales across the custom date range
  const { registerRows, totals, onlineSales } = useMemo(() => {
    const regMap = new Map<string, MonthSheetRegisterRow>();
    const regOrder: string[] = [];

    let onlineExpectedCard = 0;
    let onlineActualCard = 0;
    let onlineVat = 0;
    let hasOnline = false;

    filteredRecords.forEach((rec) => {
      rec.rows.forEach((row) => {
        if (isOnlineOrdersRow(row)) {
          hasOnline = true;
          onlineExpectedCard += row.col2ExpectedCard || 0;
          onlineActualCard += row.col6ActualCard || 0;
          onlineVat += row.vat || 0;
          return;
        }
        if (row.isYard) {
          return;
        }

        const key = row.name || row.id;
        if (!regMap.has(key)) {
          regOrder.push(key);
          regMap.set(key, {
            name: row.name || row.id,
            col1ExpectedCash: 0,
            col2ExpectedCard: 0,
            expTotal: 0,
            col4BankingCash: 0,
            col5FloatCash: 0,
            col6ActualCard: 0,
            actTotal: 0,
            variance: 0,
          });
        }

        const entry = regMap.get(key)!;
        entry.col1ExpectedCash += row.col1ExpectedCash || 0;
        entry.col2ExpectedCard += row.col2ExpectedCard || 0;
        entry.expTotal += getRowExpectedTotal(row);
        entry.col4BankingCash += row.col4BankingCash || 0;
        entry.col5FloatCash += row.col5FloatCash || 0;
        entry.col6ActualCard += row.col6ActualCard || 0;
        entry.actTotal += getRowActualTotal(row);
        entry.variance += getRowVariance(row, rec, records);
      });
    });

    const rows: MonthSheetRegisterRow[] = regOrder.map((key) => {
      const r = regMap.get(key)!;
      return {
        name: r.name,
        col1ExpectedCash: Number(r.col1ExpectedCash.toFixed(2)),
        col2ExpectedCard: Number(r.col2ExpectedCard.toFixed(2)),
        expTotal: Number(r.expTotal.toFixed(2)),
        col4BankingCash: Number(r.col4BankingCash.toFixed(2)),
        col5FloatCash: Number(r.col5FloatCash.toFixed(2)),
        col6ActualCard: Number(r.col6ActualCard.toFixed(2)),
        actTotal: Number(r.actTotal.toFixed(2)),
        variance: Number(r.variance.toFixed(2)),
      };
    });

    const grandTotals = rows.reduce(
      (acc, r) => ({
        totalCol1Cash: Number((acc.totalCol1Cash + r.col1ExpectedCash).toFixed(2)),
        totalCol2Card: Number((acc.totalCol2Card + r.col2ExpectedCard).toFixed(2)),
        totalCol3Expected: Number((acc.totalCol3Expected + r.expTotal).toFixed(2)),
        totalCol4Banking: Number((acc.totalCol4Banking + r.col4BankingCash).toFixed(2)),
        totalCol5Float: Number((acc.totalCol5Float + r.col5FloatCash).toFixed(2)),
        totalCol6Card: Number((acc.totalCol6Card + r.col6ActualCard).toFixed(2)),
        totalCol7Actual: Number((acc.totalCol7Actual + r.actTotal).toFixed(2)),
        totalVariance: Number((acc.totalVariance + r.variance).toFixed(2)),
      }),
      {
        totalCol1Cash: 0,
        totalCol2Card: 0,
        totalCol3Expected: 0,
        totalCol4Banking: 0,
        totalCol5Float: 0,
        totalCol6Card: 0,
        totalCol7Actual: 0,
        totalVariance: 0,
      }
    );

    const onlineTakings = onlineExpectedCard || onlineActualCard;
    const onlineNet = Math.max(0, onlineTakings - onlineVat);

    return {
      registerRows: rows,
      totals: grandTotals,
      onlineSales: {
        hasOnline,
        col2ExpectedCard: Number(onlineExpectedCard.toFixed(2)),
        col6ActualCard: Number(onlineActualCard.toFixed(2)),
        vat: Number(onlineVat.toFixed(2)),
        net: Number(onlineNet.toFixed(2)),
      },
    };
  }, [filteredRecords, records]);

  const startUK = formatToUKDate(startDate);
  const endUK = formatToUKDate(endDate);
  const printTimestamp = `${new Date().toLocaleDateString("en-GB")} ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;

  const handleSelectMonth = (yearMonthKey: string) => {
    if (!yearMonthKey) return;
    const bounds = getMonthBoundsISO(`${yearMonthKey}-01`);
    setStartDate(bounds.start);
    setEndDate(bounds.end);
  };

  const handleApplyPreset = (
    preset: "thisMonth" | "lastMonth" | "last30" | "all"
  ) => {
    const today = new Date();
    const y = today.getFullYear();
    const m = today.getMonth();

    if (preset === "thisMonth") {
      const bounds = getMonthBoundsISO(
        `${y}-${String(m + 1).padStart(2, "0")}-01`
      );
      setStartDate(bounds.start);
      setEndDate(bounds.end);
    } else if (preset === "lastMonth") {
      const prev = new Date(y, m - 1, 1);
      const bounds = getMonthBoundsISO(
        `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}-01`
      );
      setStartDate(bounds.start);
      setEndDate(bounds.end);
    } else if (preset === "last30") {
      const endD = new Date();
      const startD = new Date();
      startD.setDate(startD.getDate() - 29);
      setStartDate(startD.toISOString().split("T")[0]);
      setEndDate(endD.toISOString().split("T")[0]);
    } else if (preset === "all") {
      if (sortedRecords.length > 0) {
        setStartDate(sortedRecords[0].date);
        setEndDate(sortedRecords[sortedRecords.length - 1].date);
      }
    }
  };

  const generateHtml = () => {
    const onlineSalesHtml = onlineSales.hasOnline
      ? `
      <!-- TOP SECTION: ONLINE SALES -->
      <div style="border: 2px solid #000000; padding: 10px 14px; margin-bottom: 16px; background-color: #f0f9ff; page-break-inside: avoid;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #000000; padding-bottom: 6px; margin-bottom: 10px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="font-weight: 900; font-size: 13px; text-transform: uppercase; color: #000000; letter-spacing: 0.05em;">Online Sales</span>
            <span style="font-size: 9.5px; font-weight: 800; text-transform: uppercase; background: #e0f2fe; color: #0369a1; border: 1px solid #7dd3fc; padding: 2px 6px;">Card Settlement &amp; VAT</span>
          </div>
          <div style="font-size: 11px; font-weight: 600; color: #475569;">
            Non-physical sales revenue (${startUK} – ${endUK} • credit card takings only • direct to bank • no float or cash drawer)
          </div>
        </div>
        <div style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px;">
          <div style="background: #ffffff; border: 1.5px solid #000000; padding: 6px 10px;">
            <div style="font-size: 9.5px; font-weight: 800; color: #0369a1; text-transform: uppercase;">(C) Sys Card Takings</div>
            <div style="font-family: monospace; font-size: 15px; font-weight: 800; color: #000000; text-align: right; margin-top: 3px;">${formatCurrency(onlineSales.col2ExpectedCard)}</div>
          </div>
          <div style="background: #e0f2fe; border: 1.5px solid #000000; padding: 6px 10px;">
            <div style="font-size: 9.5px; font-weight: 800; color: #0369a1; text-transform: uppercase;">(D) Sys Total</div>
            <div style="font-family: monospace; font-size: 15px; font-weight: 800; color: #000000; text-align: right; margin-top: 3px;">${formatCurrency(onlineSales.col2ExpectedCard)}</div>
          </div>
          <div style="background: #ffffff; border: 1.5px solid #000000; padding: 6px 10px;">
            <div style="font-size: 9.5px; font-weight: 800; color: #0369a1; text-transform: uppercase;">(G) Card PDQ Actual</div>
            <div style="font-family: monospace; font-size: 15px; font-weight: 800; color: #000000; text-align: right; margin-top: 3px;">${formatCurrency(onlineSales.col6ActualCard)}</div>
          </div>
          <div style="background: #e0f2fe; border: 1.5px solid #000000; padding: 6px 10px;">
            <div style="font-size: 9.5px; font-weight: 800; color: #0369a1; text-transform: uppercase;">(H) Count Total</div>
            <div style="font-family: monospace; font-size: 15px; font-weight: 800; color: #000000; text-align: right; margin-top: 3px;">${formatCurrency(onlineSales.col6ActualCard)}</div>
          </div>
          <div style="background: #ffffff; border: 1.5px solid #000000; padding: 6px 10px;">
            <div style="font-size: 9.5px; font-weight: 800; color: #0369a1; text-transform: uppercase;">(I) VAT Value</div>
            <div style="font-family: monospace; font-size: 15px; font-weight: 800; color: #0284c7; text-align: right; margin-top: 3px;">${formatCurrency(onlineSales.vat)}</div>
          </div>
        </div>
      </div>
    `
      : "";

    const rowsHtml = registerRows
      .map((row) => {
        const varStyle =
          row.variance < -0.009
            ? "color: #dc2626; font-weight: 800;"
            : row.variance > 0.009
              ? "color: #15803d; font-weight: 800;"
              : "color: #000; font-weight: 800;";

        const varLabel =
          row.variance < -0.009 ? "SHORT" : row.variance > 0.009 ? "OVER" : "OK";

        return `
          <tr style="border-bottom: 1.5px solid #d4d4d8;">
            <td style="padding: 7px 8px; font-weight: 800; font-size: 13px; background: #fafafa; border-right: 1.5px solid #e4e4e7; color: #000;">${row.name}</td>
            <td style="padding: 7px 8px; text-align: right; font-family: monospace; font-size: 13px; font-weight: 700; color: #000;">${formatCurrency(row.col1ExpectedCash)}</td>
            <td style="padding: 7px 8px; text-align: right; font-family: monospace; font-size: 13px; font-weight: 700; color: #000;">${formatCurrency(row.col2ExpectedCard)}</td>
            <td style="padding: 7px 8px; text-align: right; font-family: monospace; font-size: 13px; font-weight: 800; background: #f4f4f5; color: #000;">${formatCurrency(row.expTotal)}</td>
            <td style="padding: 7px 8px; text-align: right; font-family: monospace; font-size: 13px; font-weight: 800; color: #000;">${formatCurrency(row.col4BankingCash)}</td>
            <td style="padding: 7px 8px; text-align: right; font-family: monospace; font-size: 13px; font-weight: 700; color: #000;">${formatCurrency(row.col5FloatCash)}</td>
            <td style="padding: 7px 8px; text-align: right; font-family: monospace; font-size: 13px; font-weight: 700; color: #000;">${formatCurrency(row.col6ActualCard)}</td>
            <td style="padding: 7px 8px; text-align: right; font-family: monospace; font-size: 13px; font-weight: 800; background: #f4f4f5; color: #000;">${formatCurrency(row.actTotal)}</td>
            <td style="padding: 7px 8px; text-align: right; font-family: monospace; font-size: 13px; ${varStyle}">${formatCurrency(row.variance, true)} (${varLabel})</td>
          </tr>
        `;
      })
      .join("");

    return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Monthly Till Cashing Sheet - ${startUK} to ${endUK}</title>
    <style>
      @page { size: A4 landscape; margin: 8mm 10mm; }
      @media print {
        body { padding: 0 !important; background: #fff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        .no-print, button, nav, header { display: none !important; visibility: hidden !important; height: 0 !important; }
      }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        margin: 0;
        padding: 16px 20px;
        color: #000;
        background: #fff;
        line-height: 1.4;
      }
      .no-print {
        background: #f4f4f5;
        border: 2px solid #000;
        padding: 12px 16px;
        margin-bottom: 20px;
        display: flex;
        justify-content: space-between;
        align-items: center;
      }
      .print-btn {
        background: #fbbf24;
        color: #000;
        border: 2px solid #000;
        font-weight: bold;
        padding: 10px 20px;
        cursor: pointer;
        font-size: 14px;
        text-decoration: none;
      }
      .header {
        border-bottom: 3px solid #000;
        padding-bottom: 10px;
        margin-bottom: 14px;
        display: flex;
        justify-content: space-between;
        align-items: flex-end;
      }
      .title-sub {
        font-size: 10px;
        font-weight: bold;
        text-transform: uppercase;
        letter-spacing: 0.15em;
        color: #52525b;
      }
      h1 {
        font-family: Georgia, serif;
        font-style: italic;
        margin: 2px 0 4px 0;
        font-size: 24px;
        color: #000;
      }
      .meta {
        text-align: right;
        font-size: 11px;
        font-family: monospace;
        color: #52525b;
      }
      .stats {
        display: flex;
        gap: 10px;
        margin-bottom: 14px;
      }
      .card {
        flex: 1;
        border: 2px solid #000;
        padding: 8px 10px;
        background: #fafafa;
      }
      .card-title {
        font-size: 10px;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: #000;
      }
      .card-val {
        font-size: 20px;
        font-family: monospace;
        font-weight: 800;
        margin-top: 2px;
        color: #000;
      }
      .card-variance {
        flex: 1.2;
        border: 3px double #000 !important;
        outline: 2px solid #000;
        background: #f4f4f5 !important;
        padding: 8px 12px;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12.5px;
        border: 2px solid #000;
      }
      th {
        background: #000;
        color: #fff;
        padding: 7px 6px;
        text-align: left;
        font-size: 10.5px;
        text-transform: uppercase;
        font-weight: 800;
        letter-spacing: 0.05em;
        white-space: nowrap;
      }
      td {
        padding: 7px 6px;
        font-size: 12.5px;
        font-weight: 700;
        white-space: nowrap;
      }
      tfoot tr {
        background: #000000 !important;
        color: #ffffff !important;
        font-family: monospace;
        font-weight: 900 !important;
        font-size: 14px !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      tfoot td {
        padding: 9px 7px !important;
        font-weight: 900 !important;
        font-size: 14px !important;
        color: #ffffff !important;
        background-color: #000000 !important;
        border-top: 3px solid #000000 !important;
        border-bottom: 3px double #000000 !important;
      }
      tfoot td.variance-cell {
        border-left: 2px solid #ffffff !important;
        border-right: 2px solid #ffffff !important;
        background-color: #000000 !important;
        color: #ffffff !important;
        font-size: 15px !important;
        text-decoration: underline;
      }
      .sign-section {
        margin-top: 22px;
        display: flex;
        justify-content: space-between;
        align-items: flex-end;
        font-size: 10px;
        font-family: monospace;
      }
      .sign-box {
        border-top: 1.5px solid #000;
        width: 210px;
        padding-top: 4px;
        text-align: center;
      }
      .audit-stamp {
        border: 2px solid #000;
        background: #f4f4f5;
        padding: 6px 14px;
        text-align: center;
        font-weight: 900;
        font-family: monospace;
        font-size: 11px;
        text-transform: uppercase;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
    </style>
  </head>
  <body>
    <div class="no-print">
      <strong style="font-size: 14px;">🖨️ Monthly Cashing Sheet Printable Document</strong>
      <button onclick="window.print()" class="print-btn">Click Here to Print / Save PDF</button>
    </div>

    <div class="header">
      <div>
        <div class="title-sub">Monthly Till Cashing &amp; Reconciliation</div>
        <h1>Month Cashing Sheet: ${startUK} – ${endUK}</h1>
        <div style="font-size: 12px; font-family: monospace; margin-top: 2px;">
          Trading Days: <strong>${filteredRecords.length}</strong> | Operator Filter: <strong>${selectedOperator === "all" ? "All Staff" : selectedOperator}</strong>
        </div>
      </div>
      <div class="meta">
        <div>Printed: ${printTimestamp}</div>
        <div>Period: ${startUK} to ${endUK}</div>
      </div>
    </div>

    <div class="stats">
      <div class="card">
        <div class="card-title">System Expected (D)</div>
        <div class="card-val">${formatCurrency(totals.totalCol3Expected)}</div>
      </div>
      <div class="card">
        <div class="card-title">Cash Banked (E)</div>
        <div class="card-val">${formatCurrency(totals.totalCol4Banking)}</div>
      </div>
      <div class="card">
        <div class="card-title">Card Machine (G)</div>
        <div class="card-val">${formatCurrency(totals.totalCol6Card)}</div>
      </div>
      <div class="card">
        <div class="card-title">Actual Count (H)</div>
        <div class="card-val">${formatCurrency(totals.totalCol7Actual)}</div>
      </div>
      <div class="card card-variance">
        <div class="card-title" style="font-weight: 900;">Total Variance (I)</div>
        <div class="card-val" style="font-weight: 900; ${totals.totalVariance < -0.009 ? "color:#dc2626;" : totals.totalVariance > 0.009 ? "color:#15803d;" : "color:#000;"}">
          ${formatCurrency(totals.totalVariance, true)}
        </div>
        <div style="font-size: 9px; font-weight: 800; text-transform: uppercase; margin-top: 2px;">
          ${totals.totalVariance < -0.009 ? "SHORT (-)" : totals.totalVariance > 0.009 ? "OVER (+)" : "BALANCED (RECONCILED)"}
        </div>
      </div>
    </div>

    ${onlineSalesHtml}

    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px;">
      <span style="font-weight: 900; font-size: 13px; text-transform: uppercase; color: #000000; letter-spacing: 0.05em;">Normal Sales (Physical Till Registers • Consolidated Period Totals)</span>
      <span style="font-size: 9.5px; font-weight: 800; text-transform: uppercase; background: #f4f4f5; color: #18181b; border: 1px solid #a1a1aa; padding: 2px 6px;">In-Store Registers &amp; Floats</span>
    </div>

    <table>
      <thead>
        <tr>
          <th>Register</th>
          <th style="text-align: right;">(B) Sys Cash</th>
          <th style="text-align: right;">(C) Sys Card</th>
          <th style="text-align: right; background: #27272a; color: #ffffff; font-weight: 800;">(D) Sys Total</th>
          <th style="text-align: right;">(E) Banking</th>
          <th style="text-align: right;">(F) Float Cash</th>
          <th style="text-align: right;">(G) Card PDQ</th>
          <th style="text-align: right; background: #27272a; color: #ffffff; font-weight: 800;">(H) Count Total</th>
          <th style="text-align: right;">(I) Variance</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
      <tfoot>
        <tr style="background: #000000 !important; color: #ffffff !important;">
          <td style="color: #ffffff !important; background: #000000 !important; font-weight: 900 !important; font-size: 14px !important; padding: 9px 7px !important;">MONTH TOTALS</td>
          <td style="text-align: right; color: #ffffff !important; background: #000000 !important; font-weight: 900 !important; font-size: 14px !important; padding: 9px 7px !important;">${formatCurrency(totals.totalCol1Cash)}</td>
          <td style="text-align: right; color: #ffffff !important; background: #000000 !important; font-weight: 900 !important; font-size: 14px !important; padding: 9px 7px !important;">${formatCurrency(totals.totalCol2Card)}</td>
          <td style="text-align: right; color: #ffffff !important; background: #000000 !important; font-weight: 900 !important; font-size: 14px !important; padding: 9px 7px !important;">${formatCurrency(totals.totalCol3Expected)}</td>
          <td style="text-align: right; color: #ffffff !important; background: #000000 !important; font-weight: 900 !important; font-size: 14px !important; padding: 9px 7px !important;">${formatCurrency(totals.totalCol4Banking)}</td>
          <td style="text-align: right; color: #ffffff !important; background: #000000 !important; font-weight: 900 !important; font-size: 14px !important; padding: 9px 7px !important;">${formatCurrency(totals.totalCol5Float)}</td>
          <td style="text-align: right; color: #ffffff !important; background: #000000 !important; font-weight: 900 !important; font-size: 14px !important; padding: 9px 7px !important;">${formatCurrency(totals.totalCol6Card)}</td>
          <td style="text-align: right; color: #ffffff !important; background: #000000 !important; font-weight: 900 !important; font-size: 14px !important; padding: 9px 7px !important;">${formatCurrency(totals.totalCol7Actual)}</td>
          <td class="variance-cell" style="text-align: right; color: #ffffff !important; background: #000000 !important; font-weight: 900 !important; font-size: 15px !important; padding: 9px 7px !important;">${formatCurrency(totals.totalVariance, true)}</td>
        </tr>
      </tfoot>
    </table>

    <div class="sign-section">
      <div class="sign-box">
        Prepared By
        <div style="font-size: 9px; color: #52525b; margin-top: 2px;">${selectedOperator === "all" ? "Duty Manager / Staff" : selectedOperator}</div>
      </div>

      <div class="audit-stamp">
        PERIOD VARIANCE: ${formatCurrency(totals.totalVariance, true)}
        <div style="font-size: 8.5px; color: #3f3f46; margin-top: 2px;">
          ${filteredRecords.length} Trading ${filteredRecords.length === 1 ? "Day" : "Days"} | Status: ${totals.totalVariance < -0.009 ? "SHORT" : totals.totalVariance > 0.009 ? "OVER" : "BALANCED"}
        </div>
      </div>

      <div class="sign-box">
        Manager / Auditor Approval
        <div style="font-size: 9px; color: #52525b; margin-top: 2px;">Date &amp; Signature</div>
      </div>
    </div>

    <script>
      window.onload = function() {
        setTimeout(function() {
          try { window.print(); } catch(e){}
        }, 300);
      };
    </script>
  </body>
</html>`;
  };

  // Keep blobUrl synced with current custom date range and filtered totals
  useEffect(() => {
    if (!isOpen) return;
    const html = generateHtml();
    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    setBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [isOpen, startDate, endDate, selectedOperator, registerRows, totals, onlineSales]);

  const handleExportPDF = async () => {
    if (filteredRecords.length === 0) return;
    setIsExportingPDF(true);
    try {
      await exportMonthSheetToPDF({
        startDate,
        endDate,
        daysCount: filteredRecords.length,
        selectedOperator,
        registerRows,
        totals,
        onlineSales,
        financialYearFormat,
      });
    } catch (err) {
      console.error("Failed to export Monthly Sheet PDF:", err);
    } finally {
      setIsExportingPDF(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto print:hidden">
      <div className="bg-white border-2 border-black shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="bg-black text-white p-4 sm:p-5 flex items-center justify-between border-b-2 border-black shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-400 text-black border border-black font-bold">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif italic text-lg sm:text-xl font-bold text-white">
                Monthly Cashing Sheet Report (Daily Format)
              </h3>
              <p className="text-xs font-mono text-zinc-400">
                Period: {startUK} – {endUK} | {filteredRecords.length} Trading{" "}
                {filteredRecords.length === 1 ? "Day" : "Days"} | Operator:{" "}
                {selectedOperator === "all" ? "All Staff" : selectedOperator}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer border border-zinc-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Custom Date Range Input Bar */}
        <div className="bg-zinc-50 px-4 py-3.5 border-b-2 border-black space-y-3 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            {/* Start Date */}
            <div>
              <label className="block text-[10px] font-extrabold uppercase tracking-wider text-zinc-700 mb-1 flex items-center gap-1">
                <Calendar className="w-3 h-3 text-amber-600" />
                Start Date (Custom)
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full bg-white border-2 border-black px-2.5 py-1.5 text-sm font-mono font-bold text-black focus:outline-none focus:bg-amber-50 shadow-xs"
              />
              <div className="text-[10px] font-mono text-zinc-500 mt-0.5">
                {startUK} ({getDayOfWeekName(startDate)})
              </div>
            </div>

            {/* End Date */}
            <div>
              <label className="block text-[10px] font-extrabold uppercase tracking-wider text-zinc-700 mb-1 flex items-center gap-1">
                <Calendar className="w-3 h-3 text-amber-600" />
                End Date (Custom)
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full bg-white border-2 border-black px-2.5 py-1.5 text-sm font-mono font-bold text-black focus:outline-none focus:bg-amber-50 shadow-xs"
              />
              <div className="text-[10px] font-mono text-zinc-500 mt-0.5">
                {endUK} ({getDayOfWeekName(endDate)})
              </div>
            </div>

            {/* Quick Month Picker */}
            <div>
              <label className="block text-[10px] font-extrabold uppercase tracking-wider text-zinc-700 mb-1">
                Quick Month Picker
              </label>
              <select
                onChange={(e) => handleSelectMonth(e.target.value)}
                defaultValue=""
                className="w-full bg-white border-2 border-black px-2.5 py-1.5 text-xs font-bold text-black focus:outline-none focus:bg-amber-50 shadow-xs cursor-pointer"
              >
                <option value="" disabled>
                  -- Select Calendar Month --
                </option>
                {availableMonths.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label} {m.count > 0 ? `(${m.count} days)` : ""}
                  </option>
                ))}
              </select>
              <div className="text-[10px] font-mono text-zinc-500 mt-0.5">
                Auto-fills 1st to last day of month
              </div>
            </div>

            {/* Operator Filter */}
            <div>
              <label className="block text-[10px] font-extrabold uppercase tracking-wider text-zinc-700 mb-1 flex items-center gap-1">
                <Filter className="w-3 h-3 text-zinc-600" />
                Operator Filter
              </label>
              <select
                value={selectedOperator}
                onChange={(e) => setSelectedOperator(e.target.value)}
                className="w-full bg-white border-2 border-black px-2.5 py-1.5 text-xs font-bold text-black focus:outline-none focus:bg-amber-50 shadow-xs cursor-pointer"
              >
                <option value="all">All Staff &amp; Operators</option>
                {operators.map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
              <div className="text-[10px] font-mono text-zinc-500 mt-0.5">
                {filteredRecords.length} matching day{" "}
                {filteredRecords.length === 1 ? "sheet" : "sheets"}
              </div>
            </div>
          </div>

          {/* Quick Preset Buttons */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-zinc-200">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-500 mr-1">
              Quick Ranges:
            </span>
            <button
              type="button"
              onClick={() => handleApplyPreset("thisMonth")}
              className="px-2.5 py-1 text-xs font-bold bg-white hover:bg-amber-200 border border-black text-black cursor-pointer transition-colors"
            >
              This Month
            </button>
            <button
              type="button"
              onClick={() => handleApplyPreset("lastMonth")}
              className="px-2.5 py-1 text-xs font-bold bg-white hover:bg-amber-200 border border-black text-black cursor-pointer transition-colors"
            >
              Last Month
            </button>
            <button
              type="button"
              onClick={() => handleApplyPreset("last30")}
              className="px-2.5 py-1 text-xs font-bold bg-white hover:bg-amber-200 border border-black text-black cursor-pointer transition-colors"
            >
              Last 30 Days
            </button>
            <button
              type="button"
              onClick={() => handleApplyPreset("all")}
              className="px-2.5 py-1 text-xs font-bold bg-amber-100 hover:bg-amber-300 border border-black text-amber-950 cursor-pointer transition-colors"
            >
              All Days ({records.length})
            </button>
          </div>
        </div>

        {/* Action bar */}
        <div className="bg-amber-100 px-4 py-3 border-b-2 border-black flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs font-mono text-amber-950 font-bold flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
            {filteredRecords.length > 0
              ? `Monthly sheet ready (${filteredRecords.length} trading ${filteredRecords.length === 1 ? "day" : "days"} consolidated).`
              : "No daily records found in the selected date range."}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleExportPDF}
              disabled={isExportingPDF || filteredRecords.length === 0}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold text-xs uppercase tracking-wider px-4 py-2 border-2 border-black shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 transition-all cursor-pointer text-center"
              title="Generate and download high-resolution PDF with jsPDF"
            >
              {isExportingPDF ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating PDF...
                </>
              ) : (
                <>
                  <FileText className="w-4 h-4" />
                  Export PDF
                </>
              )}
            </button>

            {blobUrl && filteredRecords.length > 0 && (
              <a
                href={blobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 bg-zinc-800 hover:bg-zinc-700 text-white font-bold text-xs uppercase tracking-wider px-4 py-2 border-2 border-black shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 transition-all cursor-pointer text-center"
              >
                <ExternalLink className="w-4 h-4" />
                Open Printable Page
              </a>
            )}

            <button
              type="button"
              disabled={filteredRecords.length === 0}
              onClick={async () => {
                const html = generateHtml();
                const printed = await triggerBrowserPrint(html);
                if (!printed) {
                  openPrintableTab(html);
                }
              }}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 bg-black hover:bg-zinc-800 disabled:opacity-50 text-white font-bold text-xs uppercase tracking-wider px-4 py-2 border-2 border-black shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4 text-amber-400" />
              Print (Ctrl+P)
            </button>

            {blobUrl && filteredRecords.length > 0 && (
              <a
                href={blobUrl}
                download={`Monthly_Till_Sheet_${startDate}_to_${endDate}.html`}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 bg-zinc-100 hover:bg-zinc-200 text-black font-bold text-xs uppercase tracking-wider px-3.5 py-2 border-2 border-black shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] transition-all cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Download HTML
              </a>
            )}
          </div>
        </div>

        {/* Live Visual Preview (Exact Daily Report Layout) */}
        <div className="flex-1 p-4 bg-zinc-100 overflow-y-auto">
          {filteredRecords.length === 0 ? (
            <div className="bg-white p-10 border-2 border-black text-center space-y-2">
              <Calendar className="w-10 h-10 text-zinc-400 mx-auto" />
              <p className="text-base font-bold text-zinc-800">
                No daily cashing sheets found between {startUK} and {endUK}.
              </p>
              <p className="text-xs text-zinc-500">
                Adjust the custom Start Date / End Date above or choose a month
                from the Quick Month Picker.
              </p>
            </div>
          ) : (
            <div className="bg-white p-5 sm:p-7 border-2 border-black shadow-sm text-black space-y-5">
              {/* Sheet Header */}
              <div className="border-b-2 border-black pb-4 flex flex-wrap justify-between items-end gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-500">
                    Monthly Till Cashing &amp; Reconciliation
                  </div>
                  <h2 className="text-xl font-serif italic font-bold">
                    Month Sheet: {startUK} – {endUK}
                  </h2>
                  <p className="text-xs font-mono text-zinc-600 mt-1">
                    Trading Days:{" "}
                    <span className="font-bold text-black">
                      {filteredRecords.length}
                    </span>{" "}
                    | Operator Filter:{" "}
                    <span className="font-bold text-black">
                      {selectedOperator === "all"
                        ? "All Staff"
                        : selectedOperator}
                    </span>
                  </p>
                </div>
                <div className="text-right text-xs font-mono text-zinc-500">
                  <div>Printed: {printTimestamp}</div>
                  <div>
                    Period: {startUK} to {endUK}
                  </div>
                </div>
              </div>

              {/* 5 Summary KPI Cards (Exact match to Daily Report) */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div className="border-2 border-black p-2.5 bg-zinc-50">
                  <div className="text-[9px] font-bold uppercase text-zinc-500">
                    (D) Expected
                  </div>
                  <div className="text-base font-mono font-bold">
                    {formatCurrency(totals.totalCol3Expected)}
                  </div>
                </div>
                <div className="border-2 border-black p-2.5 bg-zinc-50">
                  <div className="text-[9px] font-bold uppercase text-zinc-500">
                    (E) Banking
                  </div>
                  <div className="text-base font-mono font-bold">
                    {formatCurrency(totals.totalCol4Banking)}
                  </div>
                </div>
                <div className="border-2 border-black p-2.5 bg-zinc-50">
                  <div className="text-[9px] font-bold uppercase text-zinc-500">
                    (G) Card PDQ
                  </div>
                  <div className="text-base font-mono font-bold">
                    {formatCurrency(totals.totalCol6Card)}
                  </div>
                </div>
                <div className="border-2 border-black p-2.5 bg-zinc-50">
                  <div className="text-[9px] font-bold uppercase text-zinc-500">
                    (H) Count Total
                  </div>
                  <div className="text-base font-mono font-bold">
                    {formatCurrency(totals.totalCol7Actual)}
                  </div>
                </div>
                <div className="border-2 border-black p-2.5 bg-amber-200 col-span-2 sm:col-span-1">
                  <div className="text-[9px] font-bold uppercase text-black">
                    (I) Variance
                  </div>
                  <div
                    className={`text-base font-mono font-bold ${
                      totals.totalVariance < -0.009
                        ? "text-rose-700"
                        : totals.totalVariance > 0.009
                          ? "text-emerald-800"
                          : "text-black"
                    }`}
                  >
                    {formatCurrency(totals.totalVariance, true)}
                  </div>
                </div>
              </div>

              {/* Online Sales Section (Same blue box as Daily Report) */}
              {onlineSales.hasOnline && (
                <div className="border-2 border-black p-3 bg-sky-50 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-black pb-1.5">
                    <div className="flex items-center gap-2">
                      <Globe className="w-4 h-4 text-sky-700" />
                      <span className="font-black text-xs uppercase tracking-wider text-black">
                        Online Sales (Period Total)
                      </span>
                      <span className="text-[10px] font-extrabold uppercase bg-sky-100 text-sky-800 border border-sky-300 px-1.5 py-0.5">
                        Card Settlement &amp; VAT
                      </span>
                    </div>
                    <span className="text-[10px] font-semibold text-slate-600">
                      Credit card takings only • direct to bank • excluded from
                      physical tills
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <div className="bg-white border border-black p-2">
                      <div className="text-[9px] font-extrabold uppercase text-sky-800">
                        (C) Sys Card Takings
                      </div>
                      <div className="font-mono font-extrabold text-sm text-right mt-0.5">
                        {formatCurrency(onlineSales.col2ExpectedCard)}
                      </div>
                    </div>
                    <div className="bg-sky-100 border border-black p-2">
                      <div className="text-[9px] font-extrabold uppercase text-sky-800">
                        (D) Sys Total
                      </div>
                      <div className="font-mono font-extrabold text-sm text-right mt-0.5">
                        {formatCurrency(onlineSales.col2ExpectedCard)}
                      </div>
                    </div>
                    <div className="bg-white border border-black p-2">
                      <div className="text-[9px] font-extrabold uppercase text-sky-800">
                        (G) Card PDQ Actual
                      </div>
                      <div className="font-mono font-extrabold text-sm text-right mt-0.5">
                        {formatCurrency(onlineSales.col6ActualCard)}
                      </div>
                    </div>
                    <div className="bg-sky-100 border border-black p-2">
                      <div className="text-[9px] font-extrabold uppercase text-sky-800">
                        (H) Count Total
                      </div>
                      <div className="font-mono font-extrabold text-sm text-right mt-0.5">
                        {formatCurrency(onlineSales.col6ActualCard)}
                      </div>
                    </div>
                    <div className="bg-white border border-black p-2 col-span-2 sm:col-span-1">
                      <div className="text-[9px] font-extrabold uppercase text-sky-800">
                        (I) VAT Value
                      </div>
                      <div className="font-mono font-extrabold text-sm text-sky-700 text-right mt-0.5">
                        {formatCurrency(onlineSales.vat)}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Normal Sales (Physical Till Registers) Table */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="font-black text-xs uppercase tracking-wider text-black">
                    Normal Sales (Physical Till Registers)
                  </span>
                  <span className="text-[10px] font-extrabold uppercase bg-zinc-100 text-zinc-800 border border-zinc-400 px-1.5 py-0.5">
                    Consolidated Totals ({filteredRecords.length}{" "}
                    {filteredRecords.length === 1 ? "Day" : "Days"})
                  </span>
                </div>

                <div className="overflow-x-auto border-2 border-black">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-black text-white text-xs uppercase font-extrabold">
                      <tr>
                        <th className="p-2.5">Register</th>
                        <th className="p-2.5 text-right">Sys Cash</th>
                        <th className="p-2.5 text-right">Sys Card</th>
                        <th className="p-2.5 text-right bg-zinc-800 text-white font-extrabold">
                          Sys Total
                        </th>
                        <th className="p-2.5 text-right">Banking</th>
                        <th className="p-2.5 text-right">Float</th>
                        <th className="p-2.5 text-right">Card PDQ</th>
                        <th className="p-2.5 text-right bg-zinc-800 text-white font-extrabold">
                          Count Total
                        </th>
                        <th className="p-2.5 text-right">Variance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-300 font-mono text-xs font-bold">
                      {registerRows.map((row, i) => (
                        <tr key={row.name || i}>
                          <td className="p-2.5 font-extrabold font-sans text-sm text-black">
                            {row.name}
                          </td>
                          <td className="p-2.5 text-right text-black">
                            {formatCurrency(row.col1ExpectedCash)}
                          </td>
                          <td className="p-2.5 text-right text-black">
                            {formatCurrency(row.col2ExpectedCard)}
                          </td>
                          <td className="p-2.5 text-right font-extrabold bg-zinc-100 text-black">
                            {formatCurrency(row.expTotal)}
                          </td>
                          <td className="p-2.5 text-right font-extrabold text-black">
                            {formatCurrency(row.col4BankingCash)}
                          </td>
                          <td className="p-2.5 text-right text-black">
                            {formatCurrency(row.col5FloatCash)}
                          </td>
                          <td className="p-2.5 text-right text-black">
                            {formatCurrency(row.col6ActualCard)}
                          </td>
                          <td className="p-2.5 text-right font-extrabold bg-zinc-100 text-black">
                            {formatCurrency(row.actTotal)}
                          </td>
                          <td
                            className={`p-2.5 text-right font-extrabold ${
                              row.variance < -0.009
                                ? "text-rose-700"
                                : row.variance > 0.009
                                  ? "text-emerald-800"
                                  : "text-black"
                            }`}
                          >
                            {formatCurrency(row.variance, true)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-black text-white font-mono font-black text-sm sm:text-base border-t-4 border-black">
                      <tr>
                        <td className="p-3 text-white font-serif italic font-black text-sm sm:text-base bg-black">
                          MONTH TOTALS
                        </td>
                        <td className="p-3 text-right text-white font-black text-sm sm:text-base bg-black">
                          {formatCurrency(totals.totalCol1Cash)}
                        </td>
                        <td className="p-3 text-right text-white font-black text-sm sm:text-base bg-black">
                          {formatCurrency(totals.totalCol2Card)}
                        </td>
                        <td className="p-3 text-right text-white font-black text-sm sm:text-base bg-black">
                          {formatCurrency(totals.totalCol3Expected)}
                        </td>
                        <td className="p-3 text-right text-white font-black text-sm sm:text-base bg-black">
                          {formatCurrency(totals.totalCol4Banking)}
                        </td>
                        <td className="p-3 text-right text-white font-black text-sm sm:text-base bg-black">
                          {formatCurrency(totals.totalCol5Float)}
                        </td>
                        <td className="p-3 text-right text-white font-black text-sm sm:text-base bg-black">
                          {formatCurrency(totals.totalCol6Card)}
                        </td>
                        <td className="p-3 text-right text-white font-black text-sm sm:text-base bg-black">
                          {formatCurrency(totals.totalCol7Actual)}
                        </td>
                        <td className="p-3 text-right text-white font-black text-sm sm:text-base bg-black">
                          {formatCurrency(totals.totalVariance, true)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-zinc-100 p-3 border-t-2 border-black flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-black hover:bg-zinc-800 text-white font-bold text-xs uppercase tracking-wider border-2 border-black cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
