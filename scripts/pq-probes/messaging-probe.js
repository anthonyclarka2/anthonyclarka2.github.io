'use strict';

/**
 * Reconcile Messaging & VPNs spec-and-release entries with conditional doc checks.
 */
function reconcileMessagingStatus(manifest, linkResultMap) {
  const next = structuredClone(manifest);
  for (const item of next.entries || []) {
    const res = linkResultMap.get(item.docUrl);
    if (!res) continue;
    item.docReachable = Boolean(res.ok);
  }
  return next;
}

module.exports = {
  reconcileMessagingStatus,
};
