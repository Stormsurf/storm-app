package cl.stormsurf.avisos;

import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.onesignal.Continue;
import com.onesignal.OneSignal;

/**
 * Avisos de Storm en la app de tiendas (Android).
 * Mismo OneSignal que la web: los avisos del Panel y de reservas llegan igual, por el correo con que la persona entró.
 */
@CapacitorPlugin(name = "StormAvisos")
public class StormAvisosPlugin extends Plugin {
    private static final String APP_ID = "be18352b-5820-4912-aa46-d851890394a3";
    private static final String DOMINIO = "app.stormsurf.cl";

    @Override
    public void load() {
        OneSignal.initWithContext(getContext(), APP_ID);
        // Tocar un aviso con link de la app lo abre dentro de la app (no en Chrome).
        OneSignal.getNotifications().addClickListener(event -> {
            String url = event.getNotification().getLaunchURL();
            if (url == null || !DOMINIO.equals(Uri.parse(url).getHost())) return;
            getActivity().runOnUiThread(() -> getBridge().getWebView().loadUrl(url));
        });
    }

    private String permiso() {
        if (OneSignal.getNotifications().getPermission()) return "granted";
        return OneSignal.getNotifications().getCanRequestPermission() ? "default" : "denied";
    }

    @PluginMethod
    public void estado(PluginCall call) {
        JSObject r = new JSObject();
        r.put("permiso", permiso());
        call.resolve(r);
    }

    @PluginMethod
    public void pedirPermiso(PluginCall call) {
        OneSignal.getNotifications().requestPermission(true, Continue.with(res -> {
            JSObject r = new JSObject();
            r.put("permiso", permiso());
            call.resolve(r);
        }));
    }

    /** La persona entró en la app: sus avisos le llegan a este celular (mismo usuario que usa la web). */
    @PluginMethod
    public void entrar(PluginCall call) {
        String id = call.getString("id", "");
        if (id == null || id.isEmpty()) { call.reject("Falta el usuario"); return; }
        OneSignal.login(id.toLowerCase());
        String tipo = call.getString("tipo");
        if (tipo != null) OneSignal.getUser().addTag("tipo", tipo);
        call.resolve();
    }

    @PluginMethod
    public void salir(PluginCall call) {
        OneSignal.logout();
        call.resolve();
    }
}
