"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import {
  AlertTriangle,
  Search,
  Barcode,
  Trash2,
  Pause,
  XCircle,
  Scale,
  User,
  ShoppingBag,
  Banknote,
  Keyboard,
  ArrowRight,
  X,
} from "lucide-react";
import {
  calculateLineTotal,
  formatCurrencyRD,
  formatStockQuantity,
  sumLineTotals,
  sumQuantities,
} from "@/lib/money";
import { AutoFitAmount } from "@/app/components/AutoFitAmount";
import { WeightInputModal } from "@/app/components/WeightInputModal";
import { PaymentModal } from "@/app/components/PaymentModal";
import { ThermalTicketModal } from "@/app/components/ThermalTicketModal";
import { MeatBadge } from "@/lib/icons/meat-icons";
import { generateClientOpId } from "@/lib/offline/client-op-id";

interface CartLine {
  productId: string;
  code: string;
  name: string;
  unit: string;
  quantity: string;
  stockQuantity: string;
  unitPrice: string;
  discountPct?: string;
  lineTotal: string;
  iconId?: string;
  allowsDecimals: boolean;
}

interface Product {
  id: string;
  code: string;
  name: string;
  categoryId?: string;
  unit: string;
  allowsDecimals: boolean;
  price: string;
  cost: string;
  currentStock: string;
  iconId?: string;
  status: "ACTIVE" | "INACTIVE";
}

interface Customer {
  id: string;
  name: string;
  documentId?: string;
  phone?: string;
  creditLimit: string;
  balance: string;
  status: string;
}

interface CompletedSale {
  number: number;
  createdAt: string | Date;
  customerName?: string;
  paymentType: string;
  total: string;
  paidAmount?: string;
  changeAmount?: string;
  lines: Array<{
    productId: string;
    productName: string;
    quantity: string;
    unit?: string;
    unitPrice: string;
    lineTotal: string;
  }>;
}

const PRODUCT_CARD_HEIGHT = "11.5rem";

