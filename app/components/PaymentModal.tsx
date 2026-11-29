"use client";

import { useRef, useState } from "react";
import {
  X,
  CreditCard,
  Banknote,
  UserCheck,
  AlertTriangle,
  ShieldCheck,
  Clock,
} from "lucide-react";
import { AutoFitAmount } from "@/app/components/AutoFitAmount";
import { TactileNumpad } from "./TactileNumpad";
import { calculateChange, formatCurrencyRD, checkCreditAvailability } from "@/lib/money";

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  totalAmount: string;
  items: Array<{
    name: string;
    quantity: string;
    unit: string;
    unitPrice: string;
    lineTotal: string;
  }>;
  customer?: {
    id: string;
    name: string;
    creditLimit: string;
    balance: string;
    status: string;
  } | null;
  onCompleteSale: (params: {
    paymentType: "CONTADO" | "CREDITO";
    paymentMethod: "EFECTIVO" | "TARJETA";
    paidAmount?: string;
    changeAmount?: string;
  }) => Promise<void>;
}

export function PaymentModal({
  isOpen,
  onClose,
  totalAmount,
  items,
  customer,
  onCompleteSale,
}: PaymentModalProps) {
  const [paymentType, setPaymentType] = useState<"CONTADO" | "CREDITO">("CONTADO");
  const [paymentMethod, setPaymentMethod] = useState<"EFECTIVO" | "TARJETA">("EFECTIVO");
  const [paidInput, setPaidInput] = useState(totalAmount);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);

  if (!isOpen) return null;

  // Cálculo exacto de cambio con Decimal.js
  const enteredAmount = paidInput.endsWith(".") ? paidInput.slice(0, -1) || "0" : paidInput || "0";
  const amountForCalculation = enteredAmount.startsWith(".") ? `0${enteredAmount}` : enteredAmount;
  const changeCalc = calculateChange(amountForCalculation, totalAmount);

  // Verificación de crédito si selecciona venta a crédito
  let creditStatus = null;
  if (paymentType === "CREDITO") {
    if (customer) {
      creditStatus = checkCreditAvailability(customer.balance, customer.creditLimit, totalAmount);
    }
  }
  const creditBlocked = paymentType === "CREDITO"
    && (!customer || customer.status === "BLOCKED" || (creditStatus !== null && !creditStatus.allowed));

  const handleQuickAmount = (val: string) => {
    setErrorMsg(null);
    if (val === "Exacto") {
      setPaidInput(totalAmount);
    } else {
      setPaidInput(val);
    }
  };

  const handleSubmit = async () => {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    try {
      setIsSubmitting(true);
      setErrorMsg(null);

      if (paymentType === "CONTADO" && paymentMethod === "EFECTIVO") {
        if (!changeCalc.isSufficient) {
          setErrorMsg(`El monto recibido es insuficiente. Falta ${formatCurrencyRD(changeCalc.remainingDue)}`);
          return;
        }
      }

      if (paymentType === "CREDITO") {
        if (!customer) {
          setErrorMsg("Para vender a crédito debe seleccionar un cliente previamente");
          return;
        }
        if (customer.status === "BLOCKED") {
          setErrorMsg("El cliente está bloqueado y no puede comprar a crédito.");
          return;
        }
        if (creditStatus && !creditStatus.allowed) {
          setErrorMsg(`El saldo excede el límite de crédito en ${formatCurrencyRD(creditStatus.exceededAmount)}. Ajusta el monto o selecciona otro cliente.`);
          return;
        }
      }

      await onCompleteSale({
        paymentType,
        paymentMethod,
        paidAmount: paymentType === "CONTADO" && paymentMethod === "EFECTIVO" ? amountForCalculation : undefined,
        changeAmount: paymentType === "CONTADO" && paymentMethod === "EFECTIVO" ? changeCalc.change : undefined,
      });

      onClose();
    } catch (error: unknown) {
      setErrorMsg(error instanceof Error ? error.message : "Error al procesar la venta");
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const customerInitials = customer
    ? customer.name
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "MO";

  const currentTime = new Date().toLocaleTimeString("es-DO", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="fixed inset-0 z-50 flex h-[100dvh] items-center justify-center p-3 sm:p-5 bg-[#0B192C]/40 backdrop-blur-md animate-in fade-in duration-200">
      <div className="glass-modal flex max-h-[calc(100dvh-1.5rem)] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-white/90 shadow-2xl md:flex-row">
        {/* COLUMNA IZQUIERDA: RESUMEN DE TRANSACCIÓN (Estilo Bitepoint) */}
        <div className="flex max-h-[38dvh] w-full min-w-0 shrink-0 flex-col justify-between overflow-y-auto border-b border-slate-200/70 bg-white/60 p-4 sm:p-5 md:max-h-none md:min-h-0 md:w-5/12 md:border-b-0 md:border-r">
          <div>
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs uppercase font-extrabold tracking-wider text-slate-400">
                Detalle del Pedido
              </span>
              <span className="text-xs font-bold text-slate-500 bg-white/80 px-2 py-0.5 rounded-full border border-slate-200/60">
                {items.length} líneas
              </span>
            </div>

            {/* Pill de Información de Cliente (Estilo Bitepoint con initials) */}
            <div className="bg-white/90 p-3.5 rounded-2xl border border-white shadow-xs mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#0B192C] to-[#1E293B] text-white font-black flex items-center justify-center text-sm shadow-xs">
                  {customerInitials}
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-extrabold text-slate-900 text-sm truncate">
                    {customer ? customer.name : "Cliente Mostrador (Contado)"}
                  </h4>
                  <div className="flex items-center gap-2 text-[11px] text-slate-500 font-medium">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3 text-slate-400" />
                      {currentTime}
                    </span>
                    <span>•</span>
                    <span>{customer ? "Cuenta Corriente" : "Venta Rápida"}</span>
                  </div>
                </div>
              </div>

              {customer && (
                <div className="mt-2.5 flex min-w-0 items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px]">
                  <span className="min-w-0 truncate text-slate-500">Deuda actual:</span>
                  <AutoFitAmount
                    value={formatCurrencyRD(customer.balance)}
                    maxFontSize={11}
                    minFontSize={9}
                    className="min-w-0 max-w-[10rem] font-mono font-bold text-amber-700"
                  />
                </div>
              )}
            </div>

            {/* Lista de Líneas de Productos */}
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {items.map((it, idx) => (
                <div
                  key={idx}
                  className="flex min-w-0 items-center justify-between gap-2 py-1.5 text-xs border-b border-slate-100/80"
                >
                  <div className="min-w-0 flex-1 pr-2">
                    <span className="font-bold text-slate-800 block truncate">{it.name}</span>
                    <span
                      className="block truncate text-[11px] tabular-nums text-slate-500"
                      title={`${it.quantity} ${it.unit} × ${formatCurrencyRD(it.unitPrice)}`}
                    >
                      {it.quantity} {it.unit} × {formatCurrencyRD(it.unitPrice)}
                    </span>
                  </div>
                  <span
                    className="min-w-0 max-w-[7rem] truncate text-right font-mono font-bold tabular-nums text-slate-900"
                    title={formatCurrencyRD(it.lineTotal)}
                  >
                    {formatCurrencyRD(it.lineTotal)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Desglose Financiero */}
          <div className="mt-4 pt-4 border-t border-slate-200/70">
            <div className="space-y-1 text-xs">
              <div className="flex min-w-0 justify-between gap-2 text-slate-500">
                <span className="min-w-0 truncate">Subtotal ({items.length} artículos)</span>
                <span
                  className="min-w-0 max-w-[9rem] truncate text-right font-mono font-semibold tabular-nums"
                  title={formatCurrencyRD(totalAmount)}
                >
                  {formatCurrencyRD(totalAmount)}
                </span>
              </div>
              <div className="flex min-w-0 justify-between gap-2 text-slate-500">
                <span className="min-w-0 truncate">ITBIS (0% exento en carnes frescas)</span>
                <span className="shrink-0 font-mono font-semibold tabular-nums">RD$ 0.00</span>
              </div>
              <div className="flex min-w-0 items-baseline justify-between gap-2 border-t border-slate-200/80 pt-2.5">
                <span className="shrink-0 text-sm font-black uppercase tracking-tight text-slate-900">TOTAL A COBRAR</span>
                <div className="min-w-0 flex-1 text-right">
                  <AutoFitAmount
                    value={formatCurrencyRD(totalAmount)}
                    maxFontSize={30}
                    minFontSize={16}
                    className="font-black font-mono text-[#0B192C] tracking-tight"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* COLUMNA DERECHA: SELECCIÓN DE MÉTODO, TECLADO TÁCTIL Y COBRO */}
        <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-white/80 p-4 sm:p-5 md:w-7/12">
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            {/* Header con botón cerrar */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div>
                <h3 className="font-black text-slate-900 text-lg">Método de Pago</h3>
                <p className="text-xs text-slate-500 font-medium">Seleccione la forma de liquidación</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="w-8 h-8 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Pestañas Selectoras de Método (Efectivo / Tarjeta / Crédito) */}
            <div className="grid grid-cols-3 gap-2 mb-4">
              <button
                type="button"
                onClick={() => {
                  setPaymentType("CONTADO");
                  setPaymentMethod("EFECTIVO");
                }}
                className={`py-3 px-2 rounded-2xl text-xs font-black flex flex-col items-center gap-1.5 border transition-all cursor-pointer ${
                  paymentType === "CONTADO" && paymentMethod === "EFECTIVO"
                    ? "bg-[#0B192C] text-white border-[#0B192C] shadow-md shadow-[#0B192C]/20"
                    : "bg-white/80 text-slate-700 border-slate-200/80 hover:bg-white"
                }`}
              >
                <Banknote className="w-5 h-5 text-emerald-400" />
                Efectivo
              </button>

              <button
                type="button"
                onClick={() => {
                  setPaymentType("CONTADO");
                  setPaymentMethod("TARJETA");
                }}
                className={`py-3 px-2 rounded-2xl text-xs font-black flex flex-col items-center gap-1.5 border transition-all cursor-pointer ${
                  paymentType === "CONTADO" && paymentMethod === "TARJETA"
                    ? "bg-[#0B192C] text-white border-[#0B192C] shadow-md shadow-[#0B192C]/20"
                    : "bg-white/80 text-slate-700 border-slate-200/80 hover:bg-white"
                }`}
              >
                <CreditCard className="w-5 h-5 text-sky-400" />
                Tarjeta POS
              </button>

              <button
                type="button"
                onClick={() => setPaymentType("CREDITO")}
                className={`py-3 px-2 rounded-2xl text-xs font-black flex flex-col items-center gap-1.5 border transition-all cursor-pointer ${
                  paymentType === "CREDITO"
                    ? "bg-[#0B192C] text-white border-[#0B192C] shadow-md shadow-[#0B192C]/20"
                    : "bg-white/80 text-slate-700 border-slate-200/80 hover:bg-white"
                }`}
              >
                <UserCheck className="w-5 h-5 text-amber-400" />
                A Crédito
              </button>
            </div>

            {/* Alerta de Error si ocurre */}
            {errorMsg && (
              <div className="mb-3 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                <span className="min-w-0 break-words tabular-nums">{errorMsg}</span>
              </div>
            )}

            {/* CASO 1: EFECTIVO (Bitepoint layout: display grande, chips, keypad, live change) */}
            {paymentType === "CONTADO" && paymentMethod === "EFECTIVO" && (
              <div className="space-y-3">
                {/* Display LUMINOSO de Efectivo Entregado & Devuelta (CERO fondos negros agresivos) */}
                <div className="flex min-w-0 items-center justify-between rounded-2xl border-2 border-emerald-500/30 bg-gradient-to-br from-emerald-50/70 via-white to-slate-50 p-3.5 shadow-sm">
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 block mb-0.5">
                      Efectivo Recibido
                    </span>
                    <div className="flex min-w-0 items-baseline gap-1">
                      <span className="shrink-0 text-sm font-bold text-slate-500">RD$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label="Efectivo recibido"
                        autoComplete="off"
                        maxLength={17}
                        placeholder="0.00"
                        value={paidInput}
                        onFocus={(event) => event.currentTarget.select()}
                        onChange={(event) => {
                          const nextValue = event.currentTarget.value.replace(",", ".");
                          if (
                            nextValue === "" ||
                            /^\d{1,14}(?:\.\d{0,2})?$/.test(nextValue) ||
                            /^\.\d{1,2}$/.test(nextValue)
                          ) {
                            setPaidInput(nextValue);
                            setErrorMsg(null);
                          }
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            void handleSubmit();
                          }
                        }}
                        className="w-full min-w-0 bg-transparent text-3xl sm:text-4xl font-black font-mono text-slate-900 tracking-tight outline-none"
                      />
                    </div>
                  </div>

                  <div className="min-w-0 max-w-[50%] border-l border-emerald-200/60 pl-4 text-right">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block mb-0.5">
                      Cambio / Devuelta
                    </span>
                    <AutoFitAmount
                      value={changeCalc.isSufficient
                        ? formatCurrencyRD(changeCalc.change)
                        : `Falta ${formatCurrencyRD(changeCalc.remainingDue)}`}
                      maxFontSize={30}
                      minFontSize={14}
                      className={`font-black font-mono ${
                        changeCalc.isSufficient ? "text-emerald-700" : "text-rose-600"
                      }`}
                    />
                  </div>
                </div>

                {/* Teclado Táctil con Chips de RD$ */}
                <TactileNumpad
                  value={paidInput}
                  onChange={(value) => {
                    setPaidInput(value);
                    setErrorMsg(null);
                  }}
                  maxDecimals={2}
                  maxIntegerDigits={14}
                  prefix="RD$"
                  quickAmounts={["100", "500", "1000", "2000", "Exacto"]}
                  onQuickAmountSelect={handleQuickAmount}
                />
              </div>
            )}

            {/* CASO 2: TARJETA DE CRÉDITO/DÉBITO */}
            {paymentType === "CONTADO" && paymentMethod === "TARJETA" && (
              <div className="p-6 bg-slate-50/80 border border-slate-200/80 rounded-2xl text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-sky-100 text-sky-800 flex items-center justify-center mx-auto">
                  <CreditCard className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-900 text-base">Terminal de Tarjeta (Verifone / Cardnet)</h4>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
                    Cobre <span className="break-words font-black tabular-nums text-slate-900">{formatCurrencyRD(totalAmount)}</span> en la terminal bancaria externa y confirme para cerrar el ticket.
                  </p>
                </div>
              </div>
            )}

            {/* CASO 3: VENTA A CRÉDITO CON EVALUACIÓN FINANCIERA */}
            {paymentType === "CREDITO" && (
              <div className="space-y-3">
                {customer ? (
                  <div className="bg-amber-50/70 border border-amber-200/80 p-4 rounded-2xl space-y-2.5">
                    <div className="flex items-center justify-between pb-2 border-b border-amber-200/60">
                      <span className="text-xs font-bold text-amber-900">Estado de Cuenta del Cliente</span>
                      <span className="text-[10px] font-bold text-amber-800 bg-amber-200/60 px-2 py-0.5 rounded-full">
                        {customer.status}
                      </span>
                    </div>

                    <div className="space-y-1 text-xs">
                      <div className="flex min-w-0 justify-between gap-2 text-slate-600">
                        <span className="min-w-0 truncate">Límite de Crédito Aprobado:</span>
                        <span
                          className="min-w-0 max-w-[9rem] truncate text-right font-mono font-bold tabular-nums text-slate-900"
                          title={formatCurrencyRD(customer.creditLimit)}
                        >
                          {formatCurrencyRD(customer.creditLimit)}
                        </span>
                      </div>
                      <div className="flex min-w-0 justify-between gap-2 text-slate-600">
                        <span className="min-w-0 truncate">Deuda Anterior:</span>
                        <span
                          className="min-w-0 max-w-[9rem] truncate text-right font-mono font-bold tabular-nums text-slate-900"
                          title={formatCurrencyRD(customer.balance)}
                        >
                          {formatCurrencyRD(customer.balance)}
                        </span>
                      </div>
                      <div className="flex min-w-0 justify-between gap-2 border-t border-amber-200/60 pt-1.5 font-bold text-slate-900">
                        <span className="min-w-0 truncate">Nueva Deuda Acumulada:</span>
                        <span
                          className="min-w-0 max-w-[9rem] truncate text-right font-mono tabular-nums text-amber-900"
                          title={creditStatus ? formatCurrencyRD(creditStatus.newBalance) : undefined}
                        >
                          {creditStatus ? formatCurrencyRD(creditStatus.newBalance) : "..."}
                        </span>
                      </div>
                      <div className="flex min-w-0 justify-between gap-2 text-slate-600">
                        <span className="min-w-0 truncate">Crédito Restante Disponible:</span>
                        <span
                          className="min-w-0 max-w-[9rem] truncate text-right font-mono font-bold tabular-nums text-emerald-700"
                          title={creditStatus ? formatCurrencyRD(creditStatus.availableCredit) : undefined}
                        >
                          {creditStatus ? formatCurrencyRD(creditStatus.availableCredit) : "..."}
                        </span>
                      </div>
                    </div>

                    {/* Exceso de límite: sin autorización de supervisor en modo unitario */}
                    {creditStatus && !creditStatus.allowed && (
                      <div className="mt-3 p-3 bg-rose-50 border border-rose-200 rounded-xl space-y-1.5">
                        <div className="flex items-center gap-2 text-rose-800 text-xs font-bold">
                          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                          <span className="min-w-0 break-words tabular-nums">
                            Excede el límite en {formatCurrencyRD(creditStatus.exceededAmount)}
                          </span>
                        </div>
                        <p className="text-[11px] font-medium text-rose-700">
                          Ajusta el monto o elige otro cliente para continuar.
                        </p>
                      </div>
                    )}
                    {customer?.status === "BLOCKED" && (
                      <div className="mt-3 p-3 bg-rose-50 border border-rose-200 rounded-xl text-[11px] font-bold text-rose-800">
                        El cliente está bloqueado por morosidad; no se pueden hacer ventas a crédito.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-6 bg-rose-50 border border-rose-200 rounded-2xl text-center text-rose-800 text-xs font-bold space-y-1">
                    <p>No hay un cliente seleccionado para esta venta.</p>
                    <p className="text-slate-500 font-normal">
                      Seleccione un cliente registrado en el mostrador para habilitar la venta a crédito.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Botón Principal de Confirmación (Cobrar): siempre dentro del viewport */}
          <div className="shrink-0 border-t border-slate-100 bg-white/90 pt-3">
            <button
              type="button"
              onClick={handleSubmit}
              disabled={
                isSubmitting ||
                (paymentType === "CONTADO" && paymentMethod === "EFECTIVO" && !changeCalc.isSufficient) ||
                creditBlocked
              }
              className="w-full py-3 sm:py-4 bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 active:scale-98 disabled:opacity-40 text-white font-black rounded-2xl shadow-lg shadow-emerald-600/25 transition-all flex items-center justify-center gap-2 text-sm sm:text-lg cursor-pointer"
            >
              <ShieldCheck className="w-6 h-6 shrink-0 stroke-[2.5]" />
              <span
                className="min-w-0 truncate tabular-nums"
                title={formatCurrencyRD(totalAmount)}
              >
                {isSubmitting
                  ? "Procesando Venta..."
                  : `COBRAR ${formatCurrencyRD(totalAmount)}`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
