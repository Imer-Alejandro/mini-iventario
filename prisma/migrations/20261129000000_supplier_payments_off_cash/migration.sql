-- Los pagos a proveedores dejaron de registrarse como retiros de caja.
-- Se limpian los movimientos generados por la versión anterior y se recalcula
-- el saldo esperado solo de los turnos aún abiertos. Los turnos cerrados se
-- conservan intactos por ser inmutables.

DELETE FROM cash_movements
WHERE type = 'RETIRO_MANUAL'
  AND reason LIKE 'Pago a proveedor%';

UPDATE cash_sessions
SET expected_amount = ROUND(
  CAST(opening_amount AS REAL) + COALESCE((
    SELECT SUM(
      CASE
        WHEN type = 'RETIRO_MANUAL' THEN -CAST(amount AS REAL)
        ELSE CAST(amount AS REAL)
      END
    )
    FROM cash_movements
    WHERE cash_session_id = cash_sessions.id
  ), 0),
  2
)
WHERE status = 'OPEN';
