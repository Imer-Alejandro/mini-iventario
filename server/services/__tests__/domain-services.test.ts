import { store } from "../data-store";
import { recordCashMovement, closeCashSession, getCashSessionReport } from "../cash.service";
import { createSale, voidSale } from "../sales.service";
import { registerCustomerPayment } from "../credit.service";
import { recordInventoryMovement, recordMerma, getStockAlerts } from "../inventory.service";
import { recordSupplierLedgerMovement } from "../supplier.service";
import { DELETE as archiveLocation, POST as createLocation, PUT as updateLocation } from "@/app/api/inventory/locations/route";
import { classifyOperationResult, classifyStockTransition } from "../notifications.service";
import Decimal from "decimal.js";

async function runDomainServiceTests() {
  console.log("=================================================================");
  console.log("   PRUEBAS AUTOMATIZADAS DE DOMINIO Y FINANZAS (ETAPA 1)");
  console.log("=================================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(name: string, condition: boolean, details?: string) {
    if (condition) {
      console.log(`  ✓ [PASS] ${name}`);
      passed++;
    } else {
      console.error(`  ✗ [FAIL] ${name} -> ${details || ""}`);
      failed++;
    }
  }

  // Limpiar el estado antes de empezar
  store.reset();

  let entryWithoutLocationRejected = false;
  try {
    await recordInventoryMovement({
      productId: "prod-res-01",
      type: "ENTRADA",
      quantity: "1.000",
      userId: "user-cajero-1",
    });
  } catch (error) {
    entryWithoutLocationRejected =
      error instanceof Error && error.message.includes("requiere una ubicación de destino");
  }
  assert(
    "Una entrada de inventario exige ubicación de destino",
    entryWithoutLocationRejected && store.getInventoryMovements().length === 0,
  );

  assert("Los resultados exitosos se distinguen de los rechazos válidos", classifyOperationResult(201) === "OPERATION_SUCCESS");
  assert("Los errores HTTP 4xx se clasifican como validaciones de negocio", classifyOperationResult(409) === "OPERATION_VALIDATION_ERROR");
  assert("Los errores HTTP 5xx se clasifican como fallas técnicas", classifyOperationResult(500) === "OPERATION_SYSTEM_ERROR");
  assert("La falta de respuesta se clasifica como operación no confirmada", classifyOperationResult(0) === "OPERATION_UNCONFIRMED");
  const stockTransition = {
    productId: "product-test",
    productName: "Producto de prueba",
    productCode: "TEST-001",
    unit: "kg",
    minStock: "5.000",
    previousStock: "6.000",
    currentStock: "5.000",
  };
  assert("Se alerta al cruzar el stock mínimo", classifyStockTransition(stockTransition) === "STOCK_MINIMUM");
  assert(
    "No se repite la alerta mientras el stock sigue bajo",
    classifyStockTransition({ ...stockTransition, previousStock: "5.000", currentStock: "4.000" }) === null,
  );
  assert(
    "Se alerta nuevamente cuando el stock se recupera",
    classifyStockTransition({ ...stockTransition, previousStock: "5.000", currentStock: "6.000" }) === "STOCK_RECOVERED",
  );
  assert(
    "Un producto nuevo sin existencias genera alerta si tiene un mínimo positivo",
    classifyStockTransition({ ...stockTransition, previousStock: null, currentStock: "0.000" }) === "STOCK_MINIMUM",
  );
  assert(
    "Aumentar el mínimo puede generar una alerta",
    classifyStockTransition({ ...stockTransition, previousMinStock: "5.000", minStock: "7.000", previousStock: "6.000", currentStock: "6.000" }) === "STOCK_MINIMUM",
  );
  assert(
    "Reducir el mínimo puede recuperar el estado del producto",
    classifyStockTransition({ ...stockTransition, previousMinStock: "7.000", minStock: "5.000", previousStock: "6.000", currentStock: "6.000" }) === "STOCK_RECOVERED",
  );
  assert(
    "Un mínimo cero no genera alertas al agotarse el producto",
    classifyStockTransition({ ...stockTransition, minStock: "0.000", previousMinStock: "0.000", previousStock: "1.000", currentStock: "0.000" }) === null,
  );
  assert(
    "Definir un mínimo positivo alerta si el stock existente ya está debajo",
    classifyStockTransition({ ...stockTransition, minStock: "5.000", previousMinStock: "0.000", previousStock: "0.000", currentStock: "0.000" }) === "STOCK_MINIMUM",
  );

  // -------------------------------------------------------------
  // TEST 1: Caja y Arqueo Diario
  // -------------------------------------------------------------
  console.log("\n[GRUPO 1: GESTIÓN DE CAJA Y CIERRE DIARIO]");
  const activeSess = store.getActiveCashSession()!;
  assert("Sesión inicial abierta con RD$ 5,000.00", activeSess.openingAmount === "5000.00");

  let subcentCashRejected = false;
  try {
    await recordCashMovement({
      cashSessionId: activeSess.id,
      type: "INGRESO_MANUAL",
      amount: "0.001",
      reason: "Prueba de precisión",
      userId: "user-cajero-1",
    });
  } catch {
    subcentCashRejected = true;
  }
  assert("Caja rechaza subcentavos antes de cambiar el acumulado", subcentCashRejected && activeSess.expectedAmount === "5000.00");

  // Registrar un ingreso manual
  await recordCashMovement({
    cashSessionId: activeSess.id,
    type: "INGRESO_MANUAL",
    amount: "1500.00",
    reason: "Cambio menudo para dar cambio",
    userId: "user-cajero-1",
  });

  let report = await getCashSessionReport(activeSess.id);
  assert("Efectivo esperado tras ingreso de 1500: RD$ 6,500.00", report.expectedAmount === "6500.00", `Esperado: ${report.expectedAmount}`);

  // Registrar un retiro manual con autorización
  await recordCashMovement({
    cashSessionId: activeSess.id,
    type: "RETIRO_MANUAL",
    amount: "1200.00",
    reason: "Pago de hielo y bolsas al proveedor",
    userId: "user-cajero-1",
    authorizedBy: "user-supervisor-1",
  });

  report = await getCashSessionReport(activeSess.id);
  assert("Efectivo esperado tras retiro de 1200: RD$ 5,300.00", report.expectedAmount === "5300.00", `Esperado: ${report.expectedAmount}`);

  // -------------------------------------------------------------
  // TEST 2: Venta en Mostrador con pesaje decimal exacto
  // -------------------------------------------------------------
  console.log("\n[GRUPO 2: VENTA POS CON PESAJE EXACTO (DECIMAL 14,3)]");
  const sale = await createSale({
    paymentType: "CONTADO",
    paymentMethod: "EFECTIVO",
    userId: "user-cajero-1",
    clientOpId: "b8a97e2f-5182-4fa1-82d2-837190ad3123",
    lines: [
      { productId: "prod-res-01", quantity: "1.275", unitPrice: "450.00" }, // 573.75
      { productId: "prod-pollo-01", quantity: "2.000", unitPrice: "180.00" }, // 360.00
    ],
  });

  assert("Venta calculada exactamente: 573.75 + 360.00 == '933.75'", sale.total === "933.75", `Total: ${sale.total}`);
  assert("Línea 1 redondeada a 2 decimales: 573.75", sale.lines[0].lineTotal === "573.75");
  assert("Línea 2 redondeada a 2 decimales: 360.00", sale.lines[1].lineTotal === "360.00");
  assert("Estado confirmado y asignación de consecutivo atómico", sale.status === "CONFIRMED" && sale.number > 0);

  // Verificar impacto en caja: 5300.00 + 933.75 = 6233.75
  report = await getCashSessionReport(activeSess.id);
  assert("Venta en efectivo impactó la caja: esperado RD$ 6,233.75", report.expectedAmount === "6233.75", `Esperado: ${report.expectedAmount}`);

  // -------------------------------------------------------------
  // TEST 3: Idempotencia de la Venta (Garantía Offline)
  // -------------------------------------------------------------
  console.log("\n[GRUPO 3: IDEMPOTENCIA Y PROTECCIÓN ANTE DUPLICADOS]");
  const duplicateSaleAttempt = await createSale({
    paymentType: "CONTADO",
    userId: "user-cajero-1",
    clientOpId: "b8a97e2f-5182-4fa1-82d2-837190ad3123", // Mismo clientOpId
    lines: [{ productId: "prod-res-01", quantity: "1.275" }],
  });

  assert("Reenvío con mismo clientOpId devuelve venta original sin duplicar", duplicateSaleAttempt.id === sale.id);
  report = await getCashSessionReport(activeSess.id);
  assert("La caja NO se duplicó por reintento offline: sigue en RD$ 6,233.75", report.expectedAmount === "6233.75");

  const resProductBeforeOversell = store.getProductById("prod-res-01")!;
  const salesBeforeOversell = store.getSales().length;
  const stockBeforeOversell = resProductBeforeOversell.currentStock;
  let oversellRejected = false;
  try {
    await createSale({
      paymentType: "CONTADO",
      userId: "user-cajero-1",
      lines: [{ productId: "prod-res-01", quantity: "999.000" }],
    });
  } catch {
    oversellRejected = true;
  }
  assert(
    "Venta sin stock suficiente se rechaza sin modificar inventario ni registrar venta",
    oversellRejected &&
      resProductBeforeOversell.currentStock === stockBeforeOversell &&
      store.getSales().length === salesBeforeOversell,
  );

  store.updateProduct("prod-res-01", { status: "INACTIVE" });
  let inactiveProductRejected = false;
  let inactiveProductMovementRejected = false;
  try {
    await createSale({
      paymentType: "CONTADO",
      userId: "user-cajero-1",
      lines: [{ productId: "prod-res-01", quantity: "0.001" }],
    });
  } catch {
    inactiveProductRejected = true;
  }
  try {
    await recordInventoryMovement({
      productId: "prod-res-01",
      type: "ENTRADA",
      quantity: "1.000",
      userId: "user-cajero-1",
    });
  } catch {
    inactiveProductMovementRejected = true;
  }
  store.updateProduct("prod-res-01", { status: "ACTIVE" });
  assert("Los productos archivados no pueden venderse ni recibir movimientos manuales", inactiveProductRejected && inactiveProductMovementRejected);

  // -------------------------------------------------------------
  // TEST 4: Cuenta Corriente, Crédito y Abonos
  // -------------------------------------------------------------
  console.log("\n[GRUPO 4: CRÉDITO Y CUENTA CORRIENTE]");
  const customer = store.getCustomerById("cust-001")!; // Saldo previo: 4250.00, Límite: 25000.00
  const initialCustomerBalance = customer.balance;

  customer.status = "INACTIVE";
  store.setStockByLocation("prod-res-01", "loc-003", "100.000");
  let inactiveCustomerRejected = false;
  try {
    await createSale({
      customerId: customer.id,
      paymentType: "CONTADO",
      userId: "user-cajero-1",
      lines: [{ productId: "prod-res-01", quantity: "0.001" }],
    });
  } catch {
    inactiveCustomerRejected = true;
  }
  customer.status = "ACTIVE";
  assert("Los clientes archivados no pueden realizar compras", inactiveCustomerRejected);

  let subcentPaymentRejected = false;
  try {
    await registerCustomerPayment({
      customerId: customer.id,
      amount: "0.001",
      paymentMethod: "EFECTIVO",
      userId: "user-cajero-1",
    });
  } catch {
    subcentPaymentRejected = true;
  }
  assert("Abono rechaza subcentavos sin alterar la deuda", subcentPaymentRejected && customer.balance === initialCustomerBalance);

  let subcentSupplierMovementRejected = false;
  try {
    await recordSupplierLedgerMovement({
      supplierId: "supplier-test",
      type: "FACTURA",
      amount: "0.001",
      userId: "user-cajero-1",
    });
  } catch {
    subcentSupplierMovementRejected = true;
  }
  assert("Movimiento de proveedor rechaza subcentavos", subcentSupplierMovementRejected);

  store.setStockByLocation("prod-cerdo-01", "loc-003", "14.000");
  await createSale({
    customerId: customer.id,
    paymentType: "CREDITO",
    userId: "user-cajero-1",
    lines: [{ productId: "prod-cerdo-01", quantity: "5.000", unitPrice: "280.00" }], // 1400.00
  });

  const updatedCustomer = store.getCustomerById(customer.id)!;
  assert("Venta a crédito sumó exactamente a la deuda: 4250 + 1400 == 5650.00", updatedCustomer.balance === "5650.00", `Deuda: ${updatedCustomer.balance}`);

  let overpaymentRejected = false;
  try {
    await registerCustomerPayment({
      customerId: customer.id,
      amount: "5650.01",
      paymentMethod: "EFECTIVO",
      userId: "user-cajero-1",
    });
  } catch {
    overpaymentRejected = true;
  }
  assert(
    "Abono mayor a deuda se rechaza sin cambiar saldo ni caja",
    overpaymentRejected &&
      store.getCustomerById(customer.id)!.balance === "5650.00" &&
      (await getCashSessionReport(activeSess.id)).expectedAmount === "6233.75",
  );

  // Registrar un abono en efectivo del cliente
  await registerCustomerPayment({
    customerId: customer.id,
    amount: "2000.00",
    paymentMethod: "EFECTIVO",
    note: "Abono parcial en mostrador",
    userId: "user-cajero-1",
  });

  const afterPaymentCustomer = store.getCustomerById(customer.id)!;
  assert("Abono redujo la deuda: 5650 - 2000 == 3650.00", afterPaymentCustomer.balance === "3650.00", `Deuda: ${afterPaymentCustomer.balance}`);

  // Verificar que el abono en efectivo también ingresó a la caja abierta: 6233.75 + 2000.00 = 8233.75
  report = await getCashSessionReport(activeSess.id);
  assert("Abono en efectivo ingresó a caja: esperado RD$ 8,233.75", report.expectedAmount === "8233.75", `Esperado: ${report.expectedAmount}`);

  // -------------------------------------------------------------
  // TEST 5: Control de Límite de Crédito
  // -------------------------------------------------------------
  console.log("\n[GRUPO 5: CONTROL ESTRICTO DE LÍMITE DE CRÉDITO]");
  const smallCustomer = store.getCustomerById("cust-003")!; // Límite: 5,000.00, Saldo: 0.00
  let creditRejected = false;
  try {
    // Intentar venta a crédito por 6,000.00 (> límite) sin supervisor
    await createSale({
      customerId: smallCustomer.id,
      paymentType: "CREDITO",
      userId: "user-cajero-1",
      lines: [{ productId: "prod-res-01", quantity: "20.000", unitPrice: "300.00" }], // 6000.00
    });
  } catch {
    creditRejected = true;
  }
  assert("Venta que excede límite de crédito es bloqueada sin PIN de supervisor", creditRejected);

  await recordInventoryMovement({
    productId: "prod-res-01",
    fromLocationId: "loc-001",
    toLocationId: "loc-003",
    type: "TRASLADO",
    quantity: "15.750",
    reason: "Reabastecimiento de mostrador para prueba",
    userId: "user-carnicero-1",
  });
  await recordInventoryMovement({
    productId: "prod-res-01",
    fromLocationId: "loc-002",
    toLocationId: "loc-003",
    type: "TRASLADO",
    quantity: "2.025",
    reason: "Reabastecimiento de mostrador para prueba",
    userId: "user-carnicero-1",
  });

  // Ahora con PIN / autorización de supervisor
  const approvedOverlimitSale = await createSale({
    customerId: smallCustomer.id,
    paymentType: "CREDITO",
    userId: "user-cajero-1",
    authorizedBy: "user-supervisor-1",
    lines: [{ productId: "prod-res-01", quantity: "20.000", unitPrice: "300.00" }], // 6000.00
  });
  assert("Venta autorizada por supervisor se procesa correctamente", approvedOverlimitSale.status === "CONFIRMED");
  assert(
    "Todas las ventas del turno quedan vinculadas a la caja abierta",
    store.getSales().every((item) => item.cashSessionId === activeSess.id),
  );

  // -------------------------------------------------------------
  // TEST 6: Anulación de Venta (Contra-movimiento)
  // -------------------------------------------------------------
  console.log("\n[GRUPO 6: ANULACIÓN DE VENTAS Y CONTRA-MOVIMIENTOS]");
  const voided = await voidSale({
    saleId: sale.id,
    voidReason: "Cliente devolvió la carne por cambio de pedido",
    voidedBy: "user-supervisor-1",
  });

  assert("La venta fue marcada como VOIDED (nunca borrada)", voided.status === "VOIDED");
  assert("Registra motivo y usuario que autorizó la anulación", Boolean(voided.voidReason?.includes("Cliente devolvió")));


  // Verificar que la reversión en efectivo restó de la caja: 8233.75 - 933.75 = 7300.00
  report = await getCashSessionReport(activeSess.id);
  assert("Reversión de venta restó de la caja: esperado RD$ 7,300.00", report.expectedAmount === "7300.00", `Esperado: ${report.expectedAmount}`);

  // -------------------------------------------------------------
  // TEST 7: Inventario, Merma y Alertas de Stock
  // -------------------------------------------------------------
  console.log("\n[GRUPO 7: MERMAS DE CARNICERÍA Y ALERTAS DE REPOSICIÓN]");
  // Registrar una merma por desposte en Pechuga de Pollo (42.000 kg actuales)
  const mermaMov = await recordMerma({
    productId: "prod-pollo-01",
    locationId: "loc-003",
    quantity: "25.000",
    reason: "Pérdida por hueso y cartílago en desposte diario",
    userId: "user-carnicero-1",
  });

  assert("Merma de 25.000 kg registrada exitosamente", mermaMov.type === "MERMA");
  const pollo = store.getProductById("prod-pollo-01")!;
  assert("Stock de pollo disminuyó acordemente", new Decimal(pollo.currentStock).lessThan(42));

  // Comprobar alertas de reposición
  const alerts = await getStockAlerts();
  assert("Alertas detectan productos que requieren reposición", alerts.length > 0);
  console.log(`  -> Alertas generadas: ${alerts.map((a) => `${a.productCode} (Stock: ${a.currentStock}, Sugerido: ${a.suggestedQty})`).join(", ")}`);

  // -------------------------------------------------------------
  // TEST 8: Arqueo y Cierre Diario de Caja
  // -------------------------------------------------------------
  console.log("\n[GRUPO 8: CIERRE DIARIO Y ARQUEO DE EFECTIVO]");
  // Esperado en caja: 7300.00
  // Supongamos que el cajero cuenta físicamente RD$ 7,250.00 (Faltante de RD$ 50.00)
  // Intento de cerrar sin motivo con diferencia -> Debe fallar
  let closeFailedWithoutReason = false;
  try {
    await closeCashSession({
      cashSessionId: activeSess.id,
      countedAmount: "7250.00",
      userId: "user-cajero-1",
    });
  } catch {
    closeFailedWithoutReason = true;
  }
  assert("Cierre con diferencia exige justificación obligatoria", closeFailedWithoutReason);

  // Cierre correcto con justificación
  const finalClosed = await closeCashSession({
    cashSessionId: activeSess.id,
    countedAmount: "7250.00",
    diffReason: "Error en cambio entregado en horas pico",
    userId: "user-cajero-1",
  });

  assert("Caja cerrada exitosamente en estado CLOSED", finalClosed.status === "CLOSED");
  assert("Diferencia de faltante calculada exactamente: '-50.00'", finalClosed.difference === "-50.00", `Diferencia: ${finalClosed.difference}`);
  assert("Reporte inmutable con justificación auditada", Boolean(finalClosed.diffReason?.includes("Error en cambio")));

  let cardSaleWithoutCashRejected = false;
  try {
    await createSale({
      paymentType: "CONTADO",
      paymentMethod: "TARJETA",
      userId: "user-cajero-1",
      lines: [{ productId: "prod-res-02", quantity: "0.100", unitPrice: "320.00" }],
    });
  } catch (error) {
    cardSaleWithoutCashRejected = error instanceof Error
      && error.message.includes("Debe abrir una caja antes de registrar ventas");
  }
  assert("Venta con tarjeta exige turno de caja abierto", cardSaleWithoutCashRejected);

  let creditSaleWithoutCashRejected = false;
  try {
    await createSale({
      customerId: smallCustomer.id,
      paymentType: "CREDITO",
      userId: "user-cajero-1",
      lines: [{ productId: "prod-cerdo-01", quantity: "0.100", unitPrice: "100.00" }],
    });
  } catch (error) {
    creditSaleWithoutCashRejected = error instanceof Error
      && error.message.includes("Debe abrir una caja antes de registrar ventas");
  }
  assert("Venta a crédito exige turno de caja abierto", creditSaleWithoutCashRejected);

  // -------------------------------------------------------------
  // TEST 9: Gestión segura de ubicaciones
  // -------------------------------------------------------------
  console.log("\n[GRUPO 9: GESTIÓN DE UBICACIONES]");
  store.reset();
  const groundBeefStock = store.getStockByLocation("prod-res-02", "loc-003");
  assert("Carne molida inicia con stock asignado al mostrador", groundBeefStock?.quantity === "18.250");
  const groundBeefSale = await createSale({
    paymentType: "CONTADO",
    paymentMethod: "TARJETA",
    userId: "user-cajero-1",
    lines: [{ productId: "prod-res-02", quantity: "1.000", unitPrice: "320.00", locationId: "loc-003" }],
  });
  assert(
    "Venta de 1.000 kg de carne molida descuenta el stock del producto sin tocar ubicaciones",
    groundBeefSale.status === "CONFIRMED"
      && store.getStockByLocation("prod-res-02", "loc-003")?.quantity === "18.250"
      && store.getProductById("prod-res-02")?.currentStock === "17.250",
  );
  assert(
    "Venta con tarjeta también queda registrada en el turno abierto",
    groundBeefSale.cashSessionId === store.getActiveCashSession()?.id,
  );
  const unauthenticatedLocationResponse = await createLocation(
    new Request("http://localhost/api/inventory/locations", { method: "POST" }),
  );
  assert("Rechaza operaciones de inventario sin sesión", unauthenticatedLocationResponse.status === 401);
  const createLocationRequest = (name: string) =>
    new Request("http://localhost/api/inventory/locations", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-test-auth": process.env.TEST_AUTH_TOKEN ?? "" },
      body: JSON.stringify({ name }),
    });
  const updateLocationRequest = (body: { id: string; name: string; status: "ACTIVE" | "INACTIVE" }) =>
    new Request("http://localhost/api/inventory/locations", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "x-test-auth": process.env.TEST_AUTH_TOKEN ?? "" },
      body: JSON.stringify(body),
    });
  const deleteLocationRequest = (id: string) =>
    new Request(`http://localhost/api/inventory/locations?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { "x-test-auth": process.env.TEST_AUTH_TOKEN ?? "" },
    });

  const createdLocationResponse = await createLocation(createLocationRequest("Depósito auxiliar"));
  const createdLocation = await createdLocationResponse.json();
  assert("Crea una ubicación activa", createdLocationResponse.status === 201 && createdLocation.status === "ACTIVE");

  const duplicateLocationResponse = await createLocation(createLocationRequest("depósito auxiliar"));
  assert("Evita nombres de ubicación duplicados ignorando mayúsculas", duplicateLocationResponse.status === 409);

  const renameLocationResponse = await updateLocation(
    updateLocationRequest({ id: createdLocation.id, name: "Depósito trasero", status: "ACTIVE" }),
  );
  assert("Permite renombrar una ubicación", renameLocationResponse.status === 200);

  const stockedLocationResponse = await updateLocation(
    updateLocationRequest({ id: "loc-001", name: "Cámara Fría Principal", status: "INACTIVE" }),
  );
  assert("Impide desactivar una ubicación con existencias", stockedLocationResponse.status === 409);

  const salesLocationResponse = await updateLocation(
    updateLocationRequest({ id: "loc-003", name: "Exhibición / Mostrador", status: "INACTIVE" }),
  );
  assert("Mantiene activa la ubicación predeterminada de ventas", salesLocationResponse.status === 409);

  const archiveStockedLocationResponse = await archiveLocation(deleteLocationRequest("loc-001"));
  assert("Impide archivar una ubicación con existencias", archiveStockedLocationResponse.status === 409);

  const archiveSalesLocationResponse = await archiveLocation(deleteLocationRequest("loc-003"));
  assert("Impide archivar la ubicación predeterminada de ventas", archiveSalesLocationResponse.status === 409);

  const deactivateEmptyLocationResponse = await updateLocation(
    updateLocationRequest({ id: createdLocation.id, name: "Depósito trasero", status: "INACTIVE" }),
  );
  assert("Permite desactivar una ubicación vacía", deactivateEmptyLocationResponse.status === 200);

  const restoreEmptyLocationResponse = await updateLocation(
    updateLocationRequest({ id: createdLocation.id, name: "Depósito trasero", status: "ACTIVE" }),
  );
  assert("Permite reactivar una ubicación archivada", restoreEmptyLocationResponse.status === 200);
  const archiveEmptyLocationResponse = await archiveLocation(deleteLocationRequest(createdLocation.id));
  assert("Archiva una ubicación vacía mediante DELETE sin eliminar su historial", archiveEmptyLocationResponse.status === 200);

  let inactiveTransferRejected = false;
  try {
    await recordInventoryMovement({
      productId: "prod-res-01",
      fromLocationId: "loc-001",
      toLocationId: createdLocation.id,
      type: "TRASLADO",
      quantity: "1.000",
      userId: "user-cajero-1",
    });
  } catch {
    inactiveTransferRejected = true;
  }
  assert("Rechaza traslados hacia ubicaciones inactivas", inactiveTransferRejected);

  // -------------------------------------------------------------
  // TEST 10: Conversión lb -> kg antes de cobrar y descontar stock
  // -------------------------------------------------------------
  console.log("\n[GRUPO 10: CONVERSIÓN DE UNIDADES EN EL POS]");
  const poundsSale = await createSale({
    paymentType: "CONTADO",
    paymentMethod: "EFECTIVO",
    userId: "user-cajero-1",
    clientOpId: "b8a97e2f-5182-4fa1-82d2-837190ad3124",
    lines: [{ productId: "prod-res-02", quantity: "2.000", unit: "lb", unitPrice: "320.00" }],
  });
  assert("2.000 lb se cobran como 0.907 kg (RD$ 290.24)", poundsSale.total === "290.24", `Total: ${poundsSale.total}`);
  assert("La línea vendida queda registrada en kg", poundsSale.lines[0].quantity === "0.907", `Cantidad: ${poundsSale.lines[0].quantity}`);
  assert(
    "El stock se descuenta en kg, no en libras",
    store.getProductById("prod-res-02")?.currentStock === "16.343",
    `Stock: ${store.getProductById("prod-res-02")?.currentStock}`,
  );


  console.log("\n=================================================================");
  console.log(` RESUMEN DE PRUEBAS: ${passed} pasados, ${failed} fallidos.`);
  console.log("=================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runDomainServiceTests().catch((e) => {
  console.error("Error crítico ejecutando tests:", e);
  process.exit(1);
});
