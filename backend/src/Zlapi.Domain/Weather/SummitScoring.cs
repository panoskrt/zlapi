namespace Zlapi.Domain.Weather;

/// <summary>Go / no-go scoring over an evaluation window at a summit (§11.4–§11.5).</summary>
public static class SummitScoring
{
    public static SummitEvaluation Evaluate(
        IReadOnlyList<HourlyWeather> window,
        double summitAltM,
        FireDangerLevel fire,
        ScoringRules rules)
    {
        ArgumentNullException.ThrowIfNull(window);
        ArgumentNullException.ThrowIfNull(rules);

        var n = window.Count;
        var winds = new double[n];
        var gusts = new double[n];
        var chills = new double?[n];
        var storms = new double[n];
        var hours = new List<SummitHour>(n);
        for (var i = 0; i < n; i++)
        {
            var h = window[i];
            (winds[i], gusts[i]) = WeatherMath.SummitWind(h, summitAltM, rules.PressureLevelsFromAltM, rules.GustFactor);
            chills[i] = h.TempC is { } t ? WeatherMath.WindChillC(t, winds[i]) : null;
            storms[i] = WeatherMath.StormPct(h, rules.StormRules);
            if (h.TempC is { } temp)
            {
                hours.Add(new SummitHour(h.Time, Round1(temp), Round1(chills[i]!.Value), Round1(winds[i]), Round1(gusts[i]), Round1(h.PrecipMm ?? 0), Math.Round(storms[i])));
            }
        }

        var hasWind = window.Any(h => h.Wind10mKmh is not null || h.Gust10mKmh is not null);
        var hasStorm = window.Any(h => h.WeatherCode is not null || h.CapeJkg is not null);

        // Per-hour status per factor (null = no data that hour).
        var perHour = new Dictionary<string, FactorStatus?[]>(StringComparer.Ordinal)
        {
            [FactorCodes.FreezingLevel] = window.Select(h => h.FreezingLevelM is { } fl ? FreezingStatus(fl, summitAltM, rules) : (FactorStatus?)null).ToArray(),
            [FactorCodes.WindChill] = chills.Select(c => c is { } v ? Below(v, rules.WindChill) : (FactorStatus?)null).ToArray(),
            [FactorCodes.Gusts] = gusts.Select(g => hasWind ? Above(g, rules.Gusts) : (FactorStatus?)null).ToArray(),
            [FactorCodes.Storm] = storms.Select(s => hasStorm ? Above(s, rules.Storm) : (FactorStatus?)null).ToArray(),
            [FactorCodes.Visibility] = window.Select(h => h.VisibilityM is { } v ? Below(v, rules.Visibility) : (FactorStatus?)null).ToArray(),
            [FactorCodes.Precip] = window.Select(h => h.PrecipMm is { } p ? Above(p, rules.Precip) : (FactorStatus?)null).ToArray(),
        };

        var factors = new List<FactorResult>();
        var warnings = new List<string>();
        foreach (var code in FactorCodes.All)
        {
            var f = code == FactorCodes.Fire ? FireFactor(fire, rules) : Worst(code, window, perHour[code], chills, gusts, storms, rules);
            factors.Add(f);
            if (f.Status == FactorStatus.Unknown)
            {
                warnings.Add($"factor.unknown.{code}");
            }
        }

        var score = Math.Clamp(100 - factors.Sum(f => f.Penalty), 0, 100);
        var maxStorm = hasStorm && n > 0 ? storms.Max() : 0;
        var maxGust = hasWind && n > 0 ? gusts.Max() : 0;
        string? hardStop = maxStorm > rules.HardStops.StormAbovePct ? "storm"
            : maxGust > rules.HardStops.GustsAboveKmh ? "gusts"
            : fire == rules.HardStops.FireLevel ? "fire"
            : null;

        var verdict = hardStop is not null ? WeatherVerdict.NoGo
            : score >= rules.GoThreshold ? WeatherVerdict.Go
            : score >= rules.CautionThreshold ? WeatherVerdict.Caution
            : WeatherVerdict.NoGo;

        var fireBad = factors.Single(f => f.Code == FactorCodes.Fire).Status == FactorStatus.Bad;
        var bad = new List<int>();
        for (var i = 0; i < n; i++)
        {
            if (fireBad || perHour.Values.Any(s => s[i] == FactorStatus.Bad))
            {
                bad.Add(i);
            }
        }

        return new SummitEvaluation(
            score,
            verdict,
            Headline(factors, hardStop, climatology: false, rules.Headlines),
            factors,
            hours,
            BestWindow(window, bad),
            warnings,
            bad);
    }

