import UIKit
import Capacitor

/// iOS 27 stops any app built with its SDK at launch unless the app uses
/// scenes ("UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption",
/// TestFlight 1.7.2 build 4 crash on 2026-12-11). Info.plist's scene manifest
/// names this class and the Main storyboard, so UIKit builds the window with
/// the game's CAPBridgeViewController and hands it to `window` here.
/// Capacitor 6 has no scene proxy of its own, so links and user activities
/// are passed on to its app-delegate proxy, as AppDelegate did before.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        // Info.plist's scene storyboard (Main) should already have made a
        // window holding the game. If it did not (build 5 showed only black),
        // build that window here from the same storyboard.
        if !(window?.rootViewController is MainViewController) {
            let game = UIStoryboard(name: "Main", bundle: nil).instantiateInitialViewController() ?? MainViewController()
            window = UIWindow(windowScene: windowScene)
            window?.rootViewController = game
        }
        window?.makeKeyAndVisible()
        if let url = connectionOptions.urlContexts.first?.url {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        guard let url = URLContexts.first?.url else { return }
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity) { _ in }
    }
}
