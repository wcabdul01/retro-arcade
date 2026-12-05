import UIKit
import Capacitor

/// The app's one screen: Capacitor's web view, plus the three plugins that
/// live inside the app itself (ads, purchases, Game Center). Plugins that are
/// not npm packages have to be registered by hand like this (Capacitor 6).
/// Main.storyboard points at this class.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(LevelPlayPlugin())
        bridge?.registerPluginInstance(BillingPlugin())
        bridge?.registerPluginInstance(PlayGamesPlugin())
    }
}
