using Utah.Udot.Atspm.Business.Common;
using Utah.Udot.Atspm.Data.Enums;

namespace Utah.Udot.Atspm.Business.TurningMovementCounts;

// Retain only the requested display bins and the native resolution needed for peak calculations.
public sealed class MovementSeries(TurningMovementCountsOptions options)
{
    private readonly Dictionary<(int? Lane, DateTime Bin), int> bins = [];
    private readonly Dictionary<DateTime, int> intervals = [];
    private readonly HashSet<DateTime> missingQuarters = [];
    private readonly Dictionary<int, int?> channels = [];
    private LaneTypes laneType;
    private int Resolution => options.CountSource == "DetectorAggregates" ? 15 : 1;

    public void MissingQuarter(DateTime start) => missingQuarters.Add(start);

    public void Add(DateTime time, LaneTypes type, MovementChannel channel, int count)
    {
        laneType = type;
        channels[channel.Number] = channel.Lane;
        var bin = (channel.Lane, Align(time, options.BinSize));
        bins[bin] = bins.GetValueOrDefault(bin) + count;
        var timestamp = Align(time, Resolution);
        intervals[timestamp] = intervals.GetValueOrDefault(timestamp) + count;
    }

    private DateTime Align(DateTime time, int minutes) =>
        time.AddTicks(-((time - options.Start).Ticks % TimeSpan.FromMinutes(minutes).Ticks));

    private IEnumerable<DateTime> Times(int step)
    {
        for (var t = options.Start; t < options.End; t = t.AddMinutes(step))
            if (options.IncludedDaysOfWeek.Contains((int)t.DayOfWeek)) yield return t;
    }

    public TurningMovementCountsLanesResult Chart(MovementKey key, List<Plan> plans, string description)
    {
        if (bins.Count == 0) return null;
        var factor = 60 / options.BinSize;
        var times = Times(options.BinSize).ToList();
        var lanes = bins.Keys.Select(k => k.Lane).Distinct().Order().Select(lane => new Lane
        {
            LaneNumber = lane,
            LaneType = laneType,
            DetectorCount = channels.Count(c => c.Value == lane),
            MovementType = key.MovementType,
            Volume = times.Select(t => new DataPointForInt(t, bins.GetValueOrDefault((lane, t)) * factor)).ToList()
        }).ToList();
        var totals = bins.GroupBy(b => b.Key.Bin).ToDictionary(g => g.Key, g => g.Sum(b => b.Value));
        // Log detail retains the legacy observed counts. A missing aggregate quarter cannot supply a PHF.
        var fine = Times(Resolution).Where(t => Resolution == 1 || (intervals.ContainsKey(t) && !missingQuarters.Contains(t)))
            .Select(t => new DataPointForInt(t, intervals.GetValueOrDefault(t))).ToList();
        var peak = TurningMovementCountsStatistics.Calculate(fine, options.Start, options.End, options.BinSize, Resolution);
        var total = totals.Values.Sum();
        var highest = bins.GroupBy(b => b.Key.Lane).Max(g => g.Sum(b => b.Value));
        var format = options.Start.Date == options.End.AddTicks(-1).Date ? "HH:mm" : "yyyy-MM-dd HH:mm";
        var label = peak.PeakHour is { } p ? $"{p.Key.ToString(format)} - {p.Key.AddHours(1).ToString(format)}" : null;
        return new(options.LocationIdentifier, description, options.Start, options.End, key.Direction, key.LaneType,
            key.MovementType, plans, lanes,
            times.Select(t => new DataPointForInt(t, totals.GetValueOrDefault(t) * factor)).ToList(),
            times.Select(t => new DataPointForInt(t, totals.GetValueOrDefault(t))).ToList(),
            total, label, peak.PeakHour?.Value, peak.PeakHourFactor,
            highest > 0 && lanes.All(l => l.LaneNumber.HasValue) ? total / (double)highest / lanes.Count : null)
        {
            DetectorCount = channels.Count, MinuteVolumes = fine
        };
    }
}
