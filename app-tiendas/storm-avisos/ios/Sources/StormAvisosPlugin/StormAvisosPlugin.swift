import Foundation
import Capacitor
import OneSignalFramework

/// Avisos de Storm en la app de tiendas (iPhone).
/// Mismo OneSignal que la web: los avisos del Panel y de reservas llegan igual, por el correo con que la persona entró.
@objc(StormAvisosPlugin)
public class StormAvisosPlugin: CAPPlugin, CAPBridgedPlugin, OSNotificationClickListener {
    public let identifier = "StormAvisosPlugin"
    public let jsName = "StormAvisos"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "estado", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pedirPermiso", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "entrar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "salir", returnType: CAPPluginReturnPromise)
    ]
    private static let appId = "be18352b-5820-4912-aa46-d851890394a3"
    private static let dominio = "app.stormsurf.cl"

    override public func load() {
        OneSignal.initialize(StormAvisosPlugin.appId, withLaunchOptions: nil)
        OneSignal.Notifications.addClickListener(self)
    }

    /// Tocar un aviso con link de la app lo abre dentro de la app (no en Safari).
    public func onClick(event: OSNotificationClickEvent) {
        guard let s = event.notification.launchURL, let url = URL(string: s), url.host == StormAvisosPlugin.dominio else { return }
        DispatchQueue.main.async { self.bridge?.webView?.load(URLRequest(url: url)) }
    }

    private func permiso() -> String {
        if OneSignal.Notifications.permission { return "granted" }
        return OneSignal.Notifications.canRequestPermission ? "default" : "denied"
    }

    @objc func estado(_ call: CAPPluginCall) {
        call.resolve(["permiso": permiso()])
    }

    @objc func pedirPermiso(_ call: CAPPluginCall) {
        OneSignal.Notifications.requestPermission({ _ in
            call.resolve(["permiso": self.permiso()])
        }, fallbackToSettings: true)
    }

    /// La persona entró en la app: sus avisos le llegan a este celular (mismo correo que usa la web).
    @objc func entrar(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), !id.isEmpty else { call.reject("Falta el usuario"); return }
        OneSignal.login(id.lowercased())
        if let tipo = call.getString("tipo") { OneSignal.User.addTag(key: "tipo", value: tipo) }
        call.resolve()
    }

    @objc func salir(_ call: CAPPluginCall) {
        OneSignal.logout()
        call.resolve()
    }
}
