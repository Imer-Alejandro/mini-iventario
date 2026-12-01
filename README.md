This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## SQLite y copias de seguridad

- En desarrollo, `DATABASE_URL="file:./dev.db"` usa `prisma/dev.db`.
- Para preparar una instalación nueva, ejecuta `npm run db:setup` en desarrollo o `npm run db:setup:production` en el equipo del cliente antes de iniciar la aplicación. La app de escritorio solo aplica datos de ejemplo cuando crea su base por primera vez; las bases existentes se conservan sin volver a sembrar. Los comandos `db:setup` aplican la semilla solo si la base no contiene categorías.
- En producción, Windows guarda la base fuera del repositorio en `%ProgramData%\MiniInventario`. En macOS y Linux usa la carpeta de datos local del usuario. `MINI_INVENTARIO_DATA_DIR` permite definir otra ruta.
- Las copias se crean de forma consistente con SQLite en la carpeta `backups` junto a la base; se conservan 30 días por defecto. `MINI_INVENTARIO_BACKUP_RETENTION_DAYS` permite cambiar el plazo.
- Ejecuta `npm run db:backup` para una copia manual. En Windows, `npm run db:backup:install` registra la tarea diaria a las 02:00 para el usuario actual.
- Para restaurar, detén la aplicación, conserva una copia del archivo actual y reemplázalo con la copia elegida antes de iniciar de nuevo.

## Chromebook HP x360 14c-ca0053dx

El sistema **no usa servidor externo**: Electron inicia el servidor Next embebido en `127.0.0.1` y SQLite vive en la misma Chromebook, dentro del entorno Linux (Crostini).

1. En la Chromebook activa `Configuración → Avanzado → Desarrolladores → Entorno Linux`.
2. En la PC de desarrollo Windows ejecuta `npm run desktop:linux` para generar `.tar.gz` y `.deb`, o `npm run desktop:linux:deb` solo para el instalador. No necesitas Docker ni WSL para compilar.
3. Copia `release-desktop/KortaBusiness-0.1.0-x64.tar.gz` a la Chromebook, descomprímelo y ejecuta `./mini-inventario` para probar.
4. Para la instalación final copia `release-desktop/KortaBusiness-0.1.0-amd64.deb` e instala con `sudo apt install ./KortaBusiness-0.1.0-amd64.deb`.
5. Opcionalmente valida el paquete generado con `npm run desktop:linux:verify`.

El ejecutable instalado hace esto automáticamente en el **primer arranque**:

- crea `~/.config/Mini Inventario/`;
- crea `mini-inventario.db`;
- aplica las 9 migraciones SQLite;
- siembra categorías, ubicación, productos, clientes y contadores iniciales;
- inicia el servidor Next embebido en `127.0.0.1` y abre la ventana.

En arranques posteriores conserva la base existente y solo aplica migraciones pendientes. Los backups se crean en `~/.config/Mini Inventario/backups`.

Opcional: para ver la base y los backups desde `Archivos`, exporta `MINI_INVENTARIO_DATA_DIR=/mnt/chromeos/MyFiles/mini-inventario-data` antes de iniciar la app. El directorio se crea automáticamente si no existe.

Docker sigue disponible como alternativa de compilación con `npm run desktop:linux:docker`, pero no es necesario. También puedes ejecutar `npm ci && npm run desktop:linux` directamente desde la Terminal de Linux de la Chromebook. En cualquier caso, la app instalada no usa Docker ni servidor externo.

## Acceso, usuarios y permisos

- En una instalación sin usuarios, abre la aplicación y crea la primera cuenta administradora desde la pantalla de configuración. Solo es posible completar este paso una vez.
- El administrador puede crear usuarios, asignarles roles y definir permisos desde **Usuarios y roles**. Las contraseñas deben tener al menos 12 caracteres.
- Las sesiones duran 12 horas y se almacenan en una cookie `HttpOnly`; las operaciones también verifican permisos en el servidor.
- Al registrar un producto, puedes crear una categoría desde su selector y una ubicación desde el bloque de existencia inicial. La categoría queda disponible en su filtro y la ubicación nueva queda seleccionada para asignar el stock.
- Para instalaciones ya existentes, ejecuta `npm run db:setup` antes de iniciar la aplicación. Además de aplicar migraciones pendientes, el ajuste de inventario asigna al mostrador únicamente los productos con stock total y sin ninguna existencia registrada por ubicación; registra esa asignación como movimiento de apertura. Haz una copia de seguridad antes de actualizar.

## Notificaciones y monitoreo

- El centro de notificaciones reúne los resultados de operaciones. Las respuestas HTTP 4xx se muestran como validaciones o reglas de negocio; las 5xx se identifican como errores técnicos. Los resultados de operaciones se mantienen dentro de la app.
- Las alertas de stock se generan al quedar por debajo del mínimo y al recuperarse, incluso al crear un producto o cambiar su mínimo, y se dirigen a usuarios activos con permiso **Ver inventario**. Activa las notificaciones del sistema desde el centro; el navegador debe soportar Web Push y tener permiso para mostrar avisos.
- Para Web Push, configura `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` en el entorno del servidor. Genera el par con `npx web-push generate-vapid-keys`; no compartas ni incluyas la clave privada en el repositorio. La app web debe servirse desde HTTPS (localhost está permitido para desarrollo).
- Si Web Push no está disponible, el centro ofrece avisos locales alternativos; solo se entregan mientras la app permanezca ejecutándose. En escritorio, cerrar la ventana la oculta en la bandeja y mantiene activo el monitoreo; usa **Salir de Mini Inventario** para detenerlo.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
