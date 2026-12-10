import Foundation
import UIKit
import Capacitor
import AppTrackingTransparency
import IronSource
import FBAudienceNetwork
#if canImport(UserMessagingPlatform)
import UserMessagingPlatform
#endif

/// Wraps the Unity LevelPlay iOS SDK as a Capacitor plugin: the iOS twin of
/// android/app/src/ads/java/com/retroarcade/app/LevelPlayPlugin.java, with the
/// same plugin name and methods, so src/systems/AdsManager.ts is shared.
///
/// The app key and ad unit IDs are read from Info.plist, where the build
/// (codemagic.yaml) writes them from environment variables; they are not in
/// the repository. A missing app key makes initialize() answer "unavailable",
/// and a missing ad unit ID just switches that one format off.
///
/// Everything here runs on the main thread: plugin methods hop onto it, and
/// LevelPlay calls its delegates on it.
@objc(LevelPlayPlugin)
public class LevelPlayPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LevelPlayPlugin"
    public let jsName = "LevelPlay"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestConsent", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showPrivacyOptions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "initialize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showBanner", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hideBanner", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showInterstitial", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showRewarded", returnType: CAPPluginReturnPromise)
    ]

    private var sdkAvailable = false
    private var initStarted = false
    private var initCalls: [CAPPluginCall] = []

    private var interstitial: InterstitialSlot?
    private var rewarded: [String: RewardedSlot] = [:]
    private var bannerView: LPMBannerAdView?
    private let bannerDelegate = BannerDelegate()

    private func config(_ key: String) -> String {
        let value = Bundle.main.object(forInfoDictionaryKey: key) as? String ?? ""
        return value.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var hostViewController: UIViewController? {
        return bridge?.viewController
    }

    // ---- Consent ------------------------------------------------------------
    // Players in the EEA, UK and Switzerland get Google's consent message (set
    // up in AdMob > Privacy & messaging); everyone then gets Apple's own
    // "Allow tracking?" question once. Both answers are read by the ad
    // networks themselves; LevelPlay is also told the consent answer.

    @objc func requestConsent(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            #if canImport(UserMessagingPlatform)
            guard self.hasGoogleAppId else {
                self.askTracking { self.resolveConsent(call, failed: false) }
                return
            }
            let parameters = RequestParameters()
            ConsentInformation.shared.requestConsentInfoUpdate(with: parameters) { requestError in
                DispatchQueue.main.async {
                    if requestError != nil {
                        self.askTracking { self.resolveConsent(call, failed: true) }
                        return
                    }
                    ConsentForm.loadAndPresentIfRequired(from: self.hostViewController) { formError in
                        DispatchQueue.main.async {
                            self.askTracking { self.resolveConsent(call, failed: formError != nil) }
                        }
                    }
                }
            }
            #else
            self.askTracking { self.resolveConsent(call, failed: false) }
            #endif
        }
    }

    /// The "AD PRIVACY" row in Settings: Google's privacy options form.
    @objc func showPrivacyOptions(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            #if canImport(UserMessagingPlatform)
            guard self.hasGoogleAppId else {
                self.resolveConsent(call, failed: true)
                return
            }
            ConsentForm.presentPrivacyOptionsForm(from: self.hostViewController) { formError in
                DispatchQueue.main.async {
                    self.resolveConsent(call, failed: formError != nil)
                }
            }
            #else
            self.resolveConsent(call, failed: true)
            #endif
        }
    }

    /// Google's SDKs stop the app at once when no AdMob app ID is in Info.plist.
    private var hasGoogleAppId: Bool {
        return !config("GADApplicationIdentifier").isEmpty
    }

    /// Apple's "Allow this app to track..." question. iOS shows it only once;
    /// later calls answer straight away with the stored choice.
    private func askTracking(_ done: @escaping () -> Void) {
        guard ATTrackingManager.trackingAuthorizationStatus == .notDetermined,
              UIApplication.shared.applicationState == .active else {
            done()
            return
        }
        ATTrackingManager.requestTrackingAuthorization { _ in
            DispatchQueue.main.async { done() }
        }
    }

    private func resolveConsent(_ call: CAPPluginCall, failed: Bool) {
        var applies = false
        var canRequestAds = true
        #if canImport(UserMessagingPlatform)
        if hasGoogleAppId {
            applies = ConsentInformation.shared.privacyOptionsRequirementStatus == .required
            canRequestAds = ConsentInformation.shared.canRequestAds
        }
        #endif
        // TCF purpose 1 (store/access information on a device) = the yes/no.
        let purposes = UserDefaults.standard.string(forKey: "IABTCF_PurposeConsents") ?? ""
        let granted = !applies || purposes.hasPrefix("1")
        if applies && canRequestAds {
            LevelPlay.setConsent(granted)
        }
        call.resolve([
            "applies": applies,
            "canRequestAds": canRequestAds,
            "granted": granted,
            "failed": failed
        ])
    }

    // ---- Init ---------------------------------------------------------------

    @objc func initialize(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let appKey = self.config("LevelPlayAppKey")
            if appKey.isEmpty || self.sdkAvailable {
                call.resolve(["available": self.sdkAvailable])
                return
            }
            self.initCalls.append(call)
            if self.initStarted { return }
            self.initStarted = true

            let testSuite = self.config("LevelPlayTestSuite") == "true"
            if testSuite {
                LevelPlay.setMetaDataWithKey("is_test_suite", value: "enable")
            }

            // Meta's ads SDK is told the player's answer to Apple's tracking
            // question (it reads it by itself from iOS 17 on).
            FBAdSettings.setAdvertiserTrackingEnabled(
                ATTrackingManager.trackingAuthorizationStatus == .authorized)

            let request = LPMInitRequestBuilder(appKey: appKey).build()
            LevelPlay.initWith(request) { _, error in
                DispatchQueue.main.async {
                    if error == nil {
                        self.sdkAvailable = true
                        self.createFullscreenSlots()
                        if testSuite, let host = self.hostViewController {
                            LevelPlay.launchTestSuite(host)
                        }
                    } else {
                        // Let a later call try again (e.g. the phone was offline).
                        self.initStarted = false
                    }
                    let calls = self.initCalls
                    self.initCalls = []
                    for waiting in calls {
                        waiting.resolve(["available": self.sdkAvailable])
                    }
                }
            }
        }
    }

    // Ad objects must not load before init succeeds, so they're created here.
    private func createFullscreenSlots() {
        let interstitialId = config("LevelPlayInterstitialAdUnitId")
        if !interstitialId.isEmpty {
            interstitial = InterstitialSlot(plugin: self, adUnitId: interstitialId)
        }
        addRewardedSlot("continue", config("LevelPlayRewardedContinueAdUnitId"))
        addRewardedSlot("hints", config("LevelPlayRewardedHintsAdUnitId"))
        addRewardedSlot("undos", config("LevelPlayRewardedUndosAdUnitId"))
    }

    private func addRewardedSlot(_ kind: String, _ adUnitId: String) {
        if !adUnitId.isEmpty {
            rewarded[kind] = RewardedSlot(plugin: self, adUnitId: adUnitId)
        }
    }

    // ---- Banner -------------------------------------------------------------

    @objc func showBanner(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let adUnitId = self.config("LevelPlayBannerAdUnitId")
            guard self.sdkAvailable, !adUnitId.isEmpty, let host = self.hostViewController else {
                call.resolve()
                return
            }
            if let banner = self.bannerView {
                banner.resumeAutoRefresh()
                banner.isHidden = false
            } else {
                let size = LPMAdSize.banner()
                let adConfig = LPMBannerAdViewConfigBuilder().set(adSize: size).build()
                let banner = LPMBannerAdView(adUnitId: adUnitId, config: adConfig)
                banner.setDelegate(self.bannerDelegate)
                banner.translatesAutoresizingMaskIntoConstraints = false
                host.view.addSubview(banner)
                NSLayoutConstraint.activate([
                    banner.bottomAnchor.constraint(equalTo: host.view.safeAreaLayoutGuide.bottomAnchor),
                    banner.centerXAnchor.constraint(equalTo: host.view.centerXAnchor),
                    banner.widthAnchor.constraint(equalToConstant: 320),
                    banner.heightAnchor.constraint(equalToConstant: 50)
                ])
                banner.loadAd(with: host)
                self.bannerView = banner
            }
            call.resolve()
        }
    }

    @objc func hideBanner(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let banner = self.bannerView {
                banner.isHidden = true
                banner.pauseAutoRefresh()
            }
            call.resolve()
        }
    }

    // ---- Interstitial / rewarded --------------------------------------------

    /// Tells the game a full-screen ad is really on screen. On iOS an ad is a
    /// screen inside the app, so the app never goes to the background and the
    /// game cannot tell from that (see AdsManager.fullscreen).
    fileprivate func notifyAdDisplayed() {
        notifyListeners("adDisplayed", data: [:])
    }

    /// The ad screen has closed (AdsManager.noteAppActive on the game side).
    fileprivate func notifyAdClosed() {
        notifyListeners("adClosed", data: [:])
    }

    @objc func showInterstitial(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let slot = self.interstitial else {
                call.resolve()
                return
            }
            // An interstitial never makes the player wait: when none is
            // preloaded, the tap carries on at once and one loads for next time.
            if !slot.isAdReady() {
                slot.load()
                call.resolve()
                return
            }
            slot.request(call)
        }
    }

    @objc func showRewarded(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let kind = call.getString("kind") ?? "continue"
            guard let slot = self.rewarded[kind] else {
                call.resolve(["rewarded": false])
                return
            }
            slot.request(call)
        }
    }

    // MARK: - Full-screen ad units

    /// One full-screen ad unit: keeps an ad preloaded, and on request shows it
    /// (loading first, up to loadTimeout, if none is ready), resolving the
    /// plugin call once it closes or can't be shown.
    fileprivate class FullscreenSlot: NSObject {
        private static let loadTimeout: TimeInterval = 6
        private static let maxRetryBackoff: TimeInterval = 64
        /// Some networks report the reward just after the close event.
        private static let rewardGrace: TimeInterval = 1.5

        private weak var plugin: LevelPlayPlugin?
        private let rewardedShape: Bool
        private var pendingCall: CAPPluginCall?
        private var requestId = 0
        private var loading = false
        private var waitingForLoad = false
        private var rewardEarned = false
        private var closedAwaitingReward = false
        private var retryAttempt = 0

        init(plugin: LevelPlayPlugin, rewardedShape: Bool) {
            self.plugin = plugin
            self.rewardedShape = rewardedShape
            super.init()
        }

        /// LevelPlay's callbacks are documented as arriving on the main
        /// thread, but one that did not would show an ad from a background
        /// thread, which iOS answers by closing the app. So every callback
        /// goes through here.
        func onMain(_ work: @escaping () -> Void) {
            if Thread.isMainThread {
                work()
            } else {
                DispatchQueue.main.async(execute: work)
            }
        }

        func loadAd() {}
        func isAdReady() -> Bool { return false }
        func showAd(_ viewController: UIViewController) {}

        func request(_ call: CAPPluginCall) {
            finishPending() // don't strand an earlier caller
            pendingCall = call
            requestId += 1
            let thisRequest = requestId
            rewardEarned = false
            if isAdReady() {
                present()
            } else {
                waitingForLoad = true
                load()
                DispatchQueue.main.asyncAfter(deadline: .now() + FullscreenSlot.loadTimeout) { [weak self] in
                    guard let self = self else { return }
                    if self.requestId == thisRequest && self.waitingForLoad {
                        self.waitingForLoad = false
                        self.finishPending()
                    }
                }
            }
        }

        private func present() {
            // Another screen on top of the game (Game Center, a share sheet):
            // an ad cannot be shown over it, so the tap carries on without one.
            guard let host = plugin?.hostViewController,
                  host.presentedViewController == nil,
                  host.viewIfLoaded?.window != nil else {
                finishPending()
                return
            }
            showAd(host)
        }

        // LevelPlay rejects a second loadAd() while one is in flight.
        func load() {
            if loading { return }
            loading = true
            loadAd()
        }

        func onLoaded() {
            loading = false
            retryAttempt = 0
            if waitingForLoad {
                waitingForLoad = false
                present()
            }
        }

        func onLoadFailed() {
            loading = false
            if waitingForLoad {
                waitingForLoad = false
                finishPending()
            }
            retryAttempt += 1
            let delay = min(FullscreenSlot.maxRetryBackoff, pow(2.0, Double(min(6, retryAttempt))))
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
                self?.load()
            }
        }

        func onDisplayed() {
            plugin?.notifyAdDisplayed()
        }

        func onDisplayFailed() {
            finishPending()
            load()
        }

        func onClosed() {
            plugin?.notifyAdClosed()
            if rewardedShape && !rewardEarned && pendingCall != nil {
                closedAwaitingReward = true
                let thisRequest = requestId
                DispatchQueue.main.asyncAfter(deadline: .now() + FullscreenSlot.rewardGrace) { [weak self] in
                    guard let self = self else { return }
                    if self.requestId == thisRequest { self.finishPending() }
                }
            } else {
                finishPending()
            }
            load()
        }

        func onRewarded() {
            rewardEarned = true
            if closedAwaitingReward { finishPending() }
        }

        private func finishPending() {
            closedAwaitingReward = false
            guard let call = pendingCall else { return }
            pendingCall = nil
            if rewardedShape {
                call.resolve(["rewarded": rewardEarned])
            } else {
                call.resolve()
            }
        }
    }

    fileprivate class InterstitialSlot: FullscreenSlot, LPMInterstitialAdDelegate {
        private let ad: LPMInterstitialAd

        init(plugin: LevelPlayPlugin, adUnitId: String) {
            ad = LPMInterstitialAd(adUnitId: adUnitId)
            super.init(plugin: plugin, rewardedShape: false)
            ad.setDelegate(self)
            load()
        }

        override func loadAd() { ad.loadAd() }
        override func isAdReady() -> Bool { return ad.isAdReady() }
        override func showAd(_ viewController: UIViewController) {
            ad.showAd(viewController: viewController, placementName: nil)
        }

        func didLoadAd(with adInfo: LPMAdInfo) { onMain { self.onLoaded() } }
        func didFailToLoadAd(withAdUnitId adUnitId: String, error: Error) { onMain { self.onLoadFailed() } }
        func didChangeAdInfo(_ adInfo: LPMAdInfo) {}
        func didDisplayAd(with adInfo: LPMAdInfo) { onMain { self.onDisplayed() } }
        func didFailToDisplayAd(with adInfo: LPMAdInfo, error: Error) { onMain { self.onDisplayFailed() } }
        func didClickAd(with adInfo: LPMAdInfo) {}
        func didCloseAd(with adInfo: LPMAdInfo) { onMain { self.onClosed() } }
    }

    fileprivate class RewardedSlot: FullscreenSlot, LPMRewardedAdDelegate {
        private let ad: LPMRewardedAd

        init(plugin: LevelPlayPlugin, adUnitId: String) {
            ad = LPMRewardedAd(adUnitId: adUnitId)
            super.init(plugin: plugin, rewardedShape: true)
            ad.setDelegate(self)
            load()
        }

        override func loadAd() { ad.loadAd() }
        override func isAdReady() -> Bool { return ad.isAdReady() }
        override func showAd(_ viewController: UIViewController) {
            ad.showAd(viewController: viewController, placementName: nil)
        }

        func didLoadAd(with adInfo: LPMAdInfo) { onMain { self.onLoaded() } }
        func didFailToLoadAd(withAdUnitId adUnitId: String, error: Error) { onMain { self.onLoadFailed() } }
        func didChangeAdInfo(_ adInfo: LPMAdInfo) {}
        func didDisplayAd(with adInfo: LPMAdInfo) { onMain { self.onDisplayed() } }
        func didFailToDisplayAd(with adInfo: LPMAdInfo, error: Error) { onMain { self.onDisplayFailed() } }
        func didClickAd(with adInfo: LPMAdInfo) {}
        func didCloseAd(with adInfo: LPMAdInfo) { onMain { self.onClosed() } }
        func didRewardAd(with adInfo: LPMAdInfo, reward: LPMReward) { onMain { self.onRewarded() } }
    }

    /// The banner retries on its own refresh cycle; nothing to do here.
    fileprivate class BannerDelegate: NSObject, LPMBannerAdViewDelegate {
        func didLoadAd(with adInfo: LPMAdInfo) {}
        func didFailToLoadAd(withAdUnitId adUnitId: String, error: Error) {}
    }
}
