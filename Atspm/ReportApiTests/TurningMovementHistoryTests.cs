using System.ComponentModel.DataAnnotations;
using Moq;
using Utah.Udot.Atspm.Business.Common;
using Utah.Udot.Atspm.Business.TurningMovementCounts;
using Utah.Udot.Atspm.Data.Enums;
using Utah.Udot.Atspm.Data.Models;
using Utah.Udot.Atspm.Data.Models.EventLogModels;
using Utah.Udot.Atspm.Data.Models.MeasureOptions;
using Utah.Udot.Atspm.Repositories.AggregationRepositories;
using Utah.Udot.Atspm.Repositories.ConfigurationRepositories;
using Utah.Udot.Atspm.Repositories.EventLogRepositories;
using Utah.Udot.Atspm.ReportApi.ReportServices;

namespace ReportApiTests;

[Trait("Category", "Integration")]
[Trait("Feature", "ReportApi")]
public class TurningMovementHistoryTests
{
    private static readonly DateTime Day = new(2025, 2, 1);
    private readonly Mock<IIndianaEventLogRepository> logs = new(MockBehavior.Strict);
    private readonly Mock<IDetectorEventCountAggregationRepository> counts = new(MockBehavior.Strict);
    private readonly List<Location> versions = [Version(Day, 1)];
    private readonly TurningMovementCountsOptions options = new()
    {
        LocationIdentifier = "X", Start = Day, End = Day.AddDays(1), BinSize = 15,
        CountSource = "DetectorAggregates", ReportView = "Monthly"
    };

    private static Location Version(DateTime start, int id)
    {
        var l = new Location { Id = id, LocationIdentifier = "X", Start = start, PrimaryName = "One", SecondaryName = "Two" };
        var a = new Approach { Id = id * 10, Location = l, DirectionTypeId = DirectionTypes.EB };
        a.Detectors = [new Detector
        {
            Id = id * 100, Approach = a, ApproachId = a.Id, DetectorChannel = 7, LaneNumber = 1,
            LaneType = LaneTypes.V, MovementType = MovementTypes.L,
            DetectionTypes = [new DetectionType { Id = DetectionTypes.LLC, MeasureTypes = [new MeasureType { Id = 5 }] }]
        }];
        l.Approaches = [a];
        return l;
    }

    private Task<TurningMovementCountsResult> Run()
    {
        var repo = new Mock<ILocationRepository>();
        repo.Setup(r => r.GetDetectorHistory("X")).Returns(versions);
        return new TurningMovementCountReportService(logs.Object, new TurningMovementCountsService(),
            repo.Object, new PlanService(), counts.Object).ExecuteAsync(options, null, default);
    }

    private static IEnumerable<DateTime> Quarters(DateTime day) =>
        Enumerable.Range(0, 96).Select(q => day.AddMinutes(q * 15));

    private List<DetectorEventCountAggregation> SetupCounts(DateTime day, int id, int value)
    {
        var rows = Quarters(day).Select(q => new DetectorEventCountAggregation
        {
            LocationIdentifier = "X", Start = q, End = q.AddMinutes(15),
            ApproachId = id * 10, DetectorPrimaryId = id * 100, EventCount = value
        }).ToList();
        counts.Setup(r => r.GetAggregationsBetweenDates("X", day, day.AddDays(1))).Returns(rows);
        return rows;
    }