    /// <summary>Picks the headline code by the first matching rule in <c>scoring.json</c>.</summary>
    public static string Headline(IReadOnlyList<FactorResult> factors, string? hardStop, bool climatology, IReadOnlyList<HeadlineRule> rules)
    {
        ArgumentNullException.ThrowIfNull(factors);
        ArgumentNullException.ThrowIfNull(rules);
        var ranked = factors.Where(f => f.Penalty > 0)
            .OrderByDescending(f => f.Penalty)
            .ThenBy(f => IndexOf(f.Code))
            .Select(f => f.Code)
            .ToList();

        foreach (var rule in rules)
        {
            var (kind, arg) = Split(rule.When);
            var match = kind switch
            {
                "hardStop" => hardStop == arg,
                "climatology" => climatology,
                _ when climatology || hardStop is not null => false,
                "top2" => ranked.Count >= 2 && arg.Split('|').Any(pair =>
                    pair.Split('+').ToHashSet(StringComparer.Ordinal).SetEquals(ranked.Take(2))),
                "top1" => ranked.Count >= 1 && arg.Split('|').Contains(ranked[0], StringComparer.Ordinal),
                "noPenalty" => ranked.Count == 0,
                "default" => true,
                _ => false,
            };
            if (match)
            {
                return rule.Code;
            }
        }

        return "summit.mixed_conditions";
    }

    private static (string Kind, string Arg) Split(string when)
    {
        var i = when.IndexOf(':', StringComparison.Ordinal);
        return i < 0 ? (when, "") : (when[..i], when[(i + 1)..]);
    }

    private static int IndexOf(string code)
    {
        for (var i = 0; i < FactorCodes.All.Count; i++)
        {
            if (FactorCodes.All[i] == code)
            {
                return i;
            }
        }

        return int.MaxValue;
    }

    /// <summary>Longest run of ≥ 2 consecutive hours with no factor at <c>bad</c>; earliest on ties. End = last hour + 1 h.</summary>
    internal static (DateTimeOffset Start, DateTimeOffset End)? BestWindow(IReadOnlyList<HourlyWeather> window, IReadOnlyList<int> badHours)
    {
        var badSet = badHours.ToHashSet();
        int bestStart = -1, bestLen = 0, start = -1;
        for (var i = 0; i < window.Count; i++)
        {
            if (badSet.Contains(i))
            {
                start = -1;
                continue;
            }

            if (start < 0 || window[i].Time - window[i - 1].Time != TimeSpan.FromHours(1))
            {
                start = i;
            }

            if (i - start + 1 > bestLen)
            {
                bestLen = i - start + 1;
                bestStart = start;
            }
        }

        return bestLen >= 2 ? (window[bestStart].Time, window[bestStart + bestLen - 1].Time.AddHours(1)) : null;
    }

    private static FactorStatus FreezingStatus(double freezingLevelM, double summitAltM, ScoringRules r) =>
        freezingLevelM < summitAltM ? FactorStatus.Bad
        : freezingLevelM < summitAltM + r.FreezingCautionWithinM ? FactorStatus.Caution
        : FactorStatus.Ok;

