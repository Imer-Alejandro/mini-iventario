"use client";

import { useEffect, useRef, useState } from "react";

interface AutoFitAmountProps {
  value: string;
  /** Tamaño inicial, en píxeles, igual al que se usaba antes en el diseño. */
  maxFontSize?: number;
  /** Límite inferior para no volver el monto ilegible. */
  minFontSize?: number;
  className?: string;
}

/**
 * Muestra un monto dentro de su contenedor sin desbordar el layout.
 *
 * Mantiene el texto en una sola línea y va reduciendo el tamaño de la fuente
 * hasta que el valor cabe en el ancho disponible. Si incluso con el tamaño
 * mínimo no cabe, recorta con elipsis y conserva el valor completo en `title`.
 * En impresión se fuerza el texto completo para que el PDF no pierda dígitos.
 */
export function AutoFitAmount({
  value,
  maxFontSize = 20,
  minFontSize = 10,
  className = "",
}: AutoFitAmountProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const lastWidthRef = useRef(0);
  const [fontSize, setFontSize] = useState(maxFontSize);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const fit = (force = false) => {
      const width = element.clientWidth;
      if (!force && Math.abs(width - lastWidthRef.current) < 1) return;
      lastWidthRef.current = width;

      let size = maxFontSize;
      element.style.fontSize = `${size}px`;

      while (size > minFontSize && element.scrollWidth > element.clientWidth + 1) {
        size -= 1;
        element.style.fontSize = `${size}px`;
      }

      setFontSize(size);
    };

    fit(true);

    // Se observa el contenedor, no el span: cambiar la fuente cambia la altura
    // del span y observarlo a él provocaría un ciclo infinito de reajustes.
    const container = element.parentElement ?? element;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? container.clientWidth;
      if (Math.abs(width - lastWidthRef.current) >= 1) fit(true);
    });
    observer.observe(container);

    document.fonts?.ready.then(() => fit(true)).catch(() => undefined);

    return () => observer.disconnect();
  }, [value, maxFontSize, minFontSize]);

  return (
    <span
      ref={ref}
      className={`auto-fit-amount block min-w-0 max-w-full overflow-hidden whitespace-nowrap text-ellipsis tabular-nums ${className}`}
      style={{ fontSize: `${fontSize}px`, lineHeight: 1.2 }}
      title={value}
    >
      {value}
    </span>
  );
}
