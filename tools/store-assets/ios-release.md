# Retro Arcade on iPhone (App Store)

iPhone only, portrait only, iOS 15 or newer. Built in the cloud by Codemagic
(`codemagic.yaml`), so no Mac is needed. Same bundle ID as Android:
`com.retroarcadegames.app`. This replaces the Apple part of `apple-huawei-setup.md`
(that guide described an ad-free 1.1 build).

## What the iOS build has (same as Android)

| Part | Android | iOS | Code |
|---|---|---|---|
| Ads | Unity LevelPlay | Unity LevelPlay | `ios/App/App/LevelPlayPlugin.swift` |
| Remove Ads | Google Play Billing | Apple in-app purchase (StoreKit 2) | `BillingPlugin.swift` |
| Leaderboards, achievements | Play Games | Game Center | `PlayGamesPlugin.swift` |
| Cloud save | Play Games Saved Games | iCloud key-value store | `PlayGamesPlugin.swift` |
| Analytics | Firebase | Firebase (`GoogleService-Info.plist`) | npm plugin |
| EU consent message | Google UMP | Google UMP (only with an AdMob iOS app ID) | `LevelPlayPlugin.swift` |
| Tracking question | none | Apple's "Allow tracking?" sheet, once | `LevelPlayPlugin.swift` |

Not on iOS: the EXIT button (Apple does not allow apps to quit themselves) and
the in-app update card (the App Store updates apps itself).

The three Swift plugins answer to the same names as the Android ones
(`LevelPlay`, `Billing`, `PlayGames`), so `src/` is shared. They are
registered in `MainViewController.swift`.

## One-time setup

### Apple developer site (developer.apple.com > Identifiers)
App ID `com.retroarcadegames.app` with these capabilities ticked:
**Game Center**, **iCloud** (key-value storage is enough; no container),
**In-App Purchase** (on by default). The build is signed with
`ios/App/App/App.entitlements`; without the two ticks signing fails.

### App Store Connect
1. Apps > + > New App: iOS, name `Retro Arcade`, bundle ID above, SKU `retro-arcade-ios`.
2. App Information > copy the numeric Apple ID into `codemagic.yaml`
   (`APP_STORE_APPLE_ID`) and into `src/systems/Store.ts` (`APP_STORE_ID`).
3. In-app purchase: non-consumable, product ID `remove_ads`.
4. Game Center: turn on for the app, then add the leaderboards and
   achievements below.
5. Users and Access > Integrations > App Store Connect API: a key with App
   Manager access for Codemagic (the .p8 file downloads once only).

### Game Center IDs (must match exactly; built in `src/systems/PlayServices.ts`)

Leaderboards, one per game: `retroarcade.lb.<game id with _>`

    retroarcade.lb.retro_cricket     retroarcade.lb.retro_kick
    retroarcade.lb.brick_breaker     retroarcade.lb.space_invaders
    retroarcade.lb.tank_war          retroarcade.lb.formula_racing
    retroarcade.lb.snake             retroarcade.lb.alley_escape
    retroarcade.lb.tetris            retroarcade.lb.inverted_tetris
    retroarcade.lb.brick_yard        retroarcade.lb.crane_drop
    retroarcade.lb.solitaire         retroarcade.lb.spider
    retroarcade.lb.sudoku            retroarcade.lb.memory_match

Use the same sort order and score format as the matching Play Games board.

Achievements:

    retroarcade.ach.cup_winner       retroarcade.ach.century
    retroarcade.ach.hat_trick        retroarcade.ach.daily_player
    retroarcade.ach.week_streak      retroarcade.ach.all_rounder
    retroarcade.ach.regular          retroarcade.ach.tank_commander

Icons: `tools/store-assets/pgs-icons`.

### Codemagic
1. Add the repo `wcabdul01/retro-arcade` (it builds from GitHub, so the
   branch has to be pushed).
2. Team settings > Integrations > Developer Portal: add the API key under
   the exact name `Retro Arcade ASC key`.
3. Code signing identities: generate an Apple Distribution certificate and
   fetch (or create) the App Store profile for `com.retroarcadegames.app`.
4. App settings > Environment variables, group `retro_ios` (all optional;
   a missing one switches that part off):

   | Variable | From |
   |---|---|
   | `LEVELPLAY_IOS_APP_KEY` | LevelPlay > the iOS app |
   | `LEVELPLAY_IOS_INTERSTITIAL` | its interstitial ad unit |
   | `LEVELPLAY_IOS_REWARDED_CONTINUE` / `_HINTS` / `_UNDOS` | its three rewarded ad units |
   | `LEVELPLAY_IOS_BANNER` | not needed while banners are off |
   | `LEVELPLAY_IOS_TEST_SUITE` | `true` opens LevelPlay's test screen at launch |
   | `ADMOB_IOS_APP_ID` | AdMob > the iOS app (adds Google + the EU consent message) |

5. Start new build > workflow "iOS release (TestFlight)". The build number
   counts up by itself; the version is `MARKETING_VERSION` in the Xcode project.

### Ad networks
- LevelPlay: add the iOS app, create the same five ad units as Android.
- Unity Ads: the iOS game ID comes with the LevelPlay set-up.
- Unity Ads: bidder added in LevelPlay on 2026-12-10 (Instances > UnityAds > Add bidder).
- Google (AdMob) and Meta: set up on 2026-12-10, before the App Store release.
  AdMob has the iOS app (not linked to a store yet) with three partner-bidding
  ad units; Meta has an iOS platform on the Retro Arcade property with three
  placements; both are entered in LevelPlay > Instances for the iOS app.
  After the app is live: link the AdMob app to its App Store page, add the
  App Store URL in Meta Monetization Manager and send it for Meta's review.
- SKAdNetwork IDs are in `Info.plist`; add each new network's IDs there.

## Checks on a real iPhone (TestFlight)
- First launch: Apple's tracking question appears once, after the lobby loads.
- Notch / Dynamic Island and the home bar do not cover anything.
- Sound after an ad closes; sound with the ring switch on silent.
- A full-screen ad opens and closes, and the game carries on.
- Remove Ads: buy with a sandbox account, then delete the app, reinstall and
  use RESTORE PURCHASES.
- RANKS and AWARDS open Game Center.
- Reminders ask for notification permission.

## App Store listing
App Privacy must say data is collected (identifiers, usage data, used for
third-party advertising and analytics) and that the app tracks. Age rating:
mild cartoon violence. Category Games > Arcade (secondary Puzzle).
