"use client";

import { useState, useEffect, useMemo } from "react";
import Decimal from "decimal.js";
import {
  Wallet,
  ArrowDownRight,
  ArrowUpRight,
  Lock,
  Unlock,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Clock,
  Coins,
  FileText,
  Search,
} from "lucide-react";
import {
  formatCurrencyRD,
  DOP_DENOMINATIONS,
  calculateCountedCash,
  validateAndParseAmount,
} from "@/lib/money";
import { CashSessionReportModal, type CashReportSale } from "@/app/components/CashSessionReportModal";
import { AutoFitAmount } from "@/app/components/AutoFitAmount";

interface CashMovement {
  id: string;
  type: string;
  amount: string;
  reason?: string;
  createdAt: string;
}

interface CashReport {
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

type CashSale = CashReportSale;

interface CashSessionSummary {
  id: string;
  sessionNumber: number;
  userName: string;
  status: "OPEN" | "CLOSED";
  openingAmount: string;
  expectedAmount: string;
  countedAmount: string | null;
  difference: string | null;
  openedAt: string;
  closedAt: string | null;
  salesCount: number;
}

const MOVEMENT_LABELS: Record<string, string> = {
  VENTA_EFECTIVO: "Venta en efectivo",
  ABONO_EFECTIVO: "Abono de cliente",
  INGRESO_MANUAL: "Ingreso manual",
  RETIRO_MANUAL: "Retiro manual",
};

export default function CashPage() {
  const [report, setReport] = useState<CashReport | null>(null);
  const [movements, setMovements] = useState<CashMovement[]>([]);
  const [sales, setSales] = useState<CashSale[]>([]);
  const [sessions, setSessions] = useState<CashSessionSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  // Consulta de turnos y ventas
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [selectedReport, setSelectedReport] = useState<CashReport | null>(null);
  const [selectedMovements, setSelectedMovements] = useState<CashMovement[]>([]);
  const [selectedSales, setSelectedSales] = useState<CashSale[]>([]);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [isReportLoading, setIsReportLoading] = useState(false);
  const [sessionSearch, setSessionSearch] = useState("");
  const [sessionStatusFilter, setSessionStatusFilter] = useState<"ALL" | "OPEN" | "CLOSED">("ALL");
  const [saleSearch, setSaleSearch] = useState("");
  const [saleStatusFilter, setSaleStatusFilter] = useState<"ALL" | "CONFIRMED" | "VOIDED">("ALL");
  const [salePaymentFilter, setSalePaymentFilter] = useState<"ALL" | "CONTADO" | "CREDITO">("ALL");

  // Modales
  const [isOpeningModalOpen, setIsOpeningModalOpen] = useState(false);
  const [isClosingModalOpen, setIsClosingModalOpen] = useState(false);
  const [isMovementModalOpen, setIsMovementModalOpen] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportData, setReportData] = useState<{
    report: CashReport;
    movements: CashMovement[];
    sales: CashSale[];
  } | null>(null);
  const [generateReportOnClose, setGenerateReportOnClose] = useState(false);
  const [movementType, setMovementType] = useState<"INGRESO_MANUAL" | "RETIRO_MANUAL">("RETIRO_MANUAL");

  // Inputs de apertura
  const [openingInput, setOpeningInput] = useState("5000.00");

  // Inputs de movimiento manual
  const [movAmount, setMovAmount] = useState("");
  const [movReason, setMovReason] = useState("");