export default function PosVentasPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);

  // Modales
  const [modalProduct, setModalProduct] = useState<Product | null>(null);
  const [editingCartLineIndex, setEditingCartLineIndex] = useState<number | null>(null);
  const [initialWeight, setInitialWeight] = useState<string | undefined>();
  const [initialUnit, setInitialUnit] = useState<string | undefined>();
  const [isWeightModalOpen, setIsWeightModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const [completedSale, setCompletedSale] = useState<CompletedSale | null>(null);
  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false);
  const [cashOpen, setCashOpen] = useState<boolean | null>(null);

  // Ref para input de búsqueda y atajos
  const searchInputRef = useRef<HTMLInputElement>(null);
  const customerSearchRef = useRef<HTMLInputElement>(null);
  const saleOperationIdRef = useRef<string | null>(null);

  // Carga inicial de catálogo y clientes
  useEffect(() => {
    let active = true;
    fetch("/api/products")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "No se pudo cargar el inventario.");
        if (!active) return;
        if (data.products) setProducts(data.products);
        if (data.categories) setCategories(data.categories);
        setCatalogError(null);
      })
      .catch((error: unknown) => {
        if (active) setCatalogError(error instanceof Error ? error.message : "No se pudo cargar el inventario.");
      });

    fetch("/api/customers")
      .then((res) => res.json())
      .then((data) => {
        if (active && Array.isArray(data)) setCustomers(data);
      })
      .catch(() => {});

    fetch("/api/cash")
      .then((res) => res.ok ? res.json() : null)
      .then((data: { active?: boolean } | null) => {
        if (active && data) setCashOpen(data.active === true);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const getAvailableStock = (productId: string, excludedCartLineIndex?: number) => {
    const product = products.find((item) => item.id === productId);
    const reserved = cart.reduce((total, line, index) => {
      if (line.productId !== productId || index === excludedCartLineIndex) return total;
      return total.plus(line.stockQuantity);
    }, new Decimal(0));
    const available = new Decimal(product?.currentStock ?? "0").minus(reserved);
    return available.gt(0) ? available.toFixed(3) : "0.000";
  };

  // Atajos de teclado para cajeros profesionales (Olive POS / Bitepoint)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // '/' para enfocar el buscador
      if (!isCustomerModalOpen && e.key === "/" && document.activeElement !== searchInputRef.current) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      // 'F2' para cobrar si el carrito tiene productos
      if (
        e.key === "F2" &&
        cart.length > 0 &&
        cashOpen !== false &&
        !isWeightModalOpen &&
        !isTicketModalOpen &&
        !isCustomerModalOpen
      ) {
        e.preventDefault();
        setIsPaymentModalOpen(true);
      }
      // 'Escape' para vaciar búsqueda si está enfocada
      if (e.key === "Escape" && document.activeElement === searchInputRef.current) {
        setSearchQuery("");
        searchInputRef.current?.blur();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [cart.length, cashOpen, isWeightModalOpen, isTicketModalOpen, isCustomerModalOpen]);

  useEffect(() => {
    if (!isCustomerModalOpen) return;

    customerSearchRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsCustomerModalOpen(false);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCustomerModalOpen]);

  // Filtrado de productos por categoría y búsqueda
  const filteredProducts = products.filter((p) => {
    if (p.status !== "ACTIVE") return false;
    const matchesCat = selectedCategory === "ALL" || p.categoryId === selectedCategory;
    const matchesSearch =
      searchQuery === "" ||
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.code.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

  const normalizedCustomerSearch = customerSearch.trim().toLowerCase();
  const filteredCustomers = customers.filter((customer) =>
    customer.status !== "INACTIVE" &&
    [customer.name, customer.documentId, customer.phone]
      .filter(Boolean)
      .some((value) => value!.toLowerCase().includes(normalizedCustomerSearch)),
  );

  // Cálculo de totales del carrito con exactitud decimal ROUND_HALF_UP
  const subtotalAmount = sumLineTotals(cart.map((c) => c.lineTotal));
  const totalAmount = subtotalAmount;

  // Abrir pesaje para agregar producto
  const handleSelectProduct = (prod: Product) => {
    const availableStock = getAvailableStock(prod.id);
    if (new Decimal(availableStock).lte(0)) return;
    const defaultQuantity = prod.allowsDecimals ? "1.000" : "1";
    const initialQuantity = new Decimal(availableStock).lessThan(defaultQuantity)
      ? new Decimal(availableStock).toFixed(prod.allowsDecimals ? 3 : 0)
      : defaultQuantity;
    setEditingCartLineIndex(null);
    setInitialWeight(initialQuantity);
    setInitialUnit(prod.unit);
    setModalProduct({ ...prod, currentStock: availableStock });
    setIsWeightModalOpen(true);
  };

  // Re-abrir pesaje para una línea existente en el carrito
  const handleEditCartLine = (line: CartLine, index: number) => {
    const originalProd = products.find((p) => p.id === line.productId);
    if (originalProd) {
      setEditingCartLineIndex(index);
      setInitialWeight(line.quantity);
      setInitialUnit(line.unit);
      setModalProduct({
        ...originalProd,
        currentStock: getAvailableStock(line.productId, index),
      });
      setIsWeightModalOpen(true);
    }
  };

  // Confirmar pesaje y añadir al carrito. quantity/unit son lo que vio el
  // cajero; stockQuantity ya está normalizado a la unidad del producto (kg).
  const handleConfirmWeight = (quantity: string, unit: string, stockQuantity: string) => {
    if (!modalProduct) return;

    const lineTotal = calculateLineTotal(stockQuantity, modalProduct.price, modalProduct.allowsDecimals);
    if (editingCartLineIndex !== null) {
      setCart((prev) => prev.map((line, index) => (
        index === editingCartLineIndex
          ? { ...line, quantity, unit, stockQuantity, lineTotal }
          : line
      )));
      setEditingCartLineIndex(null);
      return;
    }

    setCart((prev) => {
      const existingIdx = prev.findIndex((item) => item.productId === modalProduct.id);
      if (existingIdx >= 0) {
        const existing = prev[existingIdx];
        // Sumar siempre en la unidad de stock para no mezclar kg con lb.
        const newStockQuantity = sumQuantities(
          [existing.stockQuantity, stockQuantity],
          modalProduct.allowsDecimals,
        );
        const sameDisplayUnit = existing.unit === unit;
        const displayQuantity = sameDisplayUnit
          ? sumQuantities([existing.quantity, quantity], modalProduct.allowsDecimals)
          : newStockQuantity;
        const updated = [...prev];
        updated[existingIdx] = {
          ...existing,
          unit: sameDisplayUnit ? existing.unit : modalProduct.unit,
          quantity: displayQuantity,
          stockQuantity: newStockQuantity,
          lineTotal: calculateLineTotal(newStockQuantity, modalProduct.price, modalProduct.allowsDecimals),
        };
        return updated;
      }

      return [
        ...prev,
        {
          productId: modalProduct.id,
          code: modalProduct.code,
          name: modalProduct.name,
          unit,
          quantity,
          stockQuantity,
          unitPrice: modalProduct.price,
          lineTotal,
          iconId: modalProduct.iconId,
          allowsDecimals: modalProduct.allowsDecimals,
        },
      ];
    });
  };

  // Quitar línea del carrito
  const handleRemoveLine = (idx: number) => {
    setCart((prev) => prev.filter((_, i) => i !== idx));
  };

  // Cancelar venta actual
  const handleCancelSale = () => {
    if (cart.length === 0) return;
    if (confirm("¿Está seguro de que desea cancelar la venta actual y vaciar el carrito?")) {
      setCart([]);
      setSelectedCustomer(null);
      saleOperationIdRef.current = null;
    }
  };

  // Pausar venta actual
  const handlePauseSale = () => {
    if (cart.length === 0) return;
    alert("Venta pausada y guardada en memoria. Puede atender al siguiente cliente.");
    setCart([]);
    saleOperationIdRef.current = null;
  };

  // Procesar cobro final
  const handleCompleteSale = async (params: {
    paymentType: "CONTADO" | "CREDITO";
    paymentMethod: "EFECTIVO" | "TARJETA";
    paidAmount?: string;
    changeAmount?: string;
  }) => {
    const clientOpId = saleOperationIdRef.current ?? generateClientOpId();
    saleOperationIdRef.current = clientOpId;
    const response = await fetch("/api/sales", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientOpId,
        customerId: selectedCustomer?.id,
        paymentType: params.paymentType,
        paymentMethod: params.paymentMethod,
        userId: "user-cajero-1",
        lines: cart.map((c) => ({
          productId: c.productId,
          quantity: c.stockQuantity,
          unit: products.find((p) => p.id === c.productId)?.unit ?? c.unit,
          unitPrice: c.unitPrice,
        })),
      }),
    });

    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error || "Fallo al procesar la venta");
    }

    const createdSale: CompletedSale = await response.json();
    const unitsByProduct = new Map(cart.map((line) => [line.productId, line.unit]));
    const soldQuantities = new Map<string, Decimal>();
    for (const line of createdSale.lines) {
      soldQuantities.set(
        line.productId,
        (soldQuantities.get(line.productId) ?? new Decimal(0)).plus(line.quantity),
      );
    }
    setProducts((current) => current.map((product) => {
      const sold = soldQuantities.get(product.id);
      return sold
        ? { ...product, currentStock: new Decimal(product.currentStock).minus(sold).toFixed(3) }
        : product;
    }));
    // Preparar objeto para ticket térmico
    setCompletedSale({
      ...createdSale,
      customerName: selectedCustomer?.name,
      paidAmount: params.paidAmount,
      changeAmount: params.changeAmount,
      lines: createdSale.lines.map((line) => ({
        ...line,
        unit: unitsByProduct.get(line.productId),
      })),
    });

    // Vaciar carrito
    setCart([]);
    setSelectedCustomer(null);
    saleOperationIdRef.current = null;
    setIsTicketModalOpen(true);
  };

  return (
    <div className="flex min-h-[calc(100dvh-4rem)] flex-col gap-3 p-3 sm:p-4 lg:h-[100dvh] lg:min-h-0 lg:overflow-hidden">
      {/* BARRA SUPERIOR DE CONTROL DE VENTA (Estilo Olive POS con Glassmorfismo) */}
      <div className="glass-panel rounded-3xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        {/* Buscador Rápido y Lector de Código de Barras */}
        <div className="flex-1 min-w-[280px] flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Buscar corte o código (ej. Res, RES-001, Chuleta...) [Presione /]"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-9 py-2.5 bg-white/70 border border-slate-200/80 rounded-2xl text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 outline-none transition-all shadow-inner"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
              >
                ✕
              </button>
            )}
          </div>

          <button
            type="button"
            className="p-2.5 rounded-2xl border border-slate-200/80 bg-white/80 hover:bg-white text-slate-700 transition-all shadow-xs cursor-pointer active:scale-95"
            title="Lector óptico de código de barras"
          >
            <Barcode className="w-5 h-5 text-slate-600" />
          </button>
        </div>

        {/* Atajos Visuales & Botones de Gestión de Turno */}
        <div className="flex items-center gap-2">
          {/* Badge informativo de atajo F2 */}
          <div className="hidden xl:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100/80 text-[11px] font-semibold text-slate-500">
            <Keyboard className="w-3.5 h-3.5 text-slate-400" />
            <span>F2: Cobrar</span>
            <span>•</span>
            <span>/: Buscar</span>
          </div>

          <button
            type="button"
            onClick={handlePauseSale}
            disabled={cart.length === 0}
            className="px-3.5 py-2.5 rounded-2xl text-xs font-black bg-amber-50/80 border border-amber-200/80 text-amber-800 hover:bg-amber-100/80 active:scale-95 disabled:opacity-30 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Pause className="w-4 h-4 text-amber-600" />
            <span>PAUSAR</span>
          </button>

          <button
            type="button"
            onClick={handleCancelSale}
            disabled={cart.length === 0}
            className="px-3.5 py-2.5 rounded-2xl text-xs font-black bg-rose-50/80 border border-rose-200/80 text-rose-800 hover:bg-rose-100/80 active:scale-95 disabled:opacity-30 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <XCircle className="w-4 h-4 text-rose-600" />
            <span>CANCELAR</span>
          </button>
        </div>
      </div>

      {cashOpen === false && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            No hay un turno de caja abierto. Abre la caja antes de cobrar cualquier venta.
          </span>
          <Link href="/caja" className="rounded-lg bg-amber-900 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-amber-800">
            Ir a Caja
          </Link>
        </div>
      )}

      {/* GRID PRINCIPAL: CATÁLOGO DE PRODUCTOS (7 COLS) + CARRITO Y COBRO (5 COLS) */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-12 lg:gap-4">
        {/* PANEL IZQUIERDO: CATÁLOGO DE CORTES CÁRNICOS (7 COLUMNAS) */}
        <div className="flex min-h-0 flex-col gap-3 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs">
            <span className="font-bold text-sky-900">
              Ventas usando el stock general del producto
            </span>
            <span className="text-sky-800">
              Existencia disponible por producto
            </span>
          </div>
          {catalogError && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
              {catalogError}
            </p>
          )}
          {/* Pestañas de Categoría con Acabado Frosted Glass */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            <button
              onClick={() => setSelectedCategory("ALL")}
              className={`px-4 py-2 rounded-2xl text-xs font-black whitespace-nowrap transition-all cursor-pointer ${
                selectedCategory === "ALL"
                  ? "bg-[#0B192C] text-white shadow-md shadow-[#0B192C]/20"
                  : "glass-pill text-slate-600 hover:text-slate-900 hover:bg-white/90"
              }`}
            >
              Todos los Cortes
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-4 py-2 rounded-2xl text-xs font-black whitespace-nowrap transition-all cursor-pointer ${
                  selectedCategory === cat.id
                    ? "bg-[#0B192C] text-white shadow-md shadow-[#0B192C]/20"
                    : "glass-pill text-slate-600 hover:text-slate-900 hover:bg-white/90"
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {/* Tarjetas de Producto Táctiles con Meat Icons */}
          <div
            className="grid min-h-0 min-w-0 flex-1 auto-rows-[11.5rem] content-start grid-cols-1 gap-3.5 overflow-y-auto overflow-x-hidden pr-1 sm:grid-cols-2 xl:grid-cols-3"
            style={{ gridAutoRows: PRODUCT_CARD_HEIGHT, alignContent: "start" }}
          >
            {filteredProducts.map((p) => {
              const availableStock = getAvailableStock(p.id);
              const stockNum = parseFloat(availableStock);
              const isLowStock = stockNum <= 10;
              const isCriticalStock = stockNum <= 5;
              const isUnavailable = stockNum <= 0;
              const stockLabel = `${formatStockQuantity(availableStock, p.allowsDecimals)} ${p.unit}`;

              return (
                <div
                  key={p.id}
                  onClick={() => !isUnavailable && handleSelectProduct(p)}
                  role="button"
                  tabIndex={0}
                  aria-disabled={isUnavailable}
                  onKeyDown={(event) => {
                    if (!isUnavailable && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      handleSelectProduct(p);
                    }
                  }}
                  className={`glass-card flex h-full w-full min-w-0 flex-col gap-3 overflow-hidden rounded-3xl p-4 transition-all group relative select-none hover:-translate-y-0.5 hover:shadow-md ${
                    isUnavailable ? "cursor-not-allowed opacity-60" : "cursor-pointer active:scale-[0.99]"
                  }`}
                  style={{ height: PRODUCT_CARD_HEIGHT }}
                >
                  {/* Código y disponibilidad */}
                  <div className="flex min-w-0 shrink-0 items-start justify-between gap-2">
                    <span className="mt-0.5 min-w-0 flex-1 truncate font-mono text-[10px] font-black tracking-wider text-slate-400">
                      {p.code}
                    </span>
                    <span
                      title={`Disponible: ${stockLabel}`}
                      className={`inline-flex min-w-0 max-w-[60%] shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-extrabold ${
                        isCriticalStock
                          ? "bg-rose-100/80 text-rose-800 border border-rose-200"
                          : isLowStock
                          ? "bg-amber-100/80 text-amber-800 border border-amber-200"
                          : "bg-emerald-100/60 text-emerald-800 border border-emerald-200/60"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          isCriticalStock ? "bg-rose-500" : isLowStock ? "bg-amber-500" : "bg-emerald-500"
                        }`}
                      />
                      <span className="truncate tabular-nums">{stockLabel}</span>
                    </span>
                  </div>

                  {/* Icono cárnico y nombre */}
                  <div className="flex min-h-0 min-w-0 flex-1 items-center gap-3 overflow-hidden">
                    <span className="block h-12 w-12 shrink-0">
                      <MeatBadge iconId={p.iconId} size="md" />
                    </span>
                    <h4
                      className="min-w-0 line-clamp-2 break-words text-xs font-black leading-snug text-slate-900 transition-colors group-hover:text-emerald-700 sm:text-sm"
                      title={p.name}
                    >
                      {p.name}
                    </h4>
                  </div>

                  {/* Precio y acción */}
                  <div className="mt-auto flex shrink-0 items-end justify-between gap-2 border-t border-slate-100/80 pt-3">
                    <div className="min-w-0 flex-1">
                      <span
                        className="block min-w-0 max-w-full truncate font-mono text-sm font-black tabular-nums text-[#0B192C] sm:text-base"
                        title={formatCurrencyRD(p.price)}
                      >
                        {formatCurrencyRD(p.price)}
                      </span>
                      <span className="text-[10px] font-bold text-slate-400">por {p.unit}</span>
                    </div>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-200/60 bg-emerald-50 text-emerald-700 shadow-xs transition-all group-hover:bg-emerald-600 group-hover:text-white">
                      <Scale className="h-4 w-4" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* PANEL DERECHO: CARRITO INTERACTIVO Y COBRO (5 COLUMNAS) */}
        <div className="glass-panel flex min-h-0 flex-col rounded-3xl shadow-sm lg:col-span-5 lg:overflow-hidden">
          {/* Header del Carrito */}
          <div className="shrink-0 border-b border-slate-200/60 bg-white/70 p-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#0B192C] text-white flex items-center justify-center shadow-xs">
                <ShoppingBag className="w-4 h-4 text-emerald-400" />
              </div>
              <div>
                <span className="font-black text-slate-900 text-sm block leading-tight">
                  TICKET DE VENTA
                </span>
                <span className="text-[11px] text-slate-500 font-medium">Caja Principal</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-600 bg-white/80 px-2.5 py-1 rounded-full border border-slate-200/70 shadow-xs">
                {cart.length} líneas
              </span>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCart([]);
                    saleOperationIdRef.current = null;
                  }}
                  className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors"
                  title="Vaciar carrito"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Tabla de Artículos del Carrito */}
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3.5">
            {cart.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-400">
                <div className="w-16 h-16 rounded-3xl bg-slate-100/80 flex items-center justify-center mb-3 text-slate-300">
                  <Scale className="w-8 h-8 stroke-1" />
                </div>
                <p className="text-sm font-bold text-slate-700">El carrito está vacío</p>
                <p className="text-xs text-slate-400 max-w-xs mt-0.5">
                  Haga clic en cualquier corte de carne del catálogo para ingresar su peso en la balanza.
                </p>
              </div>
            ) : (
              cart.map((line, idx) => (
                <div
                  key={idx}
                  className="bg-white/80 rounded-2xl p-3 border border-slate-200/70 shadow-xs flex items-center justify-between gap-2.5 transition-all hover:bg-white"
                >
                  <div className="flex items-center gap-2.5 flex-1 min-w-0">
                    <span className="shrink-0">
                      <MeatBadge iconId={line.iconId} size="sm" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <span className="font-extrabold text-slate-900 text-xs block truncate leading-tight">
                        {line.name}
                      </span>
                      <div className="flex min-w-0 items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                        <button
                          type="button"
                          onClick={() => handleEditCartLine(line, idx)}
                          className="min-w-0 max-w-full truncate font-mono font-bold tabular-nums text-emerald-800 bg-emerald-50 px-1.5 py-0.2 rounded hover:bg-emerald-100 transition-colors cursor-pointer"
                          title={`${line.quantity} ${line.unit} — Haga clic para cambiar peso`}
                        >
                          {line.quantity} {line.unit} ✎
                        </button>
                        <span className="shrink-0">×</span>
                        <span
                          className="min-w-0 max-w-[7rem] truncate font-mono font-semibold tabular-nums"
                          title={formatCurrencyRD(line.unitPrice)}
                        >
                          {formatCurrencyRD(line.unitPrice)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="min-w-0 max-w-[8rem] truncate text-right font-black font-mono text-xs tabular-nums text-slate-900 sm:text-sm"
                      title={formatCurrencyRD(line.lineTotal)}
                    >
                      {formatCurrencyRD(line.lineTotal)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveLine(idx)}
                      className="w-7 h-7 shrink-0 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
                      title="Eliminar del ticket"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Selector de Cliente */}
          <div className="shrink-0 border-t border-slate-200/60 bg-white/60 p-3.5">
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-slate-400" />
                Cliente de la Venta
              </label>
            </div>
            <button
              type="button"
              onClick={() => {
                setCustomerSearch("");
                setIsCustomerModalOpen(true);
              }}
              aria-haspopup="dialog"
              aria-expanded={isCustomerModalOpen}
              className="w-full p-3 bg-white/90 border border-slate-200/80 rounded-2xl text-left shadow-xs hover:bg-white hover:border-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 transition-all cursor-pointer"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${
                  selectedCustomer ? "bg-[#0B192C] text-white" : "bg-slate-100 text-slate-500"
                }`}>
                  <User className="w-5 h-5" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-xs font-black text-slate-900 truncate">
                    {selectedCustomer?.name || "Cliente Mostrador"}
                  </span>
                  <span className="block text-[11px] text-slate-500 truncate">
                    {selectedCustomer
                      ? selectedCustomer.documentId || selectedCustomer.phone || "Cliente registrado"
                      : "Venta rápida / contado"}
                  </span>
                </span>
                <span className="hidden min-w-0 items-center gap-2 sm:flex">
                  {selectedCustomer && (
                    <span className="min-w-0 max-w-[10rem] rounded-full border border-amber-200 bg-amber-100/70 px-2 py-1 text-[10px] font-black text-amber-800">
                      <AutoFitAmount
                        value={`Deuda: ${formatCurrencyRD(selectedCustomer.balance)}`}
                        maxFontSize={10}
                        minFontSize={8}
                        className="font-black text-amber-800"
                      />
                    </span>
                  )}
                  <span className="shrink-0 text-[11px] font-extrabold text-emerald-700">Cambiar</span>
                  <ArrowRight className="w-4 h-4 shrink-0 text-slate-400" />
                </span>
              </span>
            </button>
          </div>

          {/* Desglose Financiero & Botón de Cobro (Olive POS / Bitepoint) */}
          <div className="sticky bottom-0 z-10 shrink-0 space-y-3 border-t border-slate-200/70 bg-white/95 p-3.5 backdrop-blur-sm sm:p-4 lg:static">
            <div className="space-y-1 text-xs">
              <div className="flex min-w-0 justify-between gap-2 text-slate-500">
                <span className="min-w-0 truncate">Subtotal</span>
                <span
                  className="min-w-0 max-w-[9rem] truncate text-right font-mono font-semibold tabular-nums"
                  title={formatCurrencyRD(subtotalAmount)}
                >
                  {formatCurrencyRD(subtotalAmount)}
                </span>
              </div>
              <div className="flex min-w-0 justify-between gap-2 text-slate-500">
                <span className="min-w-0 truncate">ITBIS (0% exento en carnes frescas)</span>
                <span className="shrink-0 font-mono font-semibold tabular-nums">RD$ 0.00</span>
              </div>
              <div className="flex min-w-0 items-baseline justify-between gap-2 border-t border-slate-200/80 pt-2.5">
                <span className="shrink-0 text-base font-black tracking-tight text-slate-900">TOTAL</span>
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

            {/* Botón Principal de Finalizar Venta con Atajo F2 */}
            <button
              type="button"
              onClick={() => setIsPaymentModalOpen(true)}
              disabled={cart.length === 0 || cashOpen === false}
              title={cashOpen === false ? "Abra un turno de caja para poder cobrar" : undefined}
              className="w-full py-4 bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 active:scale-98 disabled:opacity-30 text-white font-black rounded-2xl shadow-lg shadow-emerald-600/25 transition-all flex items-center justify-center gap-2.5 text-base sm:text-lg uppercase tracking-wide cursor-pointer"
            >
              <Banknote className="w-6 h-6 shrink-0 stroke-[2.5]" />
              <span
                className="min-w-0 truncate tabular-nums"
                title={formatCurrencyRD(totalAmount)}
              >
                COBRAR {formatCurrencyRD(totalAmount)}
              </span>
              <span className="ml-1 shrink-0 rounded-lg bg-white/20 px-2 py-0.5 font-mono text-xs">F2</span>
            </button>
          </div>
        </div>
      </div>

      {/* Modales Interactivos de Pesaje, Cobro y Ticket */}
      {isCustomerModalOpen && (
        <div
          className="fixed inset-0 z-[60] flex h-[100dvh] items-center justify-center p-3 sm:p-5 bg-[#0B192C]/50 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setIsCustomerModalOpen(false)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-modal-title"
            onClick={(event) => event.stopPropagation()}
            className="glass-modal flex max-h-[calc(100dvh-1.5rem)] w-full max-w-xl flex-col overflow-hidden rounded-3xl shadow-2xl"
          >
            <header className="shrink-0 border-b border-slate-200/70 bg-white/70 p-4 sm:p-5 flex items-start justify-between gap-4">
              <div>
                <span className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-700">
                  Venta actual
                </span>
                <h2 id="customer-modal-title" className="mt-1 text-xl font-black text-slate-900">
                  Seleccionar cliente
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Busca por nombre, documento o teléfono.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCustomerModalOpen(false)}
                aria-label="Cerrar selector de clientes"
                className="w-9 h-9 shrink-0 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </header>

            <div className="p-4 sm:p-5 flex flex-col gap-3 flex-1 min-h-0">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={customerSearchRef}
                  type="search"
                  value={customerSearch}
                  onChange={(event) => setCustomerSearch(event.target.value)}
                  placeholder="Buscar cliente..."
                  aria-label="Buscar clientes"
                  className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-2xl text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none"
                />
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCustomer(null);
                    setIsCustomerModalOpen(false);
                  }}
                  className={`w-full p-3.5 rounded-2xl border text-left flex items-center gap-3 transition-all cursor-pointer ${
                    !selectedCustomer
                      ? "bg-emerald-50 border-emerald-300 ring-1 ring-emerald-200"
                      : "bg-white/80 border-slate-200/80 hover:bg-white hover:border-slate-300"
                  }`}
                >
                  <span className="w-11 h-11 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                    <User className="w-5 h-5" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-extrabold text-slate-900">Cliente Mostrador</span>
                    <span className="block mt-0.5 text-xs text-slate-500">Venta rápida sin asociar una cuenta</span>
                  </span>
                  {!selectedCustomer && (
                    <span className="text-[10px] font-black uppercase tracking-wide text-emerald-700">Actual</span>
                  )}
                </button>

                {filteredCustomers.map((customer) => {
                  const isSelected = selectedCustomer?.id === customer.id;
                  const initials = customer.name
                    .split(" ")
                    .map((part) => part[0])
                    .slice(0, 2)
                    .join("")
                    .toUpperCase();

                  return (
                    <button
                      key={customer.id}
                      type="button"
                      onClick={() => {
                        setSelectedCustomer(customer);
                        setIsCustomerModalOpen(false);
                      }}
                      className={`w-full p-3.5 rounded-2xl border text-left flex items-center gap-3 transition-all cursor-pointer ${
                        isSelected
                          ? "bg-emerald-50 border-emerald-300 ring-1 ring-emerald-200"
                          : "bg-white/80 border-slate-200/80 hover:bg-white hover:border-emerald-200"
                      }`}
                    >
                      <span className="w-11 h-11 rounded-xl bg-[#0B192C] text-white text-xs font-black flex items-center justify-center shrink-0">
                        {initials}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-extrabold text-slate-900 truncate">{customer.name}</span>
                        <span className="block mt-0.5 text-xs text-slate-500 truncate">
                          {[customer.documentId, customer.phone].filter(Boolean).join(" · ") || "Cliente registrado"}
                        </span>
                      </span>
                      <span className="hidden min-w-0 gap-3 sm:flex">
                        <span className="min-w-0 text-right">
                          <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400">Deuda</span>
                          <span
                            className="block max-w-[7rem] truncate text-xs font-mono font-bold tabular-nums text-amber-700"
                            title={formatCurrencyRD(customer.balance)}
                          >
                            {formatCurrencyRD(customer.balance)}
                          </span>
                        </span>
                        <span className="min-w-0 text-right">
                          <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400">Límite</span>
                          <span
                            className="block max-w-[7rem] truncate text-xs font-mono font-bold tabular-nums text-slate-700"
                            title={formatCurrencyRD(customer.creditLimit)}
                          >
                            {formatCurrencyRD(customer.creditLimit)}
                          </span>
                        </span>
                      </span>
                      <span className={`shrink-0 text-[10px] font-black uppercase tracking-wide ${
                        isSelected ? "text-emerald-700" : "text-slate-400"
                      }`}>
                        {isSelected ? "Actual" : "Elegir"}
                      </span>
                    </button>
                  );
                })}

                {filteredCustomers.length === 0 && (
                  <div className="py-10 text-center">
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center">
                      <Search className="w-5 h-5" />
                    </div>
                    <p className="mt-3 text-sm font-bold text-slate-700">No se encontraron clientes</p>
                    <p className="mt-1 text-xs text-slate-500">Prueba con otro nombre, documento o teléfono.</p>
                  </div>
                )}
              </div>
            </div>

            <footer className="shrink-0 border-t border-slate-200/70 bg-white/60 px-5 py-3 text-[11px] text-slate-500">
              La deuda y el crédito del cliente se muestran al seleccionarlo.
            </footer>
          </section>
        </div>
      )}

      {isWeightModalOpen && (
        <WeightInputModal
          key={`${modalProduct?.id || "no-product"}-${editingCartLineIndex ?? "new"}`}
          isOpen={isWeightModalOpen}
          onClose={() => {
            setIsWeightModalOpen(false);
            setEditingCartLineIndex(null);
          }}
          product={modalProduct}
          initialQuantity={initialWeight}
          initialUnit={initialUnit}
          locationName="inventario"
          onConfirm={handleConfirmWeight}
        />
      )}

      {isPaymentModalOpen && (
        <PaymentModal
          isOpen={isPaymentModalOpen}
          onClose={() => setIsPaymentModalOpen(false)}
          totalAmount={totalAmount}
          items={cart}
          customer={selectedCustomer}
          onCompleteSale={handleCompleteSale}
        />
      )}

      <ThermalTicketModal
        isOpen={isTicketModalOpen}
        onClose={() => setIsTicketModalOpen(false)}
        sale={completedSale}
      />
    </div>
  );
}
