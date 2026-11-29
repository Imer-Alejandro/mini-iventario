"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Printer,
  X,
} from "lucide-react";
import {
  DOP_DENOMINATIONS,
  formatCurrencyRD,
} from "@/lib/money";

export interface CashReportSaleLine {
  productName: string;
  quantity: string;
  unitPrice: string;
  lineTotal: string;
}

export interface CashReportSale {
  number: number;
  createdAt: string;
  customerName?: string | null;
  paymentType: string;
  status: string;
  affectsCash: boolean;
  total: string;
  lines: CashReportSaleLine[];
}

export interface CashReportMovement {
  type: string;
  amount: string;
  reason?: string;
  createdAt: string;
}

export interface CashReportData {
  sessionId: string;
  sessionNumber: number;
  userName: string;
  status: "OPEN" | "CLOSED";
  openingAmount: string;
  cashSales: string;
  customerAbonos: string;
  manualIngresos: string;
  manualRetiros: string;
  expectedAmount: string;
  countedAmount: string | null;
  difference: string | null;
  diffReason: string | null;
  denominationBreakdown?: Record<string, number> | null;
  openedAt: string;
  closedAt: string | null;
  isBalanced: boolean;
}

interface CashSessionReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: CashReportData;
  movements: CashReportMovement[];
  sales: CashReportSale[];
}

const MOVEMENT_LABELS: Record<string, string> = {
  VENTA_EFECTIVO: "Venta en efectivo",
  ABONO_EFECTIVO: "Abono de cliente",
  INGRESO_MANUAL: "Ingreso manual",
  RETIRO_MANUAL: "Retiro manual",
};

function formatDateTime(value: string | Date) {
  return new Date(value).toLocaleString("es-DO", {
    dateStyle: "short",
    timeStyle: "medium",
  });
}

