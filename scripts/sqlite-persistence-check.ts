import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { prisma } from "../lib/db";
import { openCashSession, recordCashMovement, closeCashSession, getCashSessionReport } from "../server/services/cash.service";
import { registerCustomerPayment } from "../server/services/credit.service";
import { recordInventoryMovement } from "../server/services/inventory.service";
import { createSale } from "../server/services/sales.service";
import { recordSupplierLedgerMovement } from "../server/services/supplier.service";
import { POST as createCategory } from "../app/api/categories/route";
import { POST as createProduct } from "../app/api/products/route";

const operationId = process.env.SQLITE_TEST_RUN_ID || "";
if (!operationId) throw new Error("SQLITE_TEST_RUN_ID es obligatorio.");

async function verifyProductCreationStock() {
  const testAuthToken = process.env.TEST_AUTH_TOKEN;
  if (!testAuthToken) throw new Error("TEST_AUTH_TOKEN es obligatorio para validar la API.");

  const postCategory = (name: string) => createCategory(new Request("http://localhost/api/categories", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-test-auth": testAuthToken,
    },
    body: JSON.stringify({ name }),
  }));
  const categoryName = `Categoría de prueba ${operationId.slice(0, 8)}`;
  const categoryResponse = await postCategory(categoryName);
  const createdCategory = await categoryResponse.json() as { id: string; name: string; error?: string };
  assert.equal(categoryResponse.status, 201, createdCategory.error);
  assert.equal(createdCategory.name, categoryName);
  const duplicateCategoryResponse = await postCategory(categoryName.toLowerCase());
  assert.equal(duplicateCategoryResponse.status, 409);
  assert.equal((await postCategory("   ")).status, 400);

  const postProduct = (data: Record<string, unknown>) => createProduct(new Request("http://localhost/api/products", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-test-auth": testAuthToken,
    },
    body: JSON.stringify(data),
  }));
  const productData = {
    name: "Producto de prueba con stock inicial",
    unit: "kg",
    allowsDecimals: true,
    price: "12.0000",
    cost: "6.0000",
    minStock: "0.000",
    targetStock: "0.000",
    categoryId: null,
  };

  const stockedResponse = await postProduct({
    ...productData,
    code: `TEST-INIT-${operationId.slice(0, 8).toUpperCase()}`,
    categoryId: createdCategory.id,
    initialStock: "2.500",
    initialLocationId: "loc-003",
  });
  const stockedProduct = await stockedResponse.json() as { id: string; currentStock: string; error?: string };
  assert.equal(stockedResponse.status, 201, stockedProduct.error);
  assert.equal(stockedProduct.currentStock, "2.500");
  assert.equal(
    (await prisma.product.findUniqueOrThrow({ where: { id: stockedProduct.id } })).categoryId,
    createdCategory.id,
  );
  const stockAtLocation = await prisma.stockByLocation.findUniqueOrThrow({
    where: { productId_locationId: { productId: stockedProduct.id, locationId: "loc-003" } },
  });
  assert.equal(stockAtLocation.quantity.toFixed(3), "2.500");
  const openingMovement = await prisma.inventoryMovement.findFirstOrThrow({
    where: { productId: stockedProduct.id, type: "ENTRADA" },
  });
  assert.equal(openingMovement.quantity.toFixed(3), "2.500");
  assert.equal(openingMovement.toLocationId, "loc-003");

  const zeroStockResponse = await postProduct({
    ...productData,
    code: `TEST-ZERO-${operationId.slice(0, 8).toUpperCase()}`,
    initialStock: "0",
  });
  const zeroStockProduct = await zeroStockResponse.json() as { id: string; currentStock: string; error?: string };
  assert.equal(zeroStockResponse.status, 201, zeroStockProduct.error);
  assert.equal(zeroStockProduct.currentStock, "0.000");
  assert.equal(await prisma.stockByLocation.count({ where: { productId: zeroStockProduct.id } }), 0);
  assert.equal(await prisma.inventoryMovement.count({ where: { productId: zeroStockProduct.id } }), 0);

  const missingLocationResponse = await postProduct({
    ...productData,
    code: `TEST-NOLOC-${operationId.slice(0, 8).toUpperCase()}`,
    initialStock: "1.000",
  });
  assert.equal(missingLocationResponse.status, 400);
  assert.equal(
    await prisma.product.count({ where: { code: `TEST-NOLOC-${operationId.slice(0, 8).toUpperCase()}` } }),
    0,
  );
}

