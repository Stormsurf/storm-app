# App Storm para App Store y Google Play

App nativa (Capacitor 9) que abre **app.stormsurf.cl en vivo**: todo cambio que se sube a la web llega solo a la app, sin publicar de nuevo en las tiendas.

- `capacitor.config.json`: nombre "Storm", id `cl.stormsurf.app`, abre `https://app.stormsurf.cl`. Webpay (transbank.cl) se abre dentro de la app; WhatsApp y otros links, afuera.
- `storm-avisos/`: avisos nativos con el mismo OneSignal de la web (los avisos del Panel y de reservas llegan igual). La web los usa desde `app.js` (`Capacitor.Plugins.StormAvisos`). Tocar un aviso abre esa pantalla dentro de la app.
- `www/sin-conexion.html`: pantalla si no hay internet.
- `assets/`: ícono y pantalla de inicio (se generan con `npx capacitor-assets generate`).

## Probar
Necesita Node 24. `npm ci && npx cap sync`, luego `npx cap open ios` (Mac con Xcode) o `npx cap open android` (Android Studio).
El flujo `.github/workflows/app-tiendas.yml` arma un APK de prueba y una captura en iPhone simulado.

## Ojo al subir la web
Esta carpeta NO va a Cloudflare: al subir app.stormsurf.cl, subir sin `app-tiendas/` ni `.github/`.

## Falta (cuando existan las cuentas)
- OneSignal: agregar la llave de Apple (APNs, .p8) y la de Google (Firebase, `google-services.json` en `android/app/`).
- Firmar y subir: Xcode > Archive (App Store Connect) y `./gradlew bundleRelease` (Play Console).
