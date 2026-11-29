using System.Text.Json.Serialization;

namespace Zlapi.Bff.Dtos;

/// <summary><c>POST /api/briefings</c> body.</summary>
public sealed record BriefingRequest
{
    /// <summary>Simplified polyline as returned by route analysis.</summary>
    public required string Polyline { get; init; }

    public required DateOnly Date { get; init; }

    /// <summary>Local start time, <c>HH:mm</c> (Europe/Athens).</summary>
    public required string StartTime { get; init; }

    public string? SummitId { get; init; }
}

[JsonConverter(typeof(JsonStringEnumConverter<ScheduleCode>))]
public enum ScheduleCode
{
    [JsonStringEnumMemberName("start")] Start,
    [JsonStringEnumMemberName("refuge")] Refuge,
    [JsonStringEnumMemberName("highest_point")] HighestPoint,
    [JsonStringEnumMemberName("turnaround")] Turnaround,
    [JsonStringEnumMemberName("sunset")] Sunset,
}

[JsonConverter(typeof(JsonStringEnumConverter<SectionState>))]
public enum SectionState
{
    [JsonStringEnumMemberName("ok")] Ok,
    [JsonStringEnumMemberName("degraded")] Degraded,
    [JsonStringEnumMemberName("unavailable")] Unavailable,
}

public sealed record ScheduleItem
{
    public required DateTimeOffset Time { get; init; }

    public required ScheduleCode Code { get; init; }

    public required double? Km { get; init; }
}

public sealed record BriefingSections
{
    public required SectionState Window { get; init; }

    public required SectionState Fire { get; init; }

    public required SectionState Wildlife { get; init; }

    public required SectionState Safety { get; init; }

    public required SectionState Rescue { get; init; }
}

public sealed record Briefing
{
    public required RouteAnalysis Route { get; init; }

    public required SummitWindow? Window { get; init; }

    public required FireDanger? Fire { get; init; }

    public required IReadOnlyList<SpeciesAtCell> Wildlife { get; init; }

    public required IReadOnlyList<HerdSafety> Safety { get; init; }

    public required RescueContext? Rescue { get; init; }

    public required IReadOnlyList<ScheduleItem> Schedule { get; init; }

    public required Verdict Verdict { get; init; }

    public required BriefingSections Sections { get; init; }

    public required Meta Meta { get; init; }
}
