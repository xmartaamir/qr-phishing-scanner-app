# QR Phishing Scanner — App

Check before you scan. Scan a QR code with the camera, upload a photo, or
paste its link — the link is checked for phishing red flags entirely on the
device and given a trust score with plain-language warnings. Nothing is uploaded.

## Run it
Any static host works (GitHub Pages included):

    python3 -m http.server 8000
    # open http://localhost:8000

Camera access needs HTTPS (or localhost), as browsers require.

## Installable PWA
`manifest.webmanifest` + `sw.js` make it installable on Android and desktop
(Chrome: Install app / Add to Home Screen) and fully offline after first load.

## Android-ready (Play Store via TWA)
This PWA is ready to wrap as a Trusted Web Activity with Bubblewrap once it is
hosted on a public HTTPS domain:

    npm i -g @bubblewrap/cli
    bubblewrap init --manifest https://YOUR-DOMAIN/manifest.webmanifest
    bubblewrap build

That produces a signed `.aab` for Google Play. You need a Play Console
account and your own signing key; keep the keystore private and backed up.
Add `/.well-known/assetlinks.json` on the domain with the app package name
and signing-certificate fingerprint Bubblewrap prints, so the app opens
full-screen without a browser bar.

## Honest limit
Heuristic link-pattern checker, not a guarantee. A clean score does not prove
a page is safe; never enter passwords or codes on a page a QR code sent you to.
