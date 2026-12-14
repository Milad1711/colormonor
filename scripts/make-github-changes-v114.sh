#!/usr/bin/env bash
# Rebuilds download/github-changes/ with the v1.1.4 file set (repo paths preserved).
set -euo pipefail
cd /home/z/my-project

PKG=download/github-changes
rm -rf "$PKG"
mkdir -p \
  "$PKG/android/aidl/android/os" \
  "$PKG/android/aidl/com/android/vending/billing" \
  "$PKG/android/java/com/milad1711/colormanor" \
  "$PKG/scripts/servetest" \
  "$PKG/src/app/api/admin/auth" "$PKG/src/app/api/admin/grant" \
  "$PKG/src/app/api/admin/grant-all" "$PKG/src/app/api/admin/player" \
  "$PKG/src/app/api/admin/players" "$PKG/src/app/api/leaderboard" \
  "$PKG/src/app/api/player/claim" "$PKG/src/app/api/player/referral" \
  "$PKG/src/app/api/player/sync" "$PKG/src/app/admin" \
  "$PKG/src/components/game" "$PKG/src/game" "$PKG/src/lib"

# root files
cp .gitignore "$PKG/.gitignore"
cp README-APK-FA.md "$PKG/README-APK-FA.md"
cp package.json "$PKG/package.json"

# android shell
cp android/AndroidManifest.xml "$PKG/android/"
cp android/java/com/milad1711/colormanor/MainActivity.java "$PKG/android/java/com/milad1711/colormanor/"
cp android/aidl/android/os/Bundle.aidl "$PKG/android/aidl/android/os/"
cp android/aidl/com/android/vending/billing/IInAppBillingService.aidl "$PKG/android/aidl/com/android/vending/billing/"

# build tools
cp scripts/build-apk.sh "$PKG/scripts/"
cp scripts/servetest/ServeTest.java "$PKG/scripts/servetest/"

# server repair kit (CORS + Turso + reward 200)
cp src/middleware.ts "$PKG/src/"
cp src/lib/db.ts src/lib/schema-ddl.ts src/lib/referral.ts src/lib/admin.ts src/lib/bazaar.ts "$PKG/src/lib/"
cp src/app/api/route.ts "$PKG/src/app/api/"
cp src/app/api/leaderboard/route.ts "$PKG/src/app/api/leaderboard/"
for d in sync claim referral; do cp "src/app/api/player/$d/route.ts" "$PKG/src/app/api/player/$d/"; done
for d in auth grant grant-all player players; do cp "src/app/api/admin/$d/route.ts" "$PKG/src/app/api/admin/$d/"; done

# game client (pages + changed components)
cp src/app/page.tsx "$PKG/src/app/"
cp src/app/admin/page.tsx "$PKG/src/app/admin/"
for f in LuckyWheel ReferralModal SettingsModal CoinPacks MainMenu; do
  cp "src/components/game/$f.tsx" "$PKG/src/components/game/"
done
cp src/game/api-base.ts src/game/i18n.ts src/game/net.ts "$PKG/src/game/"

echo "→ file count: $(find "$PKG" -type f | wc -l)"
find "$PKG" -type f | sed "s|$PKG/||" | sort
