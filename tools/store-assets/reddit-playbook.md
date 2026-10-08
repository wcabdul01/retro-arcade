# Reddit playbook: Retro Arcade 1.4

Play link: https://play.google.com/store/apps/details?id=com.retroarcade.app
Post these yourself; Claude's browser tools can't open Reddit.
Supersedes the 1.3 drafts in reddit-posts.md (those still say "no account").

---

## 1. How Reddit works (the 5-minute version)

- **Subreddits** are communities (r/AndroidGaming, r/playmygame...). Each has its
  own rules in the sidebar ("About" tab in the app). Read them before posting:
  breaking one gets the post removed, and repeat breaks get you banned.
- **Karma** is your reputation (points from upvotes on your posts and comments).
  Many subreddits silently remove posts from accounts with low karma or that are
  only a few days old. Build some first (see section 3).
- **Flair** is a tag you pick when posting (e.g. "DEV", "[Mobile]"). Many subs
  require a specific one; posts without it get removed.
- **Upvotes in the first hour decide everything.** A post that gets early
  upvotes and comments rises to "Hot" and is seen by thousands; one that doesn't
  sinks within an hour. So post when people are awake (section 5) and stay to reply.
- **Self-promotion etiquette:** Redditors dislike ads. Posts that work are
  honest dev stories ("I made this, here's what I learned, I'd love feedback"),
  not sales pitches. A common rule of thumb: for every post about your own app,
  make ~9 genuine contributions elsewhere (comments, help, other people's games).
- **Never:** ask for upvotes, use multiple accounts to upvote yourself, post the
  same text in many subs on the same day, or argue with critics. All of these get
  posts removed or accounts banned (Reddit detects vote manipulation).

## 2. Set up your account (once)

1. Use one account with a normal-looking username (it represents you as the dev).
2. Profile: add a short bio ("Indie dev, made Retro Arcade (Android)") and,
   once allowed, a link to the Play listing.
3. Settings → turn on notifications for replies, so you can answer fast.

## 3. Week 0: build karma before promoting (3-5 days, ~15 min/day)

- Comment helpfully in r/AndroidGaming, r/retrogaming, r/gamedev, r/IndieDev,
  r/playmygame (play and give feedback on other devs' games: they often return
  the favour and it is exactly the community you want).
- Aim for ~50-100 comment karma and an account a week old before the first post.

## 4. Where to post (check each sidebar: rules change)

| Subreddit | Fit | Rules to watch |
|---|---|---|
| r/AndroidGaming | Best fit, big Android audience | Title must start with [DEV]; dev flair; limited self-promo frequency |
| r/playmygame | Devs and players who want feedback | Game must be free; [Mobile] flair; one post per game per month |
| r/IndieGaming / r/indiegames | Indie fans | Lead with a gameplay video or GIF, link in a comment |
| r/IndieDev | Devs; good for "how I made it" | Share the story/progress, not just the link |
| r/SideProject | Makers; good for the "solo, built with Phaser + Capacitor" angle | Explain what you built and what you learned |
| r/gamedev | Devs only | Self-promo only in the weekly "Screenshot Saturday" thread |
| r/Phaser | Phaser engine users | Show it's made with Phaser; tech details welcome |
| r/MobileGaming | Mobile players | Check self-promo rule first |
| r/retrogaming | Big, but mostly real retro hardware | Usually no self-promo; only comment, don't post the app |

## 5. When to post

Most Reddit traffic is US/Europe. Best window: **Tue-Thu, 5-7 pm UAE time**
(9-11 am US Eastern). Avoid Friday night and weekends for the first posts.
Stay online **60-90 minutes after posting** and reply to every comment.

## 6. Ready-to-paste posts (1.4)

### A. r/AndroidGaming (Day 1)
**Flair:** DEV
**Title:**
[DEV] I made Retro Arcade: 10 pixel-style classics in one free, offline app (snake, falling blocks, brick breaker, space shooter, sudoku, solitaire...)

**Body:**
Hi r/AndroidGaming! Solo indie dev here. I just shipped a big update to my retro game collection and would love honest feedback.

Retro Arcade puts 10 classic-style games in one small app with a green-screen handheld look:

- Brick Breaker (hand-built levels)
- Block Drop (falling blocks) and Block Rise (rows push up from below)
- Snake
- Tank War
- Racing (endless, with boost)
- Star Defender (alien-wave shooter)
- Memory Match
- Sudoku
- Solitaire (now with auto-complete)

What it doesn't need: no account, no internet, no energy timers. Your scores can sync with Google Play Games if you want, so they survive a phone change.

It's free with ads (a banner on the menu, a video sometimes between games, and optional "watch an ad" continues). If ads bother you there's a one-time Remove Ads.

Link: https://play.google.com/store/apps/details?id=com.retroarcade.app

Which game would you want more levels for? And is anything too hard or too easy?

### B. r/playmygame (Day 3)
**Flair:** [Mobile]
**Title:**
[Mobile] (Android) Retro Arcade: 10 retro arcade games in one offline app. Looking for feedback on difficulty!

**Body:**
**Game:** Retro Arcade
**Platform:** Android (free)
**Link:** https://play.google.com/store/apps/details?id=com.retroarcade.app

**Description:** 10 classic-style games with a pixel handheld look: Brick Breaker, Block Drop, Block Rise, Snake, Tank War, Racing, Star Defender, Memory Match, Sudoku and Solitaire. Works fully offline; scores can sync with Google Play Games.

**Feedback I'm after:**
1. Which game feels too easy or too hard?
2. Are the on-screen controls comfortable on your phone?
3. Anything confusing on first launch?

I'll play and comment on your games too. Thanks!

### C. r/IndieGaming (Day 5): video first
Attach a 15-30 s clip (videos/stardefender.mp4 or blockdrop.mp4).
**Title:**
I made a retro handheld-style arcade with 10 mini-games. This is Star Defender
**First comment (post it yourself right away):**
It's one of the 10 games in Retro Arcade, my free offline collection for Android (snake, falling blocks, brick breaker, sudoku, solitaire and more). Google Play: https://play.google.com/store/apps/details?id=com.retroarcade.app. Feedback on the palette and controls very welcome!

### D. r/SideProject or r/IndieDev (Day 7): the story
**Title:**
I built and shipped a 10-game retro arcade for Android as a solo dev (Phaser + Capacitor). Here's what I learned
**Body (edit to your own words, keep it honest):**
- Why I built it (a retro handheld look, everything offline, no account)
- Stack: Phaser 3 for the games, Capacitor to wrap it for Android
- Hardest parts: on-screen controls for 10 different games on one phone layout; getting ads and in-app purchases through Play review
- Numbers so far (installs, rating), even if small: people like real numbers
- What's next, and a question for readers
- Link at the end

### E. r/Phaser (Day 9)
Short tech post: how 10 games share one scene/UI system, a GIF, link at the end.

## 7. After each post
- Reply to every comment within the first hour, thank critics, and fix what they find.
- If many people ask for the same thing, ship it, then make a follow-up post
  ("You asked for X, so I added it"). Those often do better than the first post.
- Note installs in Play Console the next day (Statistics → by day) to see which sub worked.

---

## 8. The AED 20,000 target: an honest look

AED 20,000 ≈ **US$5,450**.

**From Remove Ads ($9.99):** after Google's 15% fee and sales tax in many
countries, you keep roughly **US$7-8 per sale**, so you'd need about
**700-800 purchases**. For casual games, typically **0.5-2% of active players**
buy a remove-ads option. That means roughly **35,000-150,000 players**.

**From ads:** a casual game like this typically earns about **US$0.01-0.03 per
daily active player per day** (varies a lot by country). AED 20,000 from ads
alone needs roughly **1,000-3,000 people playing every day for 6 months**.

**What Reddit realistically does:** a well-received post usually brings tens to
a few hundred installs; an exceptional one, a few thousand. It's excellent for
early feedback, first reviews and first players, but **Reddit alone won't reach
AED 20,000**. Treat it as step one of a mix:

1. **Store listing (ASO):** most installs come from Play search. Keep improving
   the title, short description and screenshots, and get ratings (the in-app
   review prompt already exists).
2. **Short videos:** 15-second gameplay clips on YouTube Shorts / TikTok /
   Instagram Reels, 2-3 a week (clips are in tools/store-assets/videos/).
3. **Updates:** each update is a reason to post again and lifts Play ranking.
4. **Price test:** US$9.99 is high for a casual retro app; most remove-ads
   options sell at US$2.99-4.99. Play Console → Monetize → Price experiments can
   test a lower price on half your users; a lower price with more buyers often
   earns more in total.
5. **Retention:** players who come back daily are what ads and purchases depend on.

A realistic path: Reddit + videos for the first 1,000-5,000 players and reviews,
then let ratings and ASO carry Play search growth over the following months.