    private static FactorStatus Above(double v, PenaltyPair p) =>
        v > p.BadThreshold ? FactorStatus.Bad : v > p.CautionThreshold ? FactorStatus.Caution : FactorStatus.Ok;

    private static FactorStatus Below(double v, PenaltyPair p) =>
        v < p.BadThreshold ? FactorStatus.Bad : v < p.CautionThreshold ? FactorStatus.Caution : FactorStatus.Ok;

    private static FactorResult Worst(
        string code,
        IReadOnlyList<HourlyWeather> window,
        FactorStatus?[] statuses,
        double?[] chills,
        double[] gusts,
        double[] storms,
        ScoringRules r)
    {
        var idx = Enumerable.Range(0, statuses.Length).Where(i => statuses[i] is not null).ToList();
        var unit = code switch
        {
            FactorCodes.FreezingLevel => "m",
            FactorCodes.WindChill => "°C",
            FactorCodes.Gusts => "km/h",
            FactorCodes.Storm => "%",
            FactorCodes.Visibility => "m",
            _ => "mm/h",
        };
        if (idx.Count == 0)
        {
            return new FactorResult(code, null, unit, FactorStatus.Unknown, 0);
        }

        double value = code switch
        {
            FactorCodes.FreezingLevel => idx.Min(i => window[i].FreezingLevelM!.Value),
            FactorCodes.WindChill => idx.Min(i => chills[i]!.Value),
            FactorCodes.Gusts => idx.Max(i => gusts[i]),
            FactorCodes.Storm => idx.Max(i => storms[i]),
            FactorCodes.Visibility => idx.Min(i => window[i].VisibilityM!.Value),
            _ => idx.Max(i => window[i].PrecipMm!.Value),
        };
        var status = idx.Max(i => statuses[i]!.Value);
        var pair = code switch
        {
            FactorCodes.FreezingLevel => new PenaltyPair(0, r.FreezingCaution, 0, r.FreezingBad),
            FactorCodes.WindChill => r.WindChill,
            FactorCodes.Gusts => r.Gusts,
            FactorCodes.Storm => r.Storm,
            FactorCodes.Visibility => r.Visibility,
            _ => r.Precip,
        };
        var penalty = status switch
        {
            FactorStatus.Bad => pair.Bad,
            FactorStatus.Caution => pair.Caution,
            _ => 0,
        };
        return new FactorResult(code, Math.Round(value, 1), unit, status, penalty);
    }

    private static FactorResult FireFactor(FireDangerLevel level, ScoringRules r) => level switch
    {
        FireDangerLevel.Unavailable => new FactorResult(FactorCodes.Fire, null, "level", FactorStatus.Unknown, 0),
        FireDangerLevel.Extreme => new FactorResult(FactorCodes.Fire, (int)level, "level", FactorStatus.Bad, r.Fire.Extreme),
        FireDangerLevel.VeryHigh => new FactorResult(FactorCodes.Fire, (int)level, "level", FactorStatus.Bad, r.Fire.VeryHigh),
        FireDangerLevel.High => new FactorResult(FactorCodes.Fire, (int)level, "level", FactorStatus.Caution, r.Fire.High),
        _ => new FactorResult(FactorCodes.Fire, (int)level, "level", FactorStatus.Ok, 0),
    };

    private static double Round1(double v) => Math.Round(v, 1);
}

/// <summary>Freshness and horizon rules (§11.4).</summary>
public static class ForecastRules
{
    public static bool IsStale(DateTimeOffset now, DateTimeOffset? issuedAt, int staleAfterHours) =>
        issuedAt is { } t && now - t > TimeSpan.FromHours(staleAfterHours);

    /// <summary>True when <paramref name="date"/> is beyond the forecast horizon from <paramref name="today"/>.</summary>
    public static bool BeyondHorizon(DateOnly today, DateOnly date, int horizonDays) => date.DayNumber - today.DayNumber >= horizonDays;
}
