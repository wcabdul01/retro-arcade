import Foundation
import UIKit
import Capacitor
import GameKit

/// The iOS stand-in for the Android PlayGamesPlugin.java, under the same
/// plugin name ("PlayGames") so the shared code is the same on both phones:
///  - leaderboards and achievements go to Game Center;
///  - the cloud save goes to the player's iCloud key-value store, which needs
///    no sign-in screen and is shared by all of the player's Apple devices.
/// IDs are the ones typed into App Store Connect (see src/systems/PlayServices.ts).
@objc(PlayGamesPlugin)
public class PlayGamesPlugin: CAPPlugin, CAPBridgedPlugin, GKGameCenterControllerDelegate {
    public let identifier = "PlayGamesPlugin"
    public let jsName = "PlayGames"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isSignedIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "load", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "submitScore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unlockAchievement", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showLeaderboards", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showAchievements", returnType: CAPPluginReturnPromise)
    ]

    private static let saveKey = "retro-arcade-save"

    /// Game Center's own sign-in screen, handed to us when the player is not
    /// signed in. It is only shown when the player asks for it (RANKS/AWARDS),
    /// never on its own at launch.
    private var signInScreen: UIViewController?
    private var signInCalls: [CAPPluginCall] = []

    override public func load() {
        NSUbiquitousKeyValueStore.default.synchronize()
        DispatchQueue.main.async { [weak self] in
            GKLocalPlayer.local.authenticateHandler = { viewController, _ in
                guard let self = self else { return }
                self.signInScreen = viewController
                if viewController == nil {
                    // Either signed in now, or Game Center is switched off.
                    let calls = self.signInCalls
                    self.signInCalls = []
                    for call in calls {
                        call.resolve(["signedIn": GKLocalPlayer.local.isAuthenticated])
                    }
                }
            }
        }
    }

    @objc func isSignedIn(_ call: CAPPluginCall) {
        call.resolve(["signedIn": GKLocalPlayer.local.isAuthenticated])
    }

    @objc func signIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if GKLocalPlayer.local.isAuthenticated {
                call.resolve(["signedIn": true])
                return
            }
            guard let screen = self.signInScreen, let host = self.freeHost(for: screen) else {
                call.resolve(["signedIn": false])
                return
            }
            self.signInCalls.append(call)
            host.present(screen, animated: true)
        }
    }

    /// The game's screen, but only when nothing is on top of it and `screen`
    /// is not already showing. A second tap on RANKS / AWARDS (or a tap while
    /// an ad is up) would otherwise present a screen twice, which iOS answers
    /// by closing the app.
    private func freeHost(for screen: UIViewController) -> UIViewController? {
        guard let host = bridge?.viewController,
              host.presentedViewController == nil,
              host.viewIfLoaded?.window != nil,
              screen.presentingViewController == nil,
              !screen.isBeingPresented else {
            return nil
        }
        return host
    }

    // ---- Cloud save (iCloud key-value store) ------------------------------

    @objc func load(_ call: CAPPluginCall) {
        let store = NSUbiquitousKeyValueStore.default
        store.synchronize()
        if let data = store.string(forKey: PlayGamesPlugin.saveKey), !data.isEmpty {
            call.resolve(["ok": true, "data": data])
        } else {
            call.resolve(["ok": true, "data": NSNull()])
        }
    }

    @objc func save(_ call: CAPPluginCall) {
        guard let data = call.getString("data") else {
            call.resolve(["ok": false])
            return
        }
        let store = NSUbiquitousKeyValueStore.default
        store.set(data, forKey: PlayGamesPlugin.saveKey)
        call.resolve(["ok": store.synchronize()])
    }

    // ---- Game Center -------------------------------------------------------

    @objc func submitScore(_ call: CAPPluginCall) {
        guard GKLocalPlayer.local.isAuthenticated, let id = call.getString("id") else {
            call.resolve()
            return
        }
        let score = call.getInt("score") ?? 0
        GKLeaderboard.submitScore(score, context: 0, player: GKLocalPlayer.local, leaderboardIDs: [id]) { _ in
            call.resolve()
        }
    }

    @objc func unlockAchievement(_ call: CAPPluginCall) {
        guard GKLocalPlayer.local.isAuthenticated, let id = call.getString("id") else {
            call.resolve()
            return
        }
        let achievement = GKAchievement(identifier: id)
        achievement.percentComplete = 100
        achievement.showsCompletionBanner = true
        GKAchievement.report([achievement]) { _ in
            call.resolve()
        }
    }

    @objc func showLeaderboards(_ call: CAPPluginCall) {
        show(.leaderboards, call)
    }

    @objc func showAchievements(_ call: CAPPluginCall) {
        show(.achievements, call)
    }

    private func show(_ state: GKGameCenterViewControllerState, _ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if GKLocalPlayer.local.isAuthenticated {
                let screen = GKGameCenterViewController(state: state)
                screen.gameCenterDelegate = self
                self.freeHost(for: screen)?.present(screen, animated: true)
            } else if let screen = self.signInScreen {
                // Not signed in: the player asked for Game Center, so offer sign-in.
                self.freeHost(for: screen)?.present(screen, animated: true)
            }
            call.resolve()
        }
    }

    public func gameCenterViewControllerDidFinish(_ gameCenterViewController: GKGameCenterViewController) {
        gameCenterViewController.dismiss(animated: true)
    }
}
