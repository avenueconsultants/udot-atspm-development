using Utah.Udot.Atspm.Business.Common;

namespace Utah.Udot.Atspm.Business.TurningMovementCounts;

public record MovementKey(string Direction, string LaneType, string MovementType);
public record MovementCoverage(MovementKey Movement, DateTime Start, DateTime End, string Reason);
public record MovementDay(DateTime Date, int CoveredQuarters, int ObservedVolume, int? Volume,
    List<DateTime> PeakStarts, int? PeakVolume, double? PeakHourFactor, string[] Reasons)
{
    public List<double> PeakHourFactors { get; init; } = [];
}
public record MovementMonth(MovementKey Movement, DateTime Month, bool Shortened, int CompleteDays,
    DateTime? BusiestDay, DateTime? HighestHour, List<MovementDay> Days);

public static class MovementHistory
{
    private static readonly TimeZoneInfo Utah = TimeZoneInfo.FindSystemTimeZoneById("America/Denver");

    public static MovementDay Summarize(DateTime day, int[] quarters, int covered, IEnumerable<string> exclusions,
        bool[] verified = null)
    {
        var reasons = exclusions.Distinct().ToList();
        var local = DateTime.SpecifyKind(day, DateTimeKind.Unspecified);
        var clockChange = Utah.GetUtcOffset(local) != Utah.GetUtcOffset(local.AddDays(1));
        if (clockChange)
            reasons.Add("Clock change in controller local time");
        var total = quarters.Sum();
        var complete = covered == 96 && reasons.Count == 0;
        if (clockChange || quarters.Length != 96 || (!complete && verified?.Length != 96))
            return new(day, covered, total, null, [], null, null, reasons.ToArray());

        var ties = new List<DateTime>();
        int best = 0;
        var factors = new List<double>();
        for (var i = 0; i <= 92; i++)
        {
            if (verified != null && verified.AsSpan(i, 4).Contains(false)) continue;
            var hour = quarters[i..(i + 4)];
            var sum = hour.Sum();
            if (sum == 0 || sum < best) continue;
            if (sum > best)
            {
                best = sum;
                ties.Clear();
                factors.Clear();
            }
            factors.Add(TurningMovementCountsStatistics.Factor(sum, hour.Max()));
            ties.Add(day.AddMinutes(15 * i));
        }
        return new(day, covered, total, complete ? total : null, ties, best > 0 ? best : null,
            factors.Count > 0 ? factors[0] : null, reasons.ToArray()) { PeakHourFactors = factors };
    }

    public static MovementMonth Rank(MovementKey key, DateTime month, IEnumerable<MovementDay> days,
        DateTime start, DateTime end)
    {
        var ranked = days.OrderByDescending(d => d.Volume).ThenBy(d => d.Date).ToList();
        var highest = ranked.Where(d => d.Volume.HasValue && d.PeakVolume.HasValue)
            .OrderByDescending(d => d.PeakVolume).ThenBy(d => d.Date).FirstOrDefault();
        return new(key, month, start > month || end < month.AddMonths(1), ranked.Count(d => d.Volume.HasValue),
            ranked.FirstOrDefault(d => d.Volume > 0)?.Date, highest?.PeakStarts.First(), ranked);
    }
}
