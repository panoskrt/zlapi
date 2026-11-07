namespace Zlapi.Bff.Dtos;

public sealed record BriefingRequest
{
    /// <summary>Google encoded polyline, precision 5.</summary>
    public required string Polyline { get; init; }

    /// <summary>YYYY-MM-DD</summary>
    public required string Date { get; init; }

    /// <summary>HH:mm, Europe/Athens.</summary>
    public required string StartTime { get; init; }

    public string? SummitId { get; init; }
}

public enum ScheduleCode
{
    Start,
    Refuge,
    HighestPoint,
    Turnaround,
    Sunset
}

public sealed record ScheduleItem
{
    public required DateTimeOffset Time { get; init; }

    public required ScheduleCode Code { get; init; }

    public required double? Km { get; init; }
}

public sealed record BriefingSections
{
    public required SectionStatus Window { get; init; }

    public required SectionStatus Fire { get; init; }

    public required SectionStatus Wildlife { get; init; }

    public required SectionStatus Safety { get; init; }

    public required SectionStatus Rescue { get; init; }
}

public sealed record Briefing
{
    public required RouteAnalysis Route { get; init; }

    public required SummitWindow? Window { get; init; }

    public required FireDanger Fire { get; init; }

    public required IReadOnlyList<SpeciesAtCell> Wildlife { get; init; }

    public required IReadOnlyList<HerdSafety> Safety { get; init; }

    public required RescueContext? Rescue { get; init; }

    public required IReadOnlyList<ScheduleItem> Schedule { get; init; }

    public required Verdict Verdict { get; init; }

    public required BriefingSections Sections { get; init; }

    public required Meta Meta { get; init; }
}