function formatTime(value: string | Date) {
  return new Date(value).toLocaleTimeString("es-DO", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function paymentLabel(paymentType: string) {
  return paymentType === "CREDITO" ? "Crédito" : "Contado";
}

export function CashSessionReportModal({
  isOpen,
  onClose,
  report,
  movements,
  sales,
}: CashSessionReportModalProps) {
  const [includeSaleDetails, setIncludeSaleDetails] = useState(true);

  if (!isOpen) return null;

  const breakdown = report.denominationBreakdown ?? {};
  const countedDenominations = DOP_DENOMINATIONS.filter((denom) => (breakdown[denom.value] ?? 0) > 0);

  return createPortal(
    <div className="cash-report-print-root fixed inset-0 z-[70] flex items-start justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div
        className="cash-report-no-print absolute inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="cash-report-print relative z-10 my-auto w-full max-w-4xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <header className="cash-report-no-print flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <FileText className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Reporte de Arqueo · Turno #{report.sessionNumber}
              </h3>
              <p className="text-xs font-medium text-slate-500">
                Vista previa lista para imprimir o guardar como PDF
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700"
            aria-label="Cerrar reporte"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="space-y-5 p-6 sm:p-8">
          <div className="border-b border-slate-200 pb-4 text-center">
            <h2 className="text-lg font-black tracking-wider text-slate-900">KORTA BUSINESS</h2>
            <p className="text-[11px] font-bold text-slate-500">Carnicería & Cortes Selectos</p>
            <p className="mt-2 text-sm font-extrabold text-slate-900">
              ARQUEO DE CAJA · TURNO #{report.sessionNumber}
            </p>
            <p className="text-[11px] text-slate-500">
              {formatDateTime(report.openedAt)}
              {report.closedAt ? ` — ${formatDateTime(report.closedAt)}` : " — Turno abierto"}
            </p>
            <p className="text-[11px] font-semibold text-slate-700">Responsable: {report.userName}</p>
          </div>

          <div
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
              report.isBalanced
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            {report.isBalanced ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span>
              {report.isBalanced
                ? "Caja cuadrada: el efectivo contado coincide con lo registrado."
                : `Caja con ${Number(report.difference ?? 0) < 0 ? "faltante" : "sobrante"} de ${formatCurrencyRD(report.difference ?? "0.00")}.`}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Fondo inicial", report.openingAmount],
              ["Ventas efectivo", report.cashSales],
              ["Abonos cobrados", report.customerAbonos],
              ["Efectivo esperado", report.expectedAmount],
              ["Ingresos manuales", report.manualIngresos],
              ["Retiros manuales", report.manualRetiros],
              ["Efectivo contado", report.countedAmount ?? "0.00"],
              ["Diferencia", report.difference ?? "0.00"],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <span className="block text-[10px] font-black uppercase tracking-wider text-slate-400">
                  {label}
                </span>
                <span className="mt-1 block break-words font-mono text-xs font-black tabular-nums text-slate-900 sm:text-sm print:break-words print:whitespace-normal print:text-[11px]" title={formatCurrencyRD(value)}>
                  {formatCurrencyRD(value)}
                </span>
              </div>
            ))}
          </div>

          {countedDenominations.length > 0 && (
            <section>
              <h4 className="mb-2 text-xs font-black uppercase tracking-wider text-slate-800">
                Conteo físico por denominación
              </h4>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {countedDenominations.map((denom) => (
                  <div
                    key={denom.value}
                    className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="min-w-0 truncate font-bold text-slate-700" title={denom.label}>{denom.label}</span>
                    <span className="shrink-0 font-mono font-semibold tabular-nums text-slate-500 print:whitespace-normal">
                      {breakdown[denom.value]} × {formatCurrencyRD(denom.value)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {report.diffReason && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <span className="font-black uppercase">Justificación del descuadre:</span>{" "}
              {report.diffReason}
            </div>
          )}

          <section>
            <h4 className="mb-2 text-xs font-black uppercase tracking-wider text-slate-800">
              Movimientos del turno ({movements.length})
            </h4>
            {movements.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-400">
                No se registraron movimientos de efectivo en este turno.
              </p>
            ) : (
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full min-w-0 table-fixed text-left text-[11px]">
                  <thead className="bg-slate-50 text-[10px] font-black uppercase text-slate-500">
                    <tr>
                      <th className="w-[4.5rem] px-3 py-2">Hora</th>
                      <th className="w-[8.5rem] px-3 py-2">Movimiento</th>
                      <th className="px-3 py-2">Concepto</th>
                      <th className="w-[7.5rem] px-3 py-2 text-right">Monto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {movements.map((movement) => (
                      <tr key={`${movement.createdAt}-${movement.type}-${movement.amount}`}>
                        <td className="px-3 py-2 font-mono tabular-nums text-slate-500">{formatTime(movement.createdAt)}</td>
                        <td className="px-3 py-2 font-semibold text-slate-700 print:whitespace-normal">
                          {MOVEMENT_LABELS[movement.type] || movement.type}
                        </td>
                        <td className="px-3 py-2 text-slate-600 break-words print:whitespace-normal">{movement.reason || "—"}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap print:whitespace-normal">
                          {movement.type === "RETIRO_MANUAL" ? "-" : "+"}
                          {formatCurrencyRD(movement.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {includeSaleDetails && (
            <section className="break-before-auto">
              <h4 className="mb-2 text-xs font-black uppercase tracking-wider text-slate-800">
                Detalle de ventas del turno ({sales.length})
              </h4>
              {sales.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-400">
                  No se registraron ventas en este turno.
                </p>
              ) : (
                <div className="space-y-2">
                  {sales.map((sale) => (
                    <div key={sale.number} className="rounded-xl border border-slate-200 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-slate-200 pb-2">
                        <div className="min-w-0 text-[11px]">
                          <span className="font-black text-slate-900">Venta #{sale.number}</span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="font-semibold text-slate-600">{formatTime(sale.createdAt)}</span>
                          {sale.customerName && (
                            <>
                              <span className="mx-1.5 text-slate-300">·</span>
                              <span className="break-words font-semibold text-slate-600 print:whitespace-normal">{sale.customerName}</span>
                            </>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                            {paymentLabel(sale.paymentType)}
                          </span>
                          {sale.affectsCash && (
                            <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                              Afecta caja
                            </span>
                          )}
                          {sale.status === "VOIDED" && (
                            <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                              Anulada
                            </span>
                          )}
                          <span className="font-mono text-xs font-black tabular-nums text-slate-900 whitespace-nowrap print:whitespace-normal">
                            {formatCurrencyRD(sale.total)}
                          </span>
                        </div>
                      </div>
                      <div className="mt-2 space-y-1">
                        {sale.lines.map((line, index) => (
                          <div
                            key={`${line.productName}-${index}`}
                            className="flex items-start justify-between gap-3 text-[11px] text-slate-600"
                          >
                            <span className="min-w-0 flex-1 break-words font-medium text-slate-700 print:whitespace-normal">{line.productName}</span>
                            <span className="shrink-0 font-mono tabular-nums text-slate-500 whitespace-nowrap print:whitespace-normal">
                              {line.quantity} × {formatCurrencyRD(line.unitPrice)}
                            </span>
                            <span className="shrink-0 font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap print:whitespace-normal">
                              {formatCurrencyRD(line.lineTotal)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          <p className="border-t border-slate-200 pt-3 text-center text-[10px] text-slate-400">
            Generado el {formatDateTime(new Date())} · KortaBusiness · Control diario de caja
          </p>
        </div>

        <footer className="cash-report-no-print flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 p-4">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700">
            <input
              type="checkbox"
              checked={includeSaleDetails}
              onChange={(event) => setIncludeSaleDetails(event.target.checked)}
              className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
            />
            Incluir detalle de ventas
          </label>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100"
            >
              Cerrar
            </button>
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-extrabold text-white shadow-md transition-colors hover:bg-slate-800"
            >
              <Printer className="h-4 w-4 text-emerald-400" />
              Imprimir / Guardar PDF
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
