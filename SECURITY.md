# Daylight security model

Daylight runs locally on a household Pi. Treat every network client as untrusted, including phones on the home Wi-Fi. These requirements guide development and installation. Some are hardening targets beyond v0.1.97. The v0.1.96 baseline lacks the shared wall and API gate.

## Trust boundaries

- Public clients may load static assets, a scan reminder and empty phone views. Allow minimal login status, unlock and lock on the administration surface. Never put saved data into a public shell, manifest, error, redirect or diagnostic.
- A QR code delegates a specific operation. An ordinary Photos invitation permits upload only until restart. An active party key allows destination lookup, uploads and votes for that party. A party key may read live images only while that album is explicitly shared. A separate album key is read-only and may outlive the party until revoked. Do not grant collection browsing, messages, ZIP, deleted images, Wi-Fi, device access or management.
- An unlocked phone can manage authorized console features. It cannot become the kiosk or launcher. Use a dedicated edit PIN of at least six digits, enforce server-side throttling and require a session for remote privileged actions.
- Direct kiosk access permits the normal display, wall controls and limited offline operation. It does not prove administrator presence. Keep settings, sharing, system operations and remote credentials protected. Reserve camera streams, device actions and player feeds for the intended local role. Isolate the desktop helper from browser commands.
- Treat the Pi OS, its service account and desktop as trusted infrastructure. Restrict shell and physical access. Loopback checks cannot distinguish every local process. Keep the party display in the foreground around guests. Returning to the dashboard reveals household data to anyone nearby.

## Rules for new features

1. Register the exact route, methods, data classification, allowed actors, resource scope, side effects, cache policy and response fields before implementation. Default to denial. Use the same server policy in production and development. Never rely on a hidden control, a query parameter, a client header alone or knowledge of an address.
2. Apply server/browser-access.ts before dispatch and enforce resource permissions in the handler. Use server/device-access.ts for local context and same-origin checks. Fail closed on ambiguous routing, unknown actions and missing authority. Verify mutations against a trusted origin and expected content type. Validate lengths and types before processing.
3. Check permissions for every item, thumbnail, download, stream, poll, conditional response and write. Recheck after long operations and before committing. On revocation stop privileged streams and clear private UI. Rotate party keys on end and restart. Stop sharing must immediately disable guest reads while preserving active uploads and voting.
4. Keep provider keys, PINs and pairing information on the server or in the designated desktop profile. Use only approved providers, devices and fields. Document outbound data and require consent. Never log credentials, cookies, access keys, private URLs, event text or media. Treat a Wi-Fi QR as the password. Only a host can manage or reveal it. The local wall may show it during a live party with explicit host consent.
5. Use random session identifiers, store only derived session references, rotate on unlock and revoke on lock. Use HttpOnly, SameSite=Strict and Secure for HTTPS. Require idle and absolute expiry and recent verification for high-impact actions. Keep the kiosk usable when an admin session expires.
6. Use no-store for sensitive responses including errors. Keep the offline console generic. Keep any necessary offline household state on the dedicated kiosk. Avoid browser persistence of private phone data. Never place codes in query strings or analytics. Treat saved links and downloaded files as copies outside server control.
7. Bound uploads, media decoding, storage, polling and provider calls. Strip unnecessary image metadata before sharing. Keep guest output minimal. Validate external content and render messages as text. Review dependency changes, lockfile integrity, bundled workers and update provenance.

## Installation and response

Use a trusted HTTPS proxy for network access and keep the backend bound to loopback. Preserve the public Host, validate it, overwrite forwarding headers and mark every proxied request. Preserve the direct local Chromium address. Keep the edit PIN configured even behind a proxy. Restrict the guest network to the required HTTPS views and APIs. Keep casting disabled or segregated, including discovery. Never expose the development server or forward Daylight ports to the Internet.

Restrict the service environment file to mode 0600 and state directory to 0700. Protect backups and SQLite sidecars. If a link is disclosed, stop sharing the album or end the party as applicable. Restarting invalidates process-local invitations but persistent album shares require explicit revocation. Lock affected browsers, change a compromised PIN to a new value and restart the service under owner control. Invalidate saved sessions before reusing any previous PIN. Rotate exposed provider or Wi-Fi credentials at their source. Report concerns privately to the maintainer with the version and sanitized synthetic reproduction details.

## Merge checklist

- Add allowed and denied tests for each role, method and resource, including expired or revoked access, wrong album, proxy context, locked kiosk and missing configuration. Assert response fields, cache headers and absence of side effects.
- Use temporary state, synthetic data, loopback and mocked providers. Never use household exports, production credentials or a running Pi.
- Run `npm run check` followed by `npm run check:release`. Exercise the packaged server in addition to handler tests. Update this model, README and the Pi guide when permissions change.