async function writeOperations() {
  await prisma.stockByLocation.deleteMany({ where: { productId: "prod-res-02" } });
  const stockMigration = readFileSync(resolve(
    process.cwd(),
    "prisma",
    "migrations",
    "20261127100000_allocate_unassigned_stock",
    "migration.sql",
  ), "utf8");
  const migrationStatements = stockMigration.split(";").map((part) => part.trim()).filter(Boolean);
  for (const statement of migrationStatements) {
    await prisma.$executeRawUnsafe(statement);
  }
  const reconciledStock = await prisma.stockByLocation.findUniqueOrThrow({
    where: { productId_locationId: { productId: "prod-res-02", locationId: "loc-003" } },
  });
  assert.equal(reconciledStock.quantity.toFixed(3), "18.250");
  assert.ok(await prisma.inventoryMovement.findUnique({ where: { id: "opening-stock-prod-res-02" } }));
  for (const statement of migrationStatements) {
    await prisma.$executeRawUnsafe(statement);
  }
  assert.equal(
    (await prisma.stockByLocation.findUniqueOrThrow({
      where: { productId_locationId: { productId: "prod-res-02", locationId: "loc-003" } },
    })).quantity.toFixed(3),
    "18.250",
  );

  const groundBeefSale = await createSale({
    paymentType: "CONTADO",
    paymentMethod: "TARJETA",
    userId: "user-cajero-1",
    clientOpId: `${operationId}-ground-beef-sale`,
    lines: [{ productId: "prod-res-02", quantity: "1.000", unitPrice: "320.00", locationId: "loc-003" }],
  });
  assert.equal(groundBeefSale.total, "320.00");

  const saleParams = {
    paymentType: "CONTADO" as const,
    userId: "user-cajero-1",
    clientOpId: `${operationId}-sale`,
    lines: [{ productId: "prod-pollo-01", quantity: "1.275", unitPrice: "180.00" }],
  };
  const sale = await createSale(saleParams);
  const duplicateSale = await createSale(saleParams);
  assert.equal(sale.id, duplicateSale.id);
  assert.equal(sale.total, "229.50");

  const [productBeforeRollback, counterBeforeRollback, salesBeforeRollback] = await Promise.all([
    prisma.product.findUniqueOrThrow({ where: { id: "prod-res-01" } }),
    prisma.counter.findUniqueOrThrow({ where: { series: "SALES" } }),
    prisma.sale.count(),
  ]);
  await assert.rejects(createSale({
    paymentType: "CONTADO",
    userId: "user-cajero-1",
    cashSessionId: "missing-cash-session",
    clientOpId: `${operationId}-rollback`,
    lines: [{ productId: "prod-res-01", quantity: "0.500", unitPrice: "300.00" }],
  }));
  const [productAfterRollback, counterAfterRollback, salesAfterRollback] = await Promise.all([
    prisma.product.findUniqueOrThrow({ where: { id: "prod-res-01" } }),
    prisma.counter.findUniqueOrThrow({ where: { series: "SALES" } }),
    prisma.sale.count(),
  ]);
  assert.equal(productAfterRollback.currentStock.toFixed(3), productBeforeRollback.currentStock.toFixed(3));
  assert.equal(counterAfterRollback.lastValue, counterBeforeRollback.lastValue);
  assert.equal(salesAfterRollback, salesBeforeRollback);

  await assert.rejects(createSale({
    paymentType: "CONTADO",
    userId: "user-cajero-1",
    clientOpId: `${operationId}-oversell`,
    lines: [{ productId: "prod-res-01", quantity: "999.000" }],
  }), /Stock insuficiente/);
  assert.equal(
    (await prisma.product.findUniqueOrThrow({ where: { id: "prod-res-01" } })).currentStock.toFixed(3),
    productBeforeRollback.currentStock.toFixed(3),
  );
  assert.equal(await prisma.sale.count(), salesBeforeRollback);

  const session = await prisma.cashSession.findFirstOrThrow({ where: { status: "OPEN" } });
  const cashParams = {
    cashSessionId: session.id,
    clientOpId: `${operationId}-cash`,
    type: "INGRESO_MANUAL" as const,
    amount: "10.00",
    reason: "Prueba de persistencia",
    userId: "user-cajero-1",
  };
  const cash = await recordCashMovement(cashParams);
  const duplicateCash = await recordCashMovement(cashParams);
  assert.equal(cash.id, duplicateCash.id);

  const paymentParams = {
    customerId: "cust-001",
    clientOpId: `${operationId}-payment`,
    amount: "100.00",
    paymentMethod: "TRANSFERENCIA" as const,
    userId: "user-cajero-1",
  };
  const payment = await registerCustomerPayment(paymentParams);
  const duplicatePayment = await registerCustomerPayment(paymentParams);
  assert.equal(payment.ledgerEntry.id, duplicatePayment.ledgerEntry.id);
  const [customerBeforeOverpayment, ledgerCountBeforeOverpayment] = await Promise.all([
    prisma.customer.findUniqueOrThrow({ where: { id: "cust-001" } }),
    prisma.customerLedger.count({ where: { customerId: "cust-001" } }),
  ]);
  await assert.rejects(registerCustomerPayment({
    customerId: "cust-001",
    clientOpId: `${operationId}-overpayment`,
    amount: "5000.00",
    paymentMethod: "TRANSFERENCIA",
    userId: "user-cajero-1",
  }), /no puede superar la deuda/);
  const [customerAfterOverpayment, ledgerCountAfterOverpayment] = await Promise.all([
    prisma.customer.findUniqueOrThrow({ where: { id: "cust-001" } }),
    prisma.customerLedger.count({ where: { customerId: "cust-001" } }),
  ]);
  assert.equal(customerAfterOverpayment.balance.toFixed(2), customerBeforeOverpayment.balance.toFixed(2));
  assert.equal(ledgerCountAfterOverpayment, ledgerCountBeforeOverpayment);

  const movementParams = {
    productId: "prod-res-01",
    clientOpId: `${operationId}-inventory`,
    type: "ENTRADA" as const,
    toLocationId: "loc-003",
    quantity: "0.125",
    userId: "user-cajero-1",
  };
  const movement = await recordInventoryMovement(movementParams);
  const duplicateMovement = await recordInventoryMovement(movementParams);
  assert.equal(movement.id, duplicateMovement.id);
}

