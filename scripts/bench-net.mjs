// Network profiles for scripts/site-bench.mjs. Pure, with no Playwright import, so the
// repo can test it (tests/verify/site-bench-net.mjs).
//
// slow4g is Lighthouse's mobile slow 4G (150 ms RTT, 1.6 Mbps down, 750 kbps up) with the
// DevTools-throttling multipliers: latency * 3.75, throughput * 0.9. The CDP call
// Network.emulateNetworkConditions takes latency in ms and throughput in bytes per second.
export const NET_PROFILES = {
  none: null,
  slow4g: { latencyMs: 562.5, downloadKbps: 1474.56, uploadKbps: 675 },
};

const bytesPerSecond = (kbps) => (kbps * 1024) / 8;

/** CDP parameters for Network.emulateNetworkConditions, or null for no throttling. */
export function netConditions(name = "none") {
  if (!(name in NET_PROFILES))
    throw new Error(`unknown NET profile "${name}"; use ${Object.keys(NET_PROFILES).join(" or ")}`);
  const profile = NET_PROFILES[name];
  if (!profile) return null;
  return {
    offline: false,
    latency: profile.latencyMs,
    downloadThroughput: bytesPerSecond(profile.downloadKbps),
    uploadThroughput: bytesPerSecond(profile.uploadKbps),
  };
}
