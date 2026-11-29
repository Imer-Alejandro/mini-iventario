"use client";

import { createPortal } from "react-dom";
import { Printer, CheckCircle2, X, PlusCircle } from "lucide-react";
import { formatCurrencyRD } from "@/lib/money";

interface ThermalTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  sale: {
    number: number;
    createdAt: string | Date;
    customerName?: string;
    paymentType: string;
    total: string;
    paidAmount?: string;
    changeAmount?: string;
    lines: Array<{
      productName: string;
      quantity: string;
      unit?: string;
      unitPrice: string;
      lineTotal: string;
    }>;
  } | null;
}

export function ThermalTicketModal({ isOpen, onClose, sale }: ThermalTicketModalProps) {
  if (!isOpen || !sale) return null;

  const handlePrint = () => {
    window.print();
  };

  const saleDate = new Date(sale.createdAt).toLocaleString("es-DO", {
    dateStyle: "short",
    timeStyle: "medium",
  });
  const customerName = sale.customerName?.trim();

  return createPortal(
    <div className="receipt-print-root fixed inset-0 z-50 flex h-[100dvh] items-center justify-center p-3 sm:p-4 bg-[#0B192C]/40 backdrop-blur-md animate-in fade-in duration-200">
      <div className="glass-modal flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/90 shadow-2xl">
        {/* Header con Estado de Éxito */}
        <div className="receipt-no-print shrink-0 bg-gradient-to-r from-emerald-600 to-emerald-700 p-4 text-white flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="font-extrabold text-sm block leading-tight">¡Venta #{sale.number} Exitosa!</span>
              <span className="text-[11px] text-emerald-100 font-medium">Ticket registrado e inventario descontado</span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 shrink-0 rounded-full text-white/80 hover:text-white hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Vista previa del Ticket Térmico de 80mm */}
        <div className="min-h-0 flex-1 overflow-y-auto bg-slate-100/70 p-4 sm:p-5 flex justify-center">
          <div className="receipt-print bg-white p-6 rounded-2xl shadow-sm border border-slate-200/90 w-full font-mono text-xs text-slate-800 space-y-3 leading-relaxed">
            {/* Encabezado del Comercio */}
            <div className="text-center border-b border-dashed border-slate-300 pb-3">
              <h2 className="text-base font-black text-slate-900 tracking-wider">KORTA BUSINESS</h2>
              <p className="text-[10px] text-slate-500 font-sans font-bold">Carnicería & Cortes Selectos</p>
              <p className="text-[10px] text-slate-500">RNC: 1-31-98765-4</p>
              <p className="text-[10px] text-slate-500">Av. 27 de Febrero #204, Santo Domingo</p>
              <p className="text-[10px] text-slate-500">Tel: (809) 555-0199</p>
            </div>

            {/* Metadatos de la Venta */}
            <div className="space-y-0.5 border-b border-dashed border-slate-300 pb-2 text-[11px]">
              <div className="flex min-w-0 justify-between gap-2">
                <span className="shrink-0">TICKET #:</span>
                <span className="min-w-0 break-words text-right font-black tabular-nums text-slate-900">{sale.number}</span>
              </div>
              <div className="flex min-w-0 justify-between gap-2">
                <span className="shrink-0">FECHA:</span>
                <span className="min-w-0 break-words text-right tabular-nums">{saleDate}</span>
              </div>
              {customerName && (
                <div className="flex min-w-0 justify-between gap-2">
                  <span className="shrink-0">CLIENTE:</span>
                  <span className="min-w-0 max-w-[70%] break-words text-right font-bold">{customerName}</span>
                </div>
              )}
              <div className="flex min-w-0 justify-between gap-2">
                <span className="shrink-0">CONDICIÓN:</span>
                <span className="min-w-0 break-words text-right font-bold text-emerald-800">{sale.paymentType}</span>
              </div>
            </div>

            {/* Desglose de Artículos */}
            <div className="border-b border-dashed border-slate-300 pb-2 space-y-1.5">
              <div className="flex justify-between text-[10px] font-bold text-slate-400">
                <span>DESCRIPCIÓN</span>
                <span>IMPORTE</span>
              </div>
              {sale.lines.map((l, i) => (
                <div key={i} className="text-[11px]">
                  <div className="break-words font-bold text-slate-900">{l.productName}</div>
                  <div className="flex min-w-0 justify-between gap-2 text-[10px] leading-tight text-slate-600">
                    <span className="min-w-0 break-words tabular-nums">
                      {l.quantity}{l.unit ? ` ${l.unit}` : ""} × {formatCurrencyRD(l.unitPrice)}
                      {l.unit ? `/${l.unit}` : ""}
                    </span>
                    <span className="min-w-0 max-w-[45%] break-words text-right font-bold tabular-nums text-slate-900">
                      {formatCurrencyRD(l.lineTotal)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Totales y Liquidación */}
            <div className="space-y-1 pt-1 text-[11px]">
              <div className="flex min-w-0 justify-between gap-2 text-slate-600">
                <span className="shrink-0">SUBTOTAL:</span>
                <span className="min-w-0 break-words text-right font-mono tabular-nums leading-tight">
                  {formatCurrencyRD(sale.total)}
                </span>
              </div>
              <div className="flex min-w-0 justify-between gap-2 text-[10px] text-slate-500">
                <span className="min-w-0 break-words pr-2">ITBIS (0% tasa cero en carnes):</span>
                <span className="shrink-0 font-mono tabular-nums">RD$ 0.00</span>
              </div>
              <div className="flex min-w-0 justify-between gap-2 border-t border-slate-300 pt-1.5 font-black text-slate-900">
                <span className="shrink-0">TOTAL:</span>
                <span className="min-w-0 max-w-[55%] break-words text-right font-mono text-xs tabular-nums leading-tight sm:text-sm">
                  {formatCurrencyRD(sale.total)}
                </span>
              </div>

              {sale.paidAmount && (
                <div className="flex min-w-0 justify-between gap-2 pt-1 text-slate-600">
                  <span className="shrink-0">PAGÓ CON:</span>
                  <span className="min-w-0 break-words text-right font-mono tabular-nums leading-tight">
                    {formatCurrencyRD(sale.paidAmount)}
                  </span>
                </div>
              )}
              {sale.changeAmount && (
                <div className="flex min-w-0 justify-between gap-2 font-bold text-emerald-800">
                  <span className="shrink-0">DEVUELTA / CAMBIO:</span>
                  <span className="min-w-0 break-words text-right font-mono tabular-nums leading-tight">
                    {formatCurrencyRD(sale.changeAmount)}
                  </span>
                </div>
              )}
            </div>

            {/* Pie de Ticket y Simulación de Código de Barras */}
            <div className="text-center pt-3 border-t border-dashed border-slate-300 text-[10px] text-slate-500 space-y-1.5">
              <p className="font-bold text-slate-700">¡GRACIAS POR SU PREFERENCIA!</p>
              <p className="text-[9px]">Conserve su ticket para cualquier duda o consulta.</p>
              <div className="pt-2 text-[10px] tracking-widest text-slate-400 font-mono">
                ||| || ||||| || |||||||| |||| | |||
              </div>
            </div>
          </div>
        </div>

        {/* Botones de Acción */}
        <div className="receipt-no-print shrink-0 border-t border-slate-200/80 bg-white/90 p-3 sm:p-4 flex gap-2.5">
          <button
            onClick={handlePrint}
            className="flex-1 py-3.5 bg-[#0B192C] hover:bg-[#182C44] text-white font-bold rounded-2xl shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer text-xs sm:text-sm"
          >
            <Printer className="w-4 h-4 shrink-0 text-emerald-400" />
            Imprimir Ticket Térmico
          </button>
          <button
            onClick={onClose}
            className="px-5 py-3.5 border border-slate-200/80 bg-white hover:bg-slate-50 text-slate-700 font-bold rounded-2xl transition-all cursor-pointer text-xs sm:text-sm flex items-center gap-1.5"
          >
            <PlusCircle className="w-4 h-4 shrink-0 text-slate-500" />
            Nueva Venta
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