async function verifyPersistedOperations() {
  const sale = await prisma.sale.findUniqueOrThrow({
    where: { clientOpId: `${operationId}-sale` },
    include: { lines: true },
  });
  assert.equal(sale.total.toFixed(2), "229.50");
  assert.equal(sale.lines.length, 1);
  assert.equal(await prisma.sale.count({ where: { clientOpId: `${operationId}-sale` } }), 1);
  assert.equal(await prisma.cashMovement.count({ where: { clientOpId: `${operationId}-cash` } }), 1);
  assert.equal(await prisma.customerLedger.count({ where: { clientOpId: `${operationId}-payment` } }), 1);
  assert.equal(await prisma.inventoryMovement.count({ where: { clientOpId: `${operationId}-inventory` } }), 1);
  const auditEntry = await prisma.auditLog.findFirstOrThrow({ where: { entityId: sale.id } });
  await assert.rejects(prisma.auditLog.update({
    where: { id: auditEntry.id },
    data: { action: "MUTATED" },
  }));
  assert.equal((await prisma.auditLog.findUniqueOrThrow({ where: { id: auditEntry.id } })).action, "CREATE");

  const [customer, cashSession, product] = await Promise.all([
    prisma.customer.findUniqueOrThrow({ where: { id: "cust-001" } }),
    prisma.cashSession.findFirstOrThrow({ where: { status: "OPEN" } }),
    prisma.product.findUniqueOrThrow({ where: { id: "prod-res-01" } }),
  ]);
  assert.equal(customer.balance.toFixed(2), "4150.00");
  assert.equal(cashSession.expectedAmount.toFixed(2), "5239.50");
  assert.equal(product.currentStock.toFixed(3), "27.625");
  assert.equal(sale.cashSessionId, cashSession.id);
  const cardSale = await prisma.sale.findUniqueOrThrow({
    where: { clientOpId: `${operationId}-ground-beef-sale` },
  });
  assert.equal(cardSale.cashSessionId, cashSession.id);
}

