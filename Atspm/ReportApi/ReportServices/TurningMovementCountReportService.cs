#region license
// Copyright 2026 Utah Departement of Transportation
// for ReportApi - Utah.Udot.Atspm.ReportApi.ReportServices/TurningMovementCountReportService.cs
// 
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
// 
// http://www.apache.org/licenses/LICENSE-2.
// 
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
#endregion

using System.ComponentModel.DataAnnotations;
using Utah.Udot.Atspm.Business.TurningMovementCounts;
using Utah.Udot.Atspm.Data.Models.EventLogModels;

namespace Utah.Udot.Atspm.ReportApi.ReportServices;

public class TurningMovementCountReportService(
    IIndianaEventLogRepository logs,
    TurningMovementCountsService calculator,
    ILocationRepository locations,
    PlanService planService,
    IDetectorEventCountAggregationRepository detectorCounts = null)
    : ReportServiceBase<TurningMovementCountsOptions, TurningMovementCountsResult>
{
    public override async Task<TurningMovementCountsResult> ExecuteAsync(TurningMovementCountsOptions parameter,
        IProgress<int> progress = null, CancellationToken cancelToken = default)
    {
        Validator.ValidateObject(parameter, new ValidationContext(parameter), true);
        cancelToken.ThrowIfCancellationRequested();
        var id = parameter.LocationIdentifier;
        var aggregates = parameter.CountSource == "DetectorAggregates";
        var monthly = parameter.ReportView == "Monthly";
        var result = new TurningMovementCountsResult
        {
            Charts = [], Table = [], ExecutedOptions = parameter,
            TimingBasis = aggregates ? "Stored controller time without corrections" : "Controller time corrected for offset and latency"
        };
        var history = locations.GetDetectorHistory(id);
        history ??= locations.GetLatestVersionOfLocation(id, parameter.Start) is { } single ? [single] : [];
        var mapping = new MovementConfiguration(history, parameter);
        if (mapping.Keys.Length == 0)
        {
            result.Warnings.Add("No separately measurable match. Check historical lane assignments and shared movements.");
            return result;
        }

        if (aggregates)
        {
            result.Warnings.Add("Stored zeros count, including zeros generated during controller gaps. Missing detector entries are excluded.");
            result.Warnings.Add("Stored-time counts can differ from corrected logs at interval boundaries.");
        }

        var days = mapping.Keys.ToDictionary(k => k, _ => new List<MovementDay>());
        var details = mapping.Keys.ToDictionary(k => k, _ => new MovementSeries(parameter));
        var plans = new List<Plan>();
        var observed = false;
        var firstVersion = mapping.Between(parameter.Start, parameter.End).First(v => v.Groups.Count > 0);
        for (var date = parameter.Start.Date; date < parameter.End; date = date.AddDays(1))
        {
            cancelToken.ThrowIfCancellationRequested();
            if (!parameter.IncludedDaysOfWeek.Contains((int)date.DayOfWeek)) continue;
            var start = date < parameter.Start ? parameter.Start : date;
            var end = date.AddDays(1) > parameter.End ? parameter.End : date.AddDays(1);
            var readable = mapping.Between(start, end).Any(v => v.Groups.Values.Any(m => m.Issue == null));
            var input = new DayInput();
            if (readable)
            {
                if (aggregates)
                {
                    var rows = detectorCounts.GetAggregationsBetweenDates(id, start, end);
                    input.IndexAggregates(rows.Where(r => r.LocationIdentifier == id));
                }
                else
                {
                    var events = logs.GetEventsBetweenDates(id, start - mapping.Early, end + mapping.Late);
                    input.IndexLogs(events.Where(e => e.LocationIdentifier == id), mapping, start, end, cancelToken);
                }
                if (!monthly)
                    plans.AddRange(await ReadPlans(result, start, end, cancelToken));
            }
            foreach (var key in mapping.Keys)
            {
                cancelToken.ThrowIfCancellationRequested();
                var day = EvaluateDay(key, date, start, end, mapping, input, monthly ? null : details[key], result);
                observed |= day.ObservedVolume > 0 || day.CoveredQuarters > 0 || (!aggregates && input.Activity.Count > 0);
                if (monthly) days[key].Add(day);
            }
            progress?.Report((int)(100 * (end - parameter.Start).TotalSeconds / (parameter.End - parameter.Start).TotalSeconds));
        }
        if (monthly)
        {
            foreach (var (key, values) in days)
                for (var month = new DateTime(parameter.Start.Year, parameter.Start.Month, 1); month < parameter.End; month = month.AddMonths(1))
                    result.Months.Add(MovementHistory.Rank(key, month,
                        values.Where(d => d.Date.Year == month.Year && d.Date.Month == month.Month), parameter.Start, parameter.End));
        }
        else if (observed)
        {
            calculator.BuildDetail(result, details, plans, history.First(l => l.Id == firstVersion.Id).LocationDescription());
            if (aggregates && result.Coverage.Any(c => c.Reason.Contains("Missing detector interval")))
                Warn(result, "Missing aggregate quarters are excluded from peak and peak hour factor calculations.");
        }
        if (!observed) Warn(result, "No counts available for the selected scope.");
        return result;
    }

    private async Task<IReadOnlyList<Plan>> ReadPlans(TurningMovementCountsResult result, DateTime start,
        DateTime end, CancellationToken token)
    {
        var id = result.ExecutedOptions.LocationIdentifier;
        token.ThrowIfCancellationRequested();
        if (result.ExecutedOptions.CountSource == "DetectorAggregates")
        {
            try
            {
                var stored = await planService.GetPlansAsync(id, start, end, token);
                if (stored.Any(p => p.PlanNumber != "0")) return stored;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                Warn(result, "Stored plan lookup unavailable.");
            }
        }
        try
        {
            // Plan events are optional and are never fed to either count reader.
            var before = start.AddHours(-12);
            var after = end.AddHours(12);
            var context = logs.GetEventsBetweenDates(id, before, after)
                .Where(e => e.EventCode == 131 && e.Timestamp >= before && e.Timestamp < after)
                .GetPlanEvents(before, after).ToList();
            if (context.Count > 0) return planService.GetBasicPlans(start, end, id, context);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            Warn(result, "Plan event lookup failed.");
        }
        Warn(result, "Plan overlay unavailable.");
        return [];
    }

    private static void Warn(TurningMovementCountsResult result, string message)
    {
        if (!result.Warnings.Contains(message)) result.Warnings.Add(message);
    }

    private static DateTime Quarter(DateTime time) => time.Date.AddMinutes((time.Hour * 4 + time.Minute / 15) * 15);

    private sealed class DayInput
    {
        public HashSet<DateTime> Activity { get; } = [];
        public Dictionary<(DateTime Quarter, int Channel), List<DateTime>> Hits { get; } = [];
        public HashSet<(DateTime Quarter, int Channel)> Crossings { get; } = [];
        private ILookup<(DateTime, int, int), DetectorEventCountAggregation> rows;

        public void IndexAggregates(IEnumerable<DetectorEventCountAggregation> source) =>
            rows = source.ToLookup(r => (Quarter(r.Start), r.ApproachId, r.DetectorPrimaryId));

        public int? Count(DateTime time, MovementChannel channel)
        {
            int? count = null;
            foreach (var detector in channel.Detectors)
            {
                var matches = rows[(time, detector.ApproachId, detector.Id)].ToList();
                if (matches.Count != 1 || matches[0].Start != time || matches[0].End != time.AddMinutes(15) || matches[0].EventCount < 0)
                    return null;
                if (count.HasValue && count != matches[0].EventCount) return null;
                count = matches[0].EventCount;
            }
            return count;
        }

        public void IndexLogs(IEnumerable<IndianaEvent> events, MovementConfiguration mapping, DateTime start,
            DateTime end, CancellationToken token)
        {
            var assignments = mapping.Between(start - mapping.Early, end + mapping.Late)
                .SelectMany(v => v.Groups.Where(g => g.Value.Issue == null)
                    .SelectMany(g => g.Value.Channels.Select(c => (v.Start, g.Key, Channel: c))))
                .ToLookup(x => (x.Start, x.Channel.Number));
            foreach (var e in events)
            {
                token.ThrowIfCancellationRequested();
                if (e.Timestamp >= start && e.Timestamp < end) Activity.Add(Quarter(e.Timestamp));
                if (e.EventCode != 82) continue;
                var raw = mapping.At(e.Timestamp);
                foreach (var assignment in assignments[(raw.Start, e.EventParam)])
                {
                    var corrected = e.Timestamp + assignment.Channel.Shift;
                    if (corrected < start || corrected >= end) continue;
                    var target = mapping.At(corrected);
                    var index = (Quarter(corrected), assignment.Channel.Number);
                    if (target.Start != raw.Start && (!target.Groups.TryGetValue(assignment.Key, out var next)
                        || !next.Channels.Any(c => c.Number == assignment.Channel.Number && c.Lane == assignment.Channel.Lane
                            && c.Shift == assignment.Channel.Shift)))
                    {
                        Crossings.Add(index);
                        continue;
                    }
                    if (!Hits.TryGetValue(index, out var list)) Hits[index] = list = [];
                    list.Add(corrected);
                }
            }
        }
    }

    private static MovementDay EvaluateDay(MovementKey key, DateTime date, DateTime start, DateTime end,
        MovementConfiguration mapping, DayInput input, MovementSeries detail,
        TurningMovementCountsResult result)
    {
        var options = result.ExecutedOptions;
        var aggregates = options.CountSource == "DetectorAggregates";
        var quarters = new int[96];
        var verified = new bool[96];
        var covered = 0;
        var reasons = new HashSet<string>();
        if (start != date || end != date.AddDays(1)) reasons.Add("Partial day");
        var midnight = mapping.At(date).Groups.GetValueOrDefault(key);
        for (var q = Quarter(start); q < end; q = q.AddMinutes(15))
        {
            var from = q < start ? start : q;
            var until = q.AddMinutes(15) > end ? end : q.AddMinutes(15);
            var issues = new HashSet<string>();
            if (from != q || until != q.AddMinutes(15)) issues.Add("Partial quarter");
            var versions = mapping.Between(from, until).ToArray();
            if (aggregates && versions.Length > 1)
            {
                issues.Add("Configuration changed inside quarter");
                versions = [];
            }
            for (int i = 0; i < versions.Length; i++)
            {
                var v = versions[i];
                var a = i == 0 ? from : v.Start;
                var b = i + 1 == versions.Length ? until : versions[i + 1].Start;
                var group = v.Groups.GetValueOrDefault(key);
                if (group == null || group.Issue != null)
                {
                    issues.Add(v.Issue ?? group?.Issue ?? "Movement unavailable in this configuration");
                    continue;
                }
                if (aggregates && v.Start > date && !SameMapping(midnight, group))
                    issues.Add("Detector mapping changed after midnight");
                foreach (var channel in group.Channels)
                {
                    int? count;
                    if (aggregates)
                    {
                        count = input.Count(q, channel);
                        if (count.HasValue) detail?.Add(q, group.LaneType, channel, count.Value);
                        else detail?.MissingQuarter(q);
                    }
                    else
                    {
                        var index = (q, channel.Number);
                        if (input.Crossings.Contains(index)) issues.Add("Correction crossed a channel reassignment");
                        var hits = input.Hits.GetValueOrDefault(index)?.Where(t => t >= a && t < b).ToList() ?? [];
                        count = hits.Count;
                        detail?.Add(a, group.LaneType, channel, 0);
                        foreach (var hit in hits) detail?.Add(hit, group.LaneType, channel, 1);
                    }
                    quarters[(int)(q - date).TotalMinutes / 15] += count ?? 0;
                    if (!count.HasValue) issues.Add("Missing detector interval");
                    else if (!aggregates && count == 0 && !input.Activity.Contains(q))
                        issues.Add("Missing event log interval");
                }
            }
            if (issues.Count == 0)
            {
                verified[(int)(q - date).TotalMinutes / 15] = true;
                covered++;
            }
            else
            {
                reasons.UnionWith(issues);
                if (detail != null) result.Coverage.Add(new(key, from, until, string.Join(", ", issues)));
            }
        }
        return MovementHistory.Summarize(date, quarters, covered, reasons, verified);
    }

    private static bool SameMapping(MovementMapping first, MovementMapping second)
    {
        static IEnumerable<(int, int, int)> Ids(MovementMapping group) =>
            group.Channels.SelectMany(c => c.Detectors.Select(d => (d.ApproachId, d.Id, c.Number)));
        return first != null && Ids(first).ToHashSet().SetEquals(Ids(second));
    }
}
