using System.ComponentModel.DataAnnotations;
using Utah.Udot.Atspm.Data.Enums;
using Utah.Udot.Atspm.Extensions;
using Utah.Udot.NetStandardToolkit.Extensions;

namespace Utah.Udot.Atspm.Business.TurningMovementCounts;

public record MovementChannel(int Number, int? Lane, TimeSpan Shift, Detector[] Detectors);
public record MovementMapping(LaneTypes LaneType, MovementChannel[] Channels, string Issue);
public record MovementVersion(DateTime Start, int Id, Dictionary<MovementKey, MovementMapping> Groups, string Issue);

public sealed class MovementConfiguration
{
    private readonly MovementVersion[] versions;
    public MovementKey[] Keys { get; }
    public TimeSpan Early { get; }
    public TimeSpan Late { get; }

    public MovementConfiguration(IEnumerable<Location> history, TurningMovementCountsOptions options)
    {
        versions = history.Where(l => l.LocationIdentifier == options.LocationIdentifier)
            .GroupBy(l => l.Start).OrderBy(g => g.Key)
            .Select(g => g.Count() > 1 ? new MovementVersion(g.Key, 0, [], "Ambiguous configuration")
                : Map(g.Single(), options)).ToArray();
        var relevant = Between(options.Start, options.End).SelectMany(v => v.Groups);
        Keys = relevant.Select(g => g.Key).Distinct().ToArray();
        var shifts = versions.SelectMany(v => v.Groups.Values).SelectMany(m => m.Channels)
            .Select(c => c.Shift).Append(TimeSpan.Zero).ToList();
        Early = shifts.Max();
        Late = -shifts.Min();
    }

    public MovementVersion At(DateTime time) => versions.LastOrDefault(v => v.Start <= time)
        ?? new MovementVersion(DateTime.MinValue, 0, [], "Missing configuration");

    public IEnumerable<MovementVersion> Between(DateTime start, DateTime end) =>
        versions.Where(v => v.Start > start && v.Start < end).Prepend(At(start));

    private static MovementVersion Map(Location location, TurningMovementCountsOptions options)
    {
        if (location.VersionAction == LocationVersionActions.Delete)
            return new(location.Start, location.Id, [], "Deleted configuration");

        var result = new Dictionary<MovementKey, MovementMapping>();
        var detectors = location.Approaches.SelectMany(a => a.GetDetectorsForMetricType(options.MetricTypeId)
            .Select(d => (Approach: a, Detector: d))).ToList();
        foreach (var group in detectors.GroupBy(x => (x.Approach.DirectionTypeId, x.Detector.LaneType,
            Movement: options.CombineThruRight && x.Detector.MovementType == MovementTypes.TR
                ? MovementTypes.T : x.Detector.MovementType)))
        {
            var movements = group.Select(x => x.Detector.MovementType).Distinct().ToArray();
            var key = new MovementKey(group.Key.DirectionTypeId.GetAttributeOfType<DisplayAttribute>().Name,
                group.Key.LaneType.GetAttributeOfType<DisplayAttribute>().Name,
                movements.Length > 1 ? "Thru + Thru-Right" : movements[0].GetAttributeOfType<DisplayAttribute>().Name);
            if (!Matches(options.Direction, key.Direction) || !Matches(options.LaneType, key.LaneType)
                || !Matches(options.MovementType, key.MovementType)) continue;

            string issue = null;
            var channels = new List<MovementChannel>();
            foreach (var duplicates in group.GroupBy(x => x.Detector.DetectorChannel))
            {
                if (duplicates.Any(x => x.Detector.ApproachId != x.Approach.Id))
                {
                    issue = "Detector belongs to another approach";
                    continue;
                }
                var rows = duplicates.Select(x => x.Detector).ToArray();
                var corrections = rows.Select(d => (Offset: d.GetOffset(), d.LatencyCorrection)).Distinct().ToList();
                if (corrections.Count != 1)
                {
                    issue = "Conflicting channel corrections";
                    continue;
                }
                if (detectors.Any(x => x.Detector.DetectorChannel == duplicates.Key && !rows.Contains(x.Detector)))
                    issue = "Conflicting movement assignments";
                var lanes = rows.Select(d => d.LaneNumber).Distinct().ToArray();
                var shift = TimeSpan.FromMilliseconds(corrections[0].Offset) -
                    TimeSpan.FromSeconds(corrections[0].LatencyCorrection);
                channels.Add(new(duplicates.Key, lanes.Length == 1 ? lanes[0] : null, shift, rows));
            }
            result[key] = new(group.Key.LaneType, channels.ToArray(), issue);
        }
        return new(location.Start, location.Id, result, null);
    }

    private static bool Matches(string filter, string value) =>
        string.IsNullOrEmpty(filter) || string.Equals(filter, value, StringComparison.OrdinalIgnoreCase);
}