async function verifyCashLifecycle() {
  const active = await prisma.cashSession.findFirstOrThrow({ where: { status: "OPEN" } });
  const reportBefore = await getCashSessionReport(active.id);
  assert.equal(reportBefore.status, "OPEN");

  await assert.rejects(closeCashSession({
    cashSessionId: active.id,
    countedAmount: "5239.49",
    userId: "user-cajero-1",
  }), /justificación/);
  assert.equal(
    (await prisma.cashSession.findUniqueOrThrow({ where: { id: active.id } })).status,
    "OPEN",
  );

  const closed = await closeCashSession({
    cashSessionId: active.id,
    countedAmount: reportBefore.expectedAmount,
    userId: "user-cajero-1",
  });
  assert.equal(closed.status, "CLOSED");
  assert.equal(closed.difference, "0.00");

  await assert.rejects(recordCashMovement({
    cashSessionId: active.id,
    type: "INGRESO_MANUAL",
    amount: "1.00",
    reason: "No permitido después del cierre",
    userId: "user-cajero-1",
  }), /caja ya cerrada/);

  const reopened = await openCashSession({
    userId: "user-cajero-1",
    userName: "Cajera de prueba",
    openingAmount: "300.00",
  });
  assert.equal(reopened.status, "OPEN");
  assert.equal(reopened.openingAmount, "300.00");
  assert.ok(reopened.sessionNumber > active.sessionNumber);

  await assert.rejects(openCashSession({
    userId: "user-cajero-1",
    userName: "Cajera de prueba",
    openingAmount: "100.00",
  }), /Ya existe una caja abierta/);

  const finalClosed = await closeCashSession({
    cashSessionId: reopened.id,
    denominationCounts: { "100.00": 3 },
    userId: "user-cajero-1",
  });
  assert.equal(finalClosed.countedAmount, "300.00");
  assert.equal(finalClosed.difference, "0.00");
  assert.equal(finalClosed.denominationBreakdown?.["100.00"], 3);
}

async function verifySupplierPaymentsOffCash() {
  const supplier = await prisma.supplier.create({
    data: { name: `Proveedor prueba ${process.argv[2]}`, status: "ACTIVE" },
  });
  let cashSession = await prisma.cashSession.findFirst({ where: { status: "OPEN" } });
  if (!cashSession) {
    await openCashSession({ userId: "user-cajero-1", userName: "Cajera de prueba", openingAmount: "500.00" });
    cashSession = await prisma.cashSession.findFirstOrThrow({ where: { status: "OPEN" } });
  }
  const expectedBefore = (await getCashSessionReport(cashSession.id)).expectedAmount;
  const movementsBefore = await prisma.cashMovement.count({ where: { cashSessionId: cashSession.id } });

  await recordSupplierLedgerMovement({
    supplierId: supplier.id,
    type: "FACTURA",
    amount: "1500.00",
    referenceId: "FACT-PRUEBA",
    userId: "user-cajero-1",
  });
  const payment = await recordSupplierLedgerMovement({
    supplierId: supplier.id,
    type: "PAGO",
    amount: "600.00",
    referenceId: "PAGO-PRUEBA",
    userId: "user-cajero-1",
  });

  assert.equal(payment.supplierBalance, "900.00");
  assert.equal((await getCashSessionReport(cashSession.id)).expectedAmount, expectedBefore);
  assert.equal(await prisma.cashMovement.count({ where: { cashSessionId: cashSession.id } }), movementsBefore);
  assert.equal(
    await prisma.cashMovement.count({ where: { reason: { contains: "Pago a proveedor" } } }),
    0,
  );
}

async function verifyConfiguredDataPath() {
  const databases = await prisma.$queryRawUnsafe<Array<{ file: string }>>("PRAGMA database_list");
  assert.equal(databases[0]?.file, process.env.EXPECTED_SQLITE_PATH);
}

async function main() {
  try {
    if (process.argv[2] === "write") {
      await writeOperations();
    } else if (process.argv[2] === "verify") {
      await verifyPersistedOperations();
    } else if (process.argv[2] === "products") {
      await verifyProductCreationStock();
    } else if (process.argv[2] === "path") {
      await verifyConfiguredDataPath();
    } else if (process.argv[2] === "cash") {
      await verifyCashLifecycle();
    } else if (process.argv[2] === "suppliers") {
      await verifySupplierPaymentsOffCash();
    } else {
      throw new Error("La fase debe ser write, verify, products, path, cash o suppliers.");
    }
    console.log(`SQLite persistence ${process.argv[2]}: OK`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