    [Fact]
    public async Task PartialPeakUsesOnlyConsecutiveVerifiedQuartersAndCannotWinTheMonth()
    {
        options.End = Day.AddDays(2);
        SetupCounts(Day, 1, 1);
        var rows = SetupCounts(Day.AddDays(1), 1, 0);
        rows[0].EventCount = rows[2].EventCount = 100;
        foreach (var index in new[] { 8, 20 })
        {
            for (var j = 0; j < 4; j++) rows[index + j].EventCount = j + 1;
        }
        rows[22].EventCount = 2;
        rows[23].EventCount = 5;
        rows.RemoveAll(r => r.EventCount == 0);
        var month = Assert.Single((await Run()).Months);
        var partial = month.Days.Last();
        Assert.Null(partial.Volume);
        Assert.NotEmpty(partial.Reasons);
        Assert.Equal(10, partial.PeakVolume);
        Assert.Equal(0.62, partial.PeakHourFactor);
        Assert.Equal(new[] { 0.62, 0.50 }, partial.PeakHourFactors);
        Assert.Equal(new[] { Day.AddDays(1).AddHours(2), Day.AddDays(1).AddHours(5) }, partial.PeakStarts);
        Assert.Equal(Day, month.HighestHour);
        Assert.Equal(1, month.CompleteDays);
        rows.RemoveAll(r => r.Start == Day.AddDays(1).AddMinutes(135) || r.Start == Day.AddDays(1).AddMinutes(315));
        var unavailable = (await Run()).Months.Single().Days.Last();
        Assert.Empty(unavailable.PeakStarts);
        Assert.Null(unavailable.PeakVolume);
        Assert.Null(unavailable.PeakHourFactor);
    }

