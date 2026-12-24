def compute_intensity_tier(event_count: int, total_deaths: int) -> str:
    """Derive a conflict intensity tier from GED event count and total deaths.

    When UCDP event data is available the score combines activity volume
    (events) and lethality (deaths-per-event).  When only deaths are known
    (no UCDP coverage) a deaths-only threshold is used as a fallback.

    Tiers: Critical · High · Medium · Low
    """
    if event_count > 0:
        death_rate = total_deaths / event_count  # deaths per event
        score = (event_count / 100) + (death_rate * 2)  # weighted composite
        if score >= 50 or total_deaths >= 100_000:
            return "Critical"
        if score >= 10 or total_deaths >= 20_000:
            return "High"
        if score >= 2 or total_deaths >= 5_000:
            return "Medium"
        return "Low"
    # Deaths-only fallback (no UCDP coverage)
    if total_deaths >= 100_000:
        return "Critical"
    if total_deaths >= 20_000:
        return "High"
    if total_deaths >= 5_000:
        return "Medium"
    return "Low"
