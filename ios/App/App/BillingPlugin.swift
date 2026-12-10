import Foundation
import Capacitor
import StoreKit

/// Apple in-app purchase for the one-time "Remove Ads" product, answering to
/// the same plugin name and methods as the Android BillingPlugin.java so
/// src/systems/Purchases.ts does not care which store it is talking to.
/// Uses StoreKit 2 (iOS 15+). Every method resolves, never rejects.
@objc(BillingPlugin)
public class BillingPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BillingPlugin"
    public let jsName = "Billing"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getProduct", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise)
    ]

    private var updates: Task<Void, Never>?

    override public func load() {
        // Purchases finished outside the app (Ask to Buy approved later, a
        // purchase on another device, a refund) arrive here.
        updates = Task { [weak self] in
            for await result in Transaction.updates {
                guard case .verified(let transaction) = result else { continue }
                await transaction.finish()
                let owned = transaction.revocationDate == nil
                DispatchQueue.main.async {
                    self?.notifyListeners("purchaseUpdated", data: ["owned": owned])
                }
            }
        }
    }

    deinit {
        updates?.cancel()
    }

    @objc func getProduct(_ call: CAPPluginCall) {
        let productId = call.getString("productId") ?? ""
        Task {
            do {
                if let product = try await Product.products(for: [productId]).first {
                    call.resolve(["available": true, "price": product.displayPrice])
                } else {
                    call.resolve(["available": false, "price": ""])
                }
            } catch {
                call.resolve(["available": false, "price": ""])
            }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        let productId = call.getString("productId") ?? ""
        Task {
            do {
                guard let product = try await Product.products(for: [productId]).first else {
                    call.resolve(["status": "error", "message": "This purchase isn't available right now."])
                    return
                }
                let result = try await product.purchase()
                switch result {
                case .success(let verification):
                    if case .verified(let transaction) = verification {
                        await transaction.finish()
                        call.resolve(["status": "owned"])
                    } else {
                        call.resolve(["status": "error"])
                    }
                case .pending:
                    call.resolve(["status": "pending"])
                case .userCancelled:
                    call.resolve(["status": "cancelled"])
                @unknown default:
                    call.resolve(["status": "error"])
                }
            } catch {
                call.resolve(["status": "error"])
            }
        }
    }

    /// What this Apple account owns. With sync=true (the RESTORE PURCHASES
    /// button) the App Store is asked afresh, which may show a sign-in sheet;
    /// the check at launch never does that.
    @objc func restore(_ call: CAPPluginCall) {
        let productId = call.getString("productId") ?? ""
        let sync = call.getBool("sync") ?? false
        Task {
            var checked = true
            if sync {
                do {
                    try await AppStore.sync()
                } catch {
                    checked = false
                }
            }
            var owned = false
            for await result in Transaction.currentEntitlements {
                if case .verified(let transaction) = result,
                   transaction.productID == productId,
                   transaction.revocationDate == nil {
                    owned = true
                }
            }
            call.resolve(["owned": owned, "pending": false, "checked": checked || owned])
        }
    }
}