    [Fact]
    public async Task StoredZeroCompletesTheDayButAnAbsentRowExcludesIt()
    {
        var rows = SetupCounts(Day, 1, 1);
        rows[0].EventCount = 0;
        var day = (await Run()).Months.Single().Days.Single();
        Assert.Equal(95, day.Volume);
        Assert.Equal(96, day.CoveredQuarters);
        Assert.Empty(day.Reasons);
        rows.RemoveAt(0);
        var partial = (await Run()).Months.Single().Days.Single();
        Assert.Null(partial.Volume);
        Assert.Equal(95, partial.CoveredQuarters);
        Assert.Contains("Missing detector interval", partial.Reasons);
        logs.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task MatchedSourcesAgreeAndMonthlyReadsNeverFetchPlans()
    {
        SetupCounts(Day, 1, 1);
        var aggregate = Assert.Single((await Run()).Months);
        logs.VerifyNoOtherCalls();
        options.CountSource = "EventLogs";
        logs.Setup(r => r.GetEventsBetweenDates("X", Day, Day.AddDays(1))).Returns(Quarters(Day)
            .Select(q => new IndianaEvent { LocationIdentifier = "X", Timestamp = q, EventParam = 7, EventCode = 82 }).ToList());
        var raw = Assert.Single((await Run()).Months);
        Assert.Equal(96, raw.Days.Single().Volume);
        Assert.Equal(aggregate.Days.Single().Volume, raw.Days.Single().Volume);
        Assert.Equal(aggregate.HighestHour, raw.HighestHour);
        counts.Verify(r => r.GetAggregationsBetweenDates("X", Day, Day.AddDays(1)), Times.Once);
    }

    [Fact]
    public async Task MidnightVersionReusesChannelButRequiresBothNewIds()
    {
        versions.Add(Version(Day.AddDays(1), 2));
        options.End = Day.AddDays(2);
        SetupCounts(Day, 1, 1);
        var second = SetupCounts(Day.AddDays(1), 2, 2);
        var month = Assert.Single((await Run()).Months);
        Assert.Equal(192, month.Days.First().Volume);
        second[0].ApproachId = 10;
        month = Assert.Single((await Run()).Months);
        Assert.Equal(1, month.CompleteDays);
        Assert.Equal(95, month.Days.Last().CoveredQuarters);
        second[0].ApproachId = 20;
        second[0].DetectorPrimaryId = 100;
        Assert.Equal(1, (await Run()).Months.Single().CompleteDays);
    }

    [Fact]
    public async Task MiddayChangeDoesNotAcceptOldSnapshotOrInferCounts()
    {
        versions.Add(Version(Day.AddHours(12), 2));
        SetupCounts(Day, 1, 2);
        var day = (await Run()).Months.Single().Days.Single();
        Assert.Null(day.Volume);
        Assert.Equal(48, day.CoveredQuarters);
        Assert.Equal(96, day.ObservedVolume);
    }

    [Fact]
    public async Task UnmeasurableSharedMovementSkipsBulkReads()
    {
        versions[0].Approaches.Single().Detectors.Single().MovementType = MovementTypes.LTR;
        options.MovementType = "Left";
        Assert.Empty((await Run()).Months);
        counts.VerifyNoOtherCalls();
        logs.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task ConflictingDuplicateCorrectionsAreExcludedBeforeCounting()
    {
        var approach = versions[0].Approaches.Single();
        var other = Version(Day, 1).Approaches.Single().Detectors.Single();
        other.Id++;
        other.LatencyCorrection = 1;
        approach.Detectors.Add(other);
        Assert.Contains("Conflicting channel corrections", (await Run()).Months.Single().Days.Single().Reasons);
        counts.VerifyNoOtherCalls();
    }

    [Theory]
    [InlineData("EventLogs")]
    [InlineData("DetectorAggregates")]
    public async Task PresentQuartersWithNoHitsCountAsZero(string source)
    {
        options.CountSource = source;
        SetupCounts(Day, 1, 0);
        logs.Setup(r => r.GetEventsBetweenDates("X", Day, Day.AddDays(1))).Returns(Quarters(Day)
            .Select(q => new IndianaEvent { LocationIdentifier = "X", Timestamp = q, EventCode = 1 }).ToList());
        var day = (await Run()).Months.Single().Days.Single();
        Assert.Equal(0, day.Volume);
        Assert.Equal(96, day.CoveredQuarters);
        Assert.Null(day.PeakVolume);
        if (source == "DetectorAggregates") logs.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task LogChannelReassignedAtNoonUsesOnlyItsEffectiveMovement()
    {
        var afternoon = Version(Day.AddHours(12), 2);
        afternoon.Approaches.Single().Detectors.Single().MovementType = MovementTypes.R;
        versions.Add(afternoon);
        options.CountSource = "EventLogs";
        logs.Setup(r => r.GetEventsBetweenDates("X", Day, Day.AddDays(1))).Returns(Quarters(Day)
            .Select(q => new IndianaEvent { LocationIdentifier = "X", Timestamp = q, EventParam = 7, EventCode = 82 }).ToList());
        var results = (await Run()).Months;
        Assert.Equal(2, results.Count);
        Assert.All(results, m =>
        {
            var partial = Assert.Single(m.Days);
            Assert.Equal(48, partial.ObservedVolume);
            Assert.Null(partial.Volume);
            Assert.Equal(48, partial.CoveredQuarters);
        });
        counts.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task ADeletedVersionEndsThePreviousAssignment()
    {
        var deleted = Version(Day.AddDays(1), 2);
        deleted.VersionAction = LocationVersionActions.Delete;
        versions.Add(deleted);
        options.End = Day.AddDays(2);
        SetupCounts(Day, 1, 1);
        var month = (await Run()).Months.Single();
        Assert.Equal(1, month.CompleteDays);
        Assert.Contains("Deleted configuration", month.Days.Last().Reasons);
        counts.Verify(r => r.GetAggregationsBetweenDates("X", Day.AddDays(1), options.End), Times.Never);
    }

    [Fact]
    public async Task MissingOneOfTwoChannelsInvalidatesTheQuarterForDetailedPeaks()
    {
        var approach = versions[0].Approaches.Single();
        var second = Version(Day, 1).Approaches.Single().Detectors.Single();
        second.Id++;
        second.DetectorChannel++;
        approach.Detectors.Add(second);
        SetupCounts(Day, 1, 1);
        options.ReportView = "Detailed";
        var result = await Run();
        Assert.Null(result.PeakHour);
        Assert.Null(result.Charts.Single().PeakHourFactor);
        Assert.Equal(96, result.Charts.Single().TotalVolume);
        Assert.Equal(96, result.Coverage.Count);
    }

    [Fact]
    public async Task CorrectedMidnightHitBelongsToExactlyOneChunk()
    {
        options.ReportView = "Detailed";
        options.CountSource = "EventLogs";
        options.End = Day.AddDays(2);
        versions[0].Approaches.Single().Detectors.Single().LatencyCorrection = 1;
        var midnight = Day.AddDays(1);
        var hit = new IndianaEvent { LocationIdentifier = "X", Timestamp = midnight.AddMilliseconds(500), EventCode = 82, EventParam = 7 };
        logs.Setup(r => r.GetEventsBetweenDates("X", It.IsAny<DateTime>(), It.IsAny<DateTime>()))
            .Returns((string _, DateTime a, DateTime b) => hit.Timestamp >= a && hit.Timestamp <= b ? [hit] : new List<IndianaEvent>());
        var chart = (await Run()).Charts.Single();
        Assert.Equal(1, chart.TotalVolume);
        Assert.Equal(1, chart.TotalVolumes[95].Value);
        Assert.Equal(0, chart.TotalVolumes[96].Value);
        logs.Verify(r => r.GetEventsBetweenDates("X", Day, midnight.AddSeconds(1)), Times.Once);
        logs.Verify(r => r.GetEventsBetweenDates("X", Day.AddHours(-12), midnight.AddHours(12)), Times.Once);
    }

    [Fact]
    public async Task MissingQuarterCannotCompleteAnAggregateHour()
    {
        options.ReportView = "Detailed";
        var rows = SetupCounts(Day, 1, 1);
        rows.RemoveRange(3, 93);
        var result = await Run();
        Assert.Null(result.PeakHour);
        Assert.Null(result.PeakHourFactor);
        Assert.Equal(3, result.Charts.Single().TotalVolume);
        Assert.Equal(93, result.Coverage.Count);
    }

    [Fact]
    public async Task AggregateCoverageUsesOnlyDetectorRows()
    {
        SetupCounts(Day, 1, 3);
        var day = (await Run()).Months.Single().Days.Single();
        Assert.Equal(288, day.ObservedVolume);
        Assert.Equal(288, day.Volume);
        Assert.Empty(day.Reasons);
        logs.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task AggregateDuplicateChannelCountsOnceOnlyWhenCountsAgree()
    {
        var approach = versions[0].Approaches.Single();
        var duplicate = Version(Day, 1).Approaches.Single().Detectors.Single();
        duplicate.Id = 101;
        approach.Detectors.Add(duplicate);
        var rows = SetupCounts(Day, 1, 1);
        rows.AddRange(rows.ToList().Select(r => new DetectorEventCountAggregation
        {
            LocationIdentifier = "X", ApproachId = 10, DetectorPrimaryId = 101, Start = r.Start, End = r.End, EventCount = 1
        }));
        Assert.Equal(96, (await Run()).Months.Single().Days.Single().Volume);
        rows.Last().EventCount = 2;
        Assert.Null((await Run()).Months.Single().Days.Single().Volume);
    }

    [Fact]
    public async Task AggregateDetailUsesQuartersWithoutPlans()
    {
        options.ReportView = "Detailed";
        options.BinSize = 60;
        var rows = SetupCounts(Day, 1, 1);
        rows[0].EventCount = 3;
        var result = await Run();
        Assert.Equal(6, result.PeakHour!.Value.Value);
        Assert.Equal(0.5, result.PeakHourFactor);
        Assert.Equal(24, result.Table.Single().Volumes.Count);
        Assert.Contains("Plan overlay unavailable.", result.Warnings);
    }

    [Fact]
    public async Task DayFilterRetainsEmptyMonthsAndSkipsExcludedDates()
    {
        options.Start = Day.AddDays(-1);
        options.End = Day.AddDays(2);
        options.IncludedDaysOfWeek = [6];
        SetupCounts(Day, 1, 1);
        var result = await Run();
        Assert.Empty(result.Months.First().Days);
        Assert.Equal(Day, result.Months.Last().BusiestDay);
    }

    [Theory]
    [InlineData(5, 0)]
    [InlineData(15, 1)]
    public async Task RejectsUnsupportedAggregateRequests(int bin, int minutes)
    {
        options.BinSize = bin;
        options.Start = Day.AddMinutes(minutes);
        await Assert.ThrowsAsync<ValidationException>(() => Run());
    }
}
