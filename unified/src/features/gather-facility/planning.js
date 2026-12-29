export const FACILITY_LIFETIME_SECONDS = 10 * 60 * 60;

// Confirmed by ProfessionTalentMainNew.updateUI and cell1.titleLabel.
export function readProfessionCell(cell) {
  const label = String(cell?.titleLabel?.string || '').replace(/<[^>]*>/g, '').trim();
  if (/^기계\s*전문가$/.test(label) || /^Mechanic Master$/i.test(label))
    return { role: 'MM', careerId: 72002, label };
  if (/^전투\s*정예$/.test(label) || /^Combat Elite$/i.test(label))
    return { role: 'CE', careerId: 72001, label };
  return null;
}

export function parseClockSeconds(value) {
  const match = String(value || '').match(/(?:^|\D)(\d+):([0-5]\d):([0-5]\d)(?!\d)/);
  if (!match) return null;
  const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  return Number.isSafeInteger(seconds) ? seconds : null;
}

export function deploymentTiming(panel, towerTips) {
  const marchSeconds = Number.isFinite(panel?.m_marchTime) && panel.m_marchTime >= 0
    ? panel.m_marchTime : parseClockSeconds(panel?.marchTimeLabel?.string);
  const constructionSeconds = parseClockSeconds(towerTips?.buildTime?.string);
  const displayedGatherSeconds = parseClockSeconds(panel?._marchBattleTipsComponent?.collectTimeLabel?.string);
  return {
    marchSeconds, constructionSeconds,
    gatherSeconds: displayedGatherSeconds ?? FACILITY_LIFETIME_SECONDS,
    gatherTimeSource: displayedGatherSeconds == null ? 'TEN_HOUR_LIFETIME_ESTIMATE' : 'GAME_DISPLAY',
    facilityLifetimeSeconds: FACILITY_LIFETIME_SECONDS,
    // A planning estimate, assuming the 10h lifetime starts after construction.
    estimatedReturnSeconds: marchSeconds != null && constructionSeconds != null
      ? marchSeconds * 2 + constructionSeconds + (displayedGatherSeconds ?? FACILITY_LIFETIME_SECONDS) : null
  };
}

// Planning only: needs same heroes/unit mix and an uncapped collection-time
// measurement before using the linear estimate to change the actual army.
export function estimateTroopCount({ currentCount, measuredSeconds, maxCount,
  remainingLifetimeSeconds = FACILITY_LIFETIME_SECONDS, marchSeconds = 0 }) {
  if (![currentCount, maxCount].every(Number.isInteger) || currentCount < 1 || maxCount < 1 ||
      currentCount > maxCount || !Number.isFinite(measuredSeconds) || measuredSeconds <= 0 ||
      !Number.isFinite(remainingLifetimeSeconds) || !Number.isFinite(marchSeconds) || marchSeconds < 0)
    return null;
  const targetSeconds = Math.max(0, remainingLifetimeSeconds - marchSeconds);
  const requested = Math.ceil(currentCount * targetSeconds / measuredSeconds);
  return { targetSeconds, requestedCount: requested, count: Math.min(maxCount, requested),
    capacityLimited: requested > maxCount, estimated: true, applied: false };
}

export function planResourceTroops(profile) {
  const { resourceType, productionPerHour, loadFactor, effectiveUnitLoad,
    effectiveHeroLoad = 0, maxTroops, gatherSeconds = FACILITY_LIFETIME_SECONDS } = profile;
  if (![5, 7, 20].includes(resourceType) ||
      ![productionPerHour, loadFactor, effectiveUnitLoad].every(v => Number.isFinite(v) && v > 0) ||
      !Number.isFinite(effectiveHeroLoad) || effectiveHeroLoad < 0 ||
      !Number.isFinite(gatherSeconds) || gatherSeconds <= 0 || !Number.isInteger(maxTroops) || maxTroops < 1)
    return { valid: false, reason: 'MISSING_RESOURCE_SPECIFIC_LOAD_OR_PRODUCTION', applied: false };
  const targetAmount = productionPerHour * gatherSeconds / 3600;
  const requiredLoad = targetAmount * loadFactor;
  const requestedCount = Math.max(1, Math.ceil((requiredLoad - effectiveHeroLoad) / effectiveUnitLoad));
  const count = Math.min(maxTroops, requestedCount);
  return { valid: true, resourceType, gatherSeconds, targetAmount, requiredLoad, requestedCount, count,
    capacityLimited: requestedCount > maxTroops,
    coveredSeconds: Math.min(gatherSeconds, (count * effectiveUnitLoad + effectiveHeroLoad) / loadFactor / productionPerHour * 3600),
    estimated: true, applied: false };
}