  // Inputs de arqueo de cierre
  const [denominationCounts, setDenominationCounts] = useState<Record<string, number>>({});
  const [diffReason, setDiffReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/cash")
      .then(async (response) => {
        if (!response.ok) throw new Error("No se pudieron cargar los datos de caja.");
        return await response.json() as {
          report?: CashReport | null;
          movements?: CashMovement[];
          sales?: CashSale[];
          allSessions?: CashSessionSummary[];
        };
      })
      .then((data) => {
        if (cancelled) return;
        setReport(data.report ?? null);
        setMovements(data.movements ?? []);
        setSales(data.sales ?? []);
        setSessions(data.allSessions ?? []);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setReport(null);
          setMovements([]);
          setSales([]);
          setSessions([]);
          setLoadError(error instanceof Error ? error.message : "No se pudieron cargar los datos de caja.");
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const refreshCashData = () => {
    setIsLoading(true);
    setLoadError(null);
    setRefreshKey((current) => current + 1);
  };

  // Detalle de un turno seleccionado del historial
  useEffect(() => {
    if (!selectedSessionId) return;

    let cancelled = false;
    fetch(`/api/cash?sessionId=${encodeURIComponent(selectedSessionId)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("No se pudo cargar el detalle del turno.");
        return await response.json() as {
          report?: CashReport | null;
          movements?: CashMovement[];
          sales?: CashSale[];
        };
      })
      .then((data) => {
        if (cancelled) return;
        setSelectedReport(data.report ?? null);
        setSelectedMovements(data.movements ?? []);
        setSelectedSales(data.sales ?? []);
      })
      .catch(() => {
        if (cancelled) return;
        setSelectedReport(null);
        setSelectedMovements([]);
        setSelectedSales([]);
      })
      .finally(() => {
        if (!cancelled) setIsDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSessionId]);

  const displayedMovements = selectedSessionId ? selectedMovements : movements;
  const displayedSales = selectedSessionId ? selectedSales : sales;

  const filteredSessions = useMemo(() => sessions.filter((session) => {
    const matchesStatus = sessionStatusFilter === "ALL" || session.status === sessionStatusFilter;
    const query = sessionSearch.trim().toLowerCase();
    const matchesQuery = !query
      || session.userName.toLowerCase().includes(query)
      || String(session.sessionNumber).includes(query)
      || session.status.toLowerCase().includes(query);
    return matchesStatus && matchesQuery;
  }), [sessions, sessionSearch, sessionStatusFilter]);

  const filteredSales = useMemo(() => displayedSales.filter((sale) => {
    const matchesStatus = saleStatusFilter === "ALL" || sale.status === saleStatusFilter;
    const matchesPayment = salePaymentFilter === "ALL" || sale.paymentType === salePaymentFilter;
    const query = saleSearch.trim().toLowerCase();
    const matchesQuery = !query
      || String(sale.number).includes(query)
      || (sale.customerName ?? "").toLowerCase().includes(query)
      || sale.paymentType.toLowerCase().includes(query)
      || sale.lines.some((line) => line.productName.toLowerCase().includes(query));
    return matchesStatus && matchesPayment && matchesQuery;
  }), [displayedSales, saleSearch, saleStatusFilter, salePaymentFilter]);

  const openReport = (nextReport: CashReport, nextMovements: CashMovement[], nextSales: CashSale[]) => {
    setReportData({ report: nextReport, movements: nextMovements, sales: nextSales });
    setIsReportOpen(true);
  };

  const openReportForSession = async (sessionId: string) => {
    if (isReportLoading) return;
    try {
      setIsReportLoading(true);
      const response = await fetch(`/api/cash?sessionId=${encodeURIComponent(sessionId)}`);
      if (!response.ok) throw new Error("No se pudo generar el reporte del turno.");
      const data = await response.json() as {
        report?: CashReport | null;
        movements?: CashMovement[];
        sales?: CashSale[];
      };
      if (!data.report) throw new Error("El turno seleccionado no tiene un arqueo disponible.");
      openReport(data.report, data.movements ?? [], data.sales ?? []);
    } catch (error: unknown) {
      setLoadError(error instanceof Error ? error.message : "No se pudo generar el reporte del turno.");
    } finally {
      setIsReportLoading(false);
    }
  };

  // Total físico calculado por billetes y monedas
  const countedFromDenominations = calculateCountedCash(denominationCounts);
  const expectedDecimal = new Decimal(report?.expectedAmount ?? "0");
  const countedDecimal = new Decimal(countedFromDenominations || "0");
  const differenceDecimal = countedDecimal.minus(expectedDecimal);

  // Apertura de caja
  const handleOpenCash = async () => {
    if (isSubmitting) return;
    try {
      setIsSubmitting(true);
      setActionError(null);
      const openingAmount = validateAndParseAmount(openingInput);
      if (openingAmount.isNegative()) throw new Error("El fondo de apertura no puede ser negativo.");
      const res = await fetch("/api/cash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "OPEN",
          openingAmount: openingAmount.toFixed(2),
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Error al abrir la caja");
      }

      setIsOpeningModalOpen(false);
      refreshCashData();
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : "Error al abrir la caja.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Movimiento manual (retiro / ingreso)
  const handleSaveMovement = async () => {
    if (isSubmitting) return;
    try {
      setIsSubmitting(true);
      setActionError(null);
      const amount = validateAndParseAmount(movAmount);
      if (!amount.isPositive()) {
        setActionError("El monto debe ser mayor que cero");
        return;
      }
      if (!movReason.trim()) {
        setActionError("El motivo del movimiento es obligatorio");
        return;
      }

      const res = await fetch("/api/cash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "MOVEMENT",
          cashSessionId: report?.sessionId,
          type: movementType,
          amount: amount.toFixed(2),
          reason: movReason,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Error al registrar movimiento");
      }

      setIsMovementModalOpen(false);
      setMovAmount("");
      setMovReason("");
      refreshCashData();
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : "Error al registrar el movimiento.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Cierre de caja y arqueo
  const handleCloseCash = async () => {
    if (isSubmitting) return;
    try {
      setIsSubmitting(true);
      setActionError(null);
      if (!differenceDecimal.isZero() && !diffReason.trim()) {
        setActionError("Hay una diferencia entre el efectivo esperado y el contado. La justificación es obligatoria.");
        return;
      }

      const res = await fetch("/api/cash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CLOSE",
          cashSessionId: report?.sessionId,
          denominationCounts,
          diffReason: diffReason.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Error al cerrar la caja");
      }

      const closedReport = await res.json() as CashReport;
      setIsClosingModalOpen(false);
      setDenominationCounts({});
      setDiffReason("");
      if (generateReportOnClose && report) {
        openReport(
          { ...report, ...closedReport, denominationBreakdown: closedReport.denominationBreakdown ?? report.denominationBreakdown ?? null },
          movements,
          sales,
        );
      }
      setGenerateReportOnClose(false);
      refreshCashData();
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : "Error al cerrar la caja.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Encabezado y Estado de Caja */}
      <div className="bg-white rounded-3xl p-6 shadow-xs border border-slate-200/80 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
            report?.status === "OPEN" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"
          }`}>
            <Wallet className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-black text-slate-900 tracking-tight">Caja y Arqueo Diario</h1>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                report?.status === "OPEN" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-slate-100 text-slate-700"
              }`}>
                {report?.status === "OPEN"
                  ? `TURNO ABIERTO #${report.sessionNumber}`
                  : isLoading ? "CARGANDO CAJA" : "SIN TURNO ABIERTO"}
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Responsable: <span className="font-bold text-slate-700">{report?.userName || "—"}</span> · Moneda: Pesos Dominicanos (RD$)
            </p>
          </div>
        </div>

        {/* Acciones de Caja */}
        <div className="flex items-center gap-2.5">
          {report?.status === "OPEN" ? (
            <>
              <button
                onClick={() => {
                  setMovementType("RETIRO_MANUAL");
                  setActionError(null);
                  setIsMovementModalOpen(true);
                }}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all flex items-center gap-1.5"
              >
                <ArrowDownRight className="w-4 h-4 text-rose-600" />
                Retiro de Efectivo
              </button>
              <button
                onClick={() => {
                  setMovementType("INGRESO_MANUAL");
                  setActionError(null);
                  setIsMovementModalOpen(true);
                }}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all flex items-center gap-1.5"
              >
                <ArrowUpRight className="w-4 h-4 text-emerald-600" />
                Ingreso Manual
              </button>
              <button
                onClick={() => {
                  setActionError(null);
                  setIsClosingModalOpen(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-95 text-white text-xs font-extrabold shadow-sm transition-all flex items-center gap-1.5"
              >
                <Lock className="w-4 h-4 text-emerald-400" />
                REALIZAR CIERRE DIARIO
              </button>
              <button
                onClick={() => openReport(report, movements, sales)}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all flex items-center gap-1.5"
              >
                <FileText className="w-4 h-4 text-slate-500" />
                Reporte PDF
              </button>
            </>
          ) : (
            <button
              disabled={isLoading || isSubmitting}
              onClick={() => {
                setActionError(null);
                setIsOpeningModalOpen(true);
              }}
              className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-extrabold shadow-md transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Unlock className="w-4 h-4" />
              ABRIR TURNO DE CAJA
            </button>
          )}
        </div>
      </div>

      {loadError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {loadError}
        </div>
      )}

      {!isLoading && !loadError && !report && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 px-5 py-4">
          <h2 className="font-bold text-sky-950">No hay un turno abierto</h2>
          <p className="mt-1 text-sm text-sky-800">
            Abre un turno para registrar movimientos y realizar el arqueo de efectivo.
          </p>
        </div>
      )}

      {/* Tarjetas Financieras del Turno Actual */}
      {report && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {/* Fondo Inicial */}
          <div className="min-w-0 bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              Fondo Inicial
            </span>
            <AutoFitAmount
              value={formatCurrencyRD(report.openingAmount)}
              maxFontSize={18}
              className="font-mono font-black text-slate-900"
            />
            <span className="text-[10px] text-slate-500 font-medium">Apertura de turno</span>
          </div>

          {/* Ventas Efectivo */}
          <div className="min-w-0 bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              Ventas en Efectivo
            </span>
            <AutoFitAmount
              value={`+${formatCurrencyRD(report.cashSales)}`}
              maxFontSize={18}
              className="font-mono font-black text-emerald-700"
            />
            <span className="text-[10px] text-slate-500 font-medium">Cobradas al contado</span>
          </div>

          {/* Abonos Clientes */}
          <div className="min-w-0 bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              Abonos de Deuda
            </span>
            <AutoFitAmount
              value={`+${formatCurrencyRD(report.customerAbonos)}`}
              maxFontSize={18}
              className="font-mono font-black text-emerald-700"
            />
            <span className="text-[10px] text-slate-500 font-medium">Recibidos en efectivo</span>
          </div>

          {/* Ingresos Manuales */}
          <div className="min-w-0 bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              Ingresos Manuales
            </span>
            <AutoFitAmount
              value={`+${formatCurrencyRD(report.manualIngresos)}`}
              maxFontSize={18}
              className="font-mono font-black text-slate-800"
            />
            <span className="text-[10px] text-slate-500 font-medium">Cambio extra / otros</span>
          </div>

          {/* Retiros Manuales */}
          <div className="min-w-0 bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              Retiros / Salidas
            </span>
            <AutoFitAmount
              value={`-${formatCurrencyRD(report.manualRetiros)}`}
              maxFontSize={18}
              className="font-mono font-black text-rose-600"
            />
            <span className="text-[10px] text-slate-500 font-medium">Hielo, compras, banco</span>
          </div>

          {/* Total Esperado en Caja (Destacado) */}
          <div className="min-w-0 bg-gradient-to-br from-emerald-50 via-white to-teal-50/60 rounded-2xl p-4 shadow-xs border-2 border-emerald-500/30">
            <span className="text-[11px] font-black text-emerald-800 uppercase tracking-wider block mb-1">
              Efectivo Esperado
            </span>
            <AutoFitAmount
              value={formatCurrencyRD(report.expectedAmount)}
              maxFontSize={20}
              className="font-mono font-black text-emerald-800"
            />
            <span className="text-[10px] text-slate-500 font-medium">Debe haber en caja</span>
          </div>
        </div>
      )}

      {/* Historial de Movimientos del turno visible */}
      <div className="bg-white rounded-3xl p-6 shadow-xs border border-slate-200/80 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              {selectedSessionId ? "Movimientos del Turno Seleccionado" : "Movimientos del Turno Actual"}
            </h2>
            {isDetailLoading && <p className="text-[11px] text-slate-400">Cargando detalle del turno...</p>}
          </div>
          <span className="text-xs text-slate-500 font-semibold">{displayedMovements.length} transacciones</span>
        </div>

        {displayedMovements.length === 0 ? (
          <div className="text-center py-10 text-slate-400 text-xs">
            No se han registrado movimientos en esta sesión aún.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-3">Hora</th>
                  <th className="py-2.5 px-3">Tipo de Movimiento</th>
                  <th className="py-2.5 px-3">Motivo / Concepto</th>
                  <th className="py-2.5 px-3 text-right">Monto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedMovements.map((m) => {
                  const isPositive = m.type !== "RETIRO_MANUAL";
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/50">
                      <td className="py-2.5 px-3 font-mono text-slate-500">
                        {new Date(m.createdAt).toLocaleTimeString("es-DO", { hour: "2-digit", minute: "2-digit" })}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                          m.type === "VENTA_EFECTIVO" ? "bg-emerald-50 text-emerald-800" :
                          m.type === "ABONO_EFECTIVO" ? "bg-blue-50 text-blue-800" :
                          m.type === "INGRESO_MANUAL" ? "bg-teal-50 text-teal-800" : "bg-rose-50 text-rose-800"
                        }`}>
                          {MOVEMENT_LABELS[m.type] || m.type.split("_").join(" ")}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 font-medium">
                        {m.reason || "Sin detalle"}
                      </td>
                      <td className={`whitespace-nowrap py-2.5 px-3 text-right font-bold font-mono tabular-nums ${isPositive ? "text-emerald-700" : "text-rose-600"}`}>
                        {isPositive ? "+" : "-"}{formatCurrencyRD(m.amount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {sessions.length > 0 && (
        <section className="bg-white rounded-3xl p-6 shadow-xs border border-slate-200/80 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">Turnos recientes</h2>
              <p className="text-xs text-slate-500 mt-1">Consulta aperturas, cierres, ventas y diferencias de caja.</p>
            </div>
            <span className="text-xs text-slate-500 font-semibold">
              {filteredSessions.length} de {sessions.length} turnos
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={sessionSearch}
                onChange={(event) => setSessionSearch(event.target.value)}
                placeholder="Buscar por turno, responsable o estado"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <select
              value={sessionStatusFilter}
              onChange={(event) => setSessionStatusFilter(event.target.value as "ALL" | "OPEN" | "CLOSED")}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
              aria-label="Filtrar turnos por estado"
            >
              <option value="ALL">Todos los estados</option>
              <option value="OPEN">Abiertos</option>
              <option value="CLOSED">Cerrados</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-3">Turno</th>
                  <th className="py-2.5 px-3">Responsable / apertura</th>
                  <th className="py-2.5 px-3 text-right">Fondo inicial</th>
                  <th className="py-2.5 px-3 text-right">Esperado</th>
                  <th className="py-2.5 px-3 text-right">Contado</th>
                  <th className="py-2.5 px-3 text-right">Diferencia</th>
                  <th className="py-2.5 px-3 text-center">Ventas</th>
                  <th className="py-2.5 px-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSessions.map((session) => {
                  const difference = session.difference === null ? null : new Decimal(session.difference);
                  const isSelected = selectedSessionId === session.id;
                  return (
                    <tr
                      key={session.id}
                      className={isSelected ? "bg-emerald-50/60 hover:bg-emerald-50" : "hover:bg-slate-50/50"}
                    >
                      <td className="py-3 px-3">
                        <span className={`inline-flex px-2 py-1 rounded-md font-bold text-[10px] ${
                          session.status === "OPEN" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"
                        }`}>
                          {session.status === "OPEN" ? "ABIERTO" : "CERRADO"} #{session.sessionNumber}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="block font-semibold text-slate-800">{session.userName}</span>
                        <span className="text-slate-500">
                          <Calendar className="inline w-3 h-3 mr-1" />
                          {new Date(session.openedAt).toLocaleString("es-DO", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                          {session.closedAt && (
                            <>
                              <span className="mx-1.5">·</span>
                              <Clock className="inline w-3 h-3 mr-1" />
                              {new Date(session.closedAt).toLocaleTimeString("es-DO", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </>
                          )}
                        </span>
                      </td>
                      <td className="whitespace-nowrap py-3 px-3 text-right font-mono tabular-nums">{formatCurrencyRD(session.openingAmount)}</td>
                      <td className="whitespace-nowrap py-3 px-3 text-right font-mono tabular-nums">{formatCurrencyRD(session.expectedAmount)}</td>
                      <td className="whitespace-nowrap py-3 px-3 text-right font-mono tabular-nums">
                        {session.countedAmount === null ? "—" : formatCurrencyRD(session.countedAmount)}
                      </td>
                      <td className={`whitespace-nowrap py-3 px-3 text-right font-mono font-bold tabular-nums ${
                        difference === null || difference.isZero()
                          ? "text-slate-500"
                          : difference.isNegative() ? "text-rose-600" : "text-amber-700"
                      }`}>
                        {difference === null ? "—" : formatCurrencyRD(difference.toFixed(2))}
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-slate-700">{session.salesCount}</td>
                      <td className="py-3 px-3">
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => {
                              setSelectedReport(null);
                              setSelectedMovements([]);
                              setSelectedSales([]);
                              setSelectedSessionId(isSelected ? null : session.id);
                              setIsDetailLoading(!isSelected);
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                          >
                            {isSelected ? "Ocultar" : "Ver detalle"}
                          </button>
                          <button
                            onClick={() => { void openReportForSession(session.id); }}
                            disabled={isReportLoading}
                            title="Generar reporte PDF del turno"
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                          >
                            PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredSessions.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-400">No hay turnos que coincidan con los filtros.</p>
            )}
          </div>
        </section>
      )}

      {/* REGISTRO FILTRABLE DE VENTAS DEL TURNO VISIBLE */}
      <section className="bg-white rounded-3xl p-6 shadow-xs border border-slate-200/80 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              {selectedSessionId ? "Ventas del Turno Seleccionado" : "Ventas del Turno Actual"}
            </h2>
            <p className="text-xs text-slate-500 mt-1">Filtra por número, cliente, producto, estado o método de pago.</p>
          </div>
          <span className="text-xs text-slate-500 font-semibold">
            {filteredSales.length} de {displayedSales.length} ventas
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={saleSearch}
              onChange={(event) => setSaleSearch(event.target.value)}
              placeholder="Buscar venta, cliente o producto"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <select
            value={saleStatusFilter}
            onChange={(event) => setSaleStatusFilter(event.target.value as "ALL" | "CONFIRMED" | "VOIDED")}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
            aria-label="Filtrar ventas por estado"
          >
            <option value="ALL">Todos los estados</option>
            <option value="CONFIRMED">Confirmadas</option>
            <option value="VOIDED">Anuladas</option>
          </select>
          <select
            value={salePaymentFilter}
            onChange={(event) => setSalePaymentFilter(event.target.value as "ALL" | "CONTADO" | "CREDITO")}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500"
            aria-label="Filtrar ventas por método de pago"
          >
            <option value="ALL">Todos los pagos</option>
            <option value="CONTADO">Contado</option>
            <option value="CREDITO">Crédito</option>
          </select>
          {(selectedReport || report) && (
            <button
              onClick={() => {
                const activeReport = selectedReport ?? report;
                if (activeReport) openReport(activeReport, displayedMovements, displayedSales);
              }}
              className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 flex items-center gap-1.5"
            >
              <FileText className="w-4 h-4 text-emerald-400" />
              Reporte PDF
            </button>
          )}
        </div>

        {isDetailLoading ? (
          <p className="py-8 text-center text-xs text-slate-400">Cargando ventas del turno...</p>
        ) : filteredSales.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">No se registraron ventas con estos filtros.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-3">Hora</th>
                  <th className="py-2.5 px-3">Venta</th>
                  <th className="py-2.5 px-3">Cliente</th>
                  <th className="py-2.5 px-3">Pago</th>
                  <th className="py-2.5 px-3">Estado</th>
                  <th className="py-2.5 px-3">Productos</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-center">Caja</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSales.map((sale) => (
                  <tr key={sale.number} className="hover:bg-slate-50/50">
                    <td className="py-2.5 px-3 font-mono text-slate-500">
                      {new Date(sale.createdAt).toLocaleTimeString("es-DO", { hour: "2-digit", minute: "2-digit" })}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-800">#{sale.number}</td>
                    <td className="py-2.5 px-3 text-slate-700">{sale.customerName || "Mostrador"}</td>
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                        sale.paymentType === "CREDITO" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-700"
                      }`}>
                        {sale.paymentType === "CREDITO" ? "CRÉDITO" : "CONTADO"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                        sale.status === "VOIDED" ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"
                      }`}>
                        {sale.status === "VOIDED" ? "ANULADA" : "CONFIRMADA"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {sale.lines.length} {sale.lines.length === 1 ? "producto" : "productos"}
                      <span className="block text-[10px] text-slate-400 truncate max-w-[220px]">
                        {sale.lines.map((line) => line.productName).join(", ")}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-2.5 px-3 text-right font-mono font-bold tabular-nums text-slate-900">
                      {formatCurrencyRD(sale.total)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {sale.affectsCash && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-[10px] font-bold text-emerald-700">
                          SÍ
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* MODAL 1: APERTURA DE CAJA */}
      {isOpeningModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 w-full max-w-md space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
                <Unlock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 text-base">Apertura de Turno de Caja</h3>
                <p className="text-xs text-slate-500">Ingrese el monto inicial con que inicia la caja</p>
              </div>
            </div>

            {actionError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                {actionError}
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1.5">Fondo Inicial en Efectivo (RD$)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={openingInput}
                onChange={(e) => setOpeningInput(e.target.value)}
                inputMode="decimal"
                className="w-full min-w-0 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-mono text-base font-bold tabular-nums text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-500 outline-none sm:text-lg"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setIsOpeningModalOpen(false)}
                className="flex-1 py-3 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleOpenCash}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md disabled:opacity-50"
              >
                {isSubmitting ? "Abriendo..." : "Confirmar Apertura"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: INGRESO O RETIRO MANUAL */}
      {isMovementModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 w-full max-w-md space-y-4">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                movementType === "INGRESO_MANUAL" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
              }`}>
                {movementType === "INGRESO_MANUAL" ? <ArrowUpRight className="w-5 h-5" /> : <ArrowDownRight className="w-5 h-5" />}
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 text-base">
                  {movementType === "INGRESO_MANUAL" ? "Ingreso Manual de Efectivo" : "Retiro Manual de Efectivo"}
                </h3>
                <p className="text-xs text-slate-500">
                  {movementType === "INGRESO_MANUAL" ? "Suma al efectivo esperado" : "Resta del efectivo esperado (exige motivo)"}
                </p>
              </div>
            </div>

            {actionError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                {actionError}
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Monto en RD$</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                placeholder="0.00"
                value={movAmount}
                onChange={(e) => setMovAmount(e.target.value)}
                inputMode="decimal"
                className="w-full min-w-0 px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-sm font-bold tabular-nums text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-500 outline-none sm:text-base"
              />
            </div>

            {movementType === "RETIRO_MANUAL" && (
              <p className="text-[11px] text-slate-500">
                Los retiros superiores a RD$1,000 requieren permiso de autorización.
              </p>
            )}

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Motivo Obligatorio</label>
              <input
                type="text"
                placeholder="Ej: Pago de hielo, bolsitas plásticas..."
                value={movReason}
                onChange={(e) => setMovReason(e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setIsMovementModalOpen(false)}
                className="flex-1 py-3 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSaveMovement}
                className="flex-1 py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-md disabled:opacity-50"
              >
                {isSubmitting ? "Registrando..." : "Registrar Movimiento"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: ARQUEO DE CAJA Y CIERRE DIARIO PASO A PASO */}
      {isClosingModalOpen && report && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col my-auto max-h-[92vh]">
            {/* Header del Cierre */}
            <div className="p-5 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center">
                  <Coins className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base">Arqueo Físico y Cierre Diario de Caja</h3>
                  <p className="text-xs text-slate-500 font-medium">Turno #{report.sessionNumber} · {report.userName}</p>
                </div>
              </div>
              <button
                onClick={() => setIsClosingModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            {/* Contenido con Desglose de Denominaciones */}
            <div className="p-6 overflow-y-auto space-y-5">
              {actionError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{actionError}</span>
                </div>
              )}

              {/* Comparador de Efectivo */}
              <div className="grid grid-cols-1 gap-3 bg-gradient-to-r from-emerald-50/70 via-white to-slate-50 border-2 border-emerald-500/30 p-4 rounded-2xl shadow-sm sm:grid-cols-3">
                <div className="min-w-0">
                  <span className="text-[10px] text-slate-500 uppercase font-black block mb-1">Efectivo Esperado</span>
                  <AutoFitAmount
                    value={formatCurrencyRD(report.expectedAmount)}
                    maxFontSize={18}
                    className="font-mono font-bold text-slate-900"
                  />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-emerald-800 uppercase font-black block mb-1">Efectivo Contado</span>
                  <AutoFitAmount
                    value={formatCurrencyRD(countedFromDenominations)}
                    maxFontSize={20}
                    className="font-mono font-black text-emerald-700"
                  />
                </div>
                <div className="min-w-0 border-l border-emerald-200/60 pl-3">
                  <span className="text-[10px] text-slate-500 uppercase font-black block mb-1">Diferencia</span>
                  <AutoFitAmount
                    value={differenceDecimal.isZero() ? formatCurrencyRD("0.00") : formatCurrencyRD(differenceDecimal.toFixed(2))}
                    maxFontSize={18}
                    className={`font-mono font-black ${
                      differenceDecimal.isZero() ? "text-emerald-700" :
                      differenceDecimal.isNegative() ? "text-rose-600" : "text-amber-700"
                    }`}
                  />
                </div>
              </div>

              {/* Mensaje de Estado del Arqueo */}
              {differenceDecimal.isZero() ? (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Caja Cuadrada Exacta: El conteo físico coincide exactamente con las operaciones registradas.</span>
                </div>
              ) : (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs font-medium space-y-1">
                  <div className="font-bold flex items-center gap-1.5 text-amber-800">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <span>Descuadre detectado: {differenceDecimal.isNegative() ? "Faltante en caja" : "Sobrante en caja"}</span>
                  </div>
                  <p className="text-[11px] text-amber-700">
                    Debe ingresar obligatoriamente una justificación para poder asentar el cierre inmutable en auditoría.
                  </p>
                </div>
              )}

              {/* Tabla de Denominaciones del Peso Dominicano (RD$) */}
              <div>
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">
                  Conteo Físico por Billetes y Monedas (RD$)
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  {DOP_DENOMINATIONS.map((denom) => {
                    const count = denominationCounts[denom.value] || 0;
                    const subtotal = new Decimal(denom.value).mul(count).toFixed(2);
                    return (
                      <div
                        key={denom.value}
                        className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                      >
                        <span className="shrink-0 truncate font-bold text-slate-700 w-20 sm:w-24">{denom.label}</span>
                        <div className="flex min-w-0 items-center gap-1">
                          <span className="text-slate-400 text-[10px]">cant:</span>
                          <input
                            type="number"
                            min="0"
                            max="1000000"
                            step="1"
                            value={count || ""}
                            placeholder="0"
                            onChange={(e) => {
                              const val = e.target.value === "" ? 0 : Number(e.target.value);
                              if (!Number.isSafeInteger(val) || val < 0 || val > 1000000) return;
                              setDenominationCounts((prev) => ({
                                ...prev,
                                [denom.value]: val,
                              }));
                            }}
                            className="w-14 shrink-0 py-1 px-2 text-center bg-white border border-slate-200 rounded-lg font-mono font-bold tabular-nums text-slate-900 focus:ring-1 focus:ring-emerald-500 outline-none"
                          />
                        </div>
                        <AutoFitAmount
                          value={formatCurrencyRD(subtotal)}
                          maxFontSize={12}
                          minFontSize={8}
                          className="min-w-0 flex-1 text-right font-mono font-semibold text-slate-500"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Campo de Justificación Obligatoria si hay descuadre */}
              {!differenceDecimal.isZero() && (
                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1">
                    Justificación Obligatoria del Descuadre
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Detalle la causa del descuadre (ej: error en cambio devuelto, billete dañado descartado...)"
                    value={diffReason}
                    onChange={(e) => setDiffReason(e.target.value)}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:ring-2 focus:ring-amber-500 outline-none"
                  />
                </div>
              )}
            </div>

            {/* Footer con Confirmación */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 space-y-3">
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={generateReportOnClose}
                  onChange={(event) => setGenerateReportOnClose(event.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
                />
                Generar reporte PDF con el detalle de ventas al asentar el cierre (opcional)
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setIsClosingModalOpen(false)}
                  className="flex-1 py-3 border border-slate-200 bg-white rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleCloseCash}
                  className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Lock className="w-4 h-4" />
                  {isSubmitting ? "PROCESANDO CIERRE..." : "ASENTAR CIERRE DEFINITIVO"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isReportOpen && reportData && (
        <CashSessionReportModal
          isOpen={isReportOpen}
          onClose={() => setIsReportOpen(false)}
          report={reportData.report}
          movements={reportData.movements}
          sales={reportData.sales}
        />
      )}
    </div>
  );
}
