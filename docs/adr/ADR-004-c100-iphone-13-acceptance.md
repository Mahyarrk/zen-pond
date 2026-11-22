# ADR-004: C-100 iPhone 13 performance acceptance

Status: APPROVED (2026-11-23; human maintainer's exact approval: “Approved”)
Date: 2026-11-23
Scope: v1 acceptance of C-100; no clause text is deleted or weakened.

## Ruling

Mahyar, as ADR owner and release authority, accepted the C-100 60 fps target for iPhone 13-class hardware without a device measurement for v1. Basis, verbatim: “iPhone 13 can handle it, accept it.”

C-100 is satisfied for v1 by this explicit maintainer acceptance. Device measurement is deferred to a post-v1 validation pass, tracked as a v1.1 item, and is not a v1 blocker. The measurement obligation remains tracked; this ruling does not assert measured performance or change the target.

## Follow-up

Record and complete an iPhone 13-class device measurement during post-v1.1 validation. Preserve the C-100 target and report the measured result against 60 fps.
