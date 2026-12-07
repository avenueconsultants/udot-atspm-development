#region license
// Copyright 2026 Utah Departement of Transportation
// for ReportApiTests - ReportApiTests/LeftTurnGapReportServiceTests.cs
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
// http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
#endregion

using System.Text.Json;
using Moq;
using Utah.Udot.Atspm.Business.LeftTurnGapReport;
using Utah.Udot.Atspm.Data.Models;
using Utah.Udot.Atspm.Data.Models.MeasureOptions;
using Utah.Udot.Atspm.Repositories.AggregationRepositories;
using Utah.Udot.Atspm.Repositories.ConfigurationRepositories;
using Utah.Udot.Atspm.ReportApi.ReportServices;

namespace ReportApiTests;

public class LeftTurnGapReportServiceTests
{
    private const string LocationId = "101";
    private const int ProtectedPhase = 1;
    private const int PermissivePhase = 6;
    private static readonly DateTime Monday = new(2026, 4, 6);

    [Fact]
    public async Task PeakRows_UseTheirOwnSelectedBucketsForTheProtectedPhase()
    {
        var options = CreateOptions();
        options.GetAMPMPeakPeriod = true;
        var rows = await Run(options,
            Bucket(Monday.AddHours(6), ProtectedPhase, 2, 1),
            Bucket(Monday.AddHours(6), ProtectedPhase, 2, 1),
            Bucket(Monday.AddHours(8), ProtectedPhase, 8, 2),
            Bucket(Monday.AddHours(15), ProtectedPhase, 5, 1),
            Bucket(Monday.AddHours(9), ProtectedPhase, 10, 9),
            Bucket(Monday.AddHours(6), PermissivePhase, 10, 9),
            Bucket(Monday.AddDays(1).AddHours(6), ProtectedPhase, 10, 9));

        Assert.Collection(rows,
            row =>
            {
                Assert.Equal("AM Peak", row.PeakPeriodDescription);
                Assert.Equal(30d, row.GapOutPercent);
                Assert.Equal(0.8d, row.VCRatio);
                Assert.True(row.GapDurationConsiderForStudy);
            },
            row =>
            {
                Assert.Equal("PM Peak", row.PeakPeriodDescription);
                Assert.Equal(20d, row.GapOutPercent);
            });
    }

    [Theory]
    [InlineData(10, 0, 0d)]
    [InlineData(10, null, null)]
    [InlineData(null, 3, null)]
    [InlineData(0, 0, null)]
    public async Task CustomWindow_DistinguishesZeroFromAnUnavailableRate(int? cycles, int? gapOuts, double? expected)
    {
        var row = Assert.Single(await Run(CreateOptions(), Bucket(Monday.AddHours(8), ProtectedPhase, cycles, gapOuts)));

        Assert.Equal(expected, row.GapOutPercent);
        using var payload = JsonDocument.Parse(JsonSerializer.Serialize(row, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        var field = payload.RootElement.GetProperty("gapOutPercent");
        if (expected.HasValue)
            Assert.Equal(expected.Value, field.GetDouble());
        else
            Assert.Equal(JsonValueKind.Null, field.ValueKind);
    }

    [Fact]
    public async Task FullDay_IncludesTheBucketEndingAtMidnight()
    {
        var options = CreateOptions();
        options.Get24HourPeriod = true;
        var row = Assert.Single(await Run(options, Bucket(Monday.AddHours(23).AddMinutes(45), ProtectedPhase, 10, 3)));

        Assert.Equal(30d, row.GapOutPercent);
    }

    [Fact]
    public async Task GapReportNotRequested_LeavesTheRateUnavailable()
    {
        var options = CreateOptions();
        options.GetGapReport = false;
        var row = Assert.Single(await Run(options));

        Assert.Null(row.GapOutPercent);
    }

    private static LeftTurnGapReportOptions CreateOptions() => new()
    {
        LocationIdentifier = LocationId,
        Start = Monday,
        End = Monday.AddDays(2),
        ApproachIds = [1],
        DaysOfWeek = [(int)DayOfWeek.Monday],
        StartHour = 8,
        StartMinute = 0,
        EndHour = 9,
        EndMinute = 0,
        GetGapReport = true,
        AcceptableGapPercentage = 50
    };

    private static (PhaseCycleAggregation? Cycle, PhaseTerminationAggregation? Termination) Bucket(
        DateTime start, int phase, int? cycles, int? gapOuts)
    {
        var end = start.AddMinutes(15);
        return (
            cycles.HasValue ? new PhaseCycleAggregation
            {
                PhaseNumber = phase,
                Start = start,
                End = end,
                TotalGreenToGreenCycles = cycles.Value
            } : null,
            gapOuts.HasValue ? new PhaseTerminationAggregation
            {
                PhaseNumber = phase,
                Start = start,
                End = end,
                GapOuts = gapOuts.Value
            } : null);
    }

    private static Task<IEnumerable<LeftTurnGapReportResult>> Run(
        LeftTurnGapReportOptions options,
        params (PhaseCycleAggregation? Cycle, PhaseTerminationAggregation? Termination)[] buckets)
    {
        var location = new Location { LocationIdentifier = LocationId };
        location.Approaches.Add(new Approach
        {
            Id = 1,
            Location = location,
            ProtectedPhaseNumber = ProtectedPhase,
            PermissivePhaseNumber = PermissivePhase
        });
        var locations = new Mock<ILocationRepository>(MockBehavior.Strict);
        locations.Setup(r => r.GetLatestVersionOfLocation(LocationId, options.Start)).Returns(location);
        var cycles = new Mock<IPhaseCycleAggregationRepository>(MockBehavior.Strict);
        var terminations = new Mock<IPhaseTerminationAggregationRepository>(MockBehavior.Strict);
        if (options.GetGapReport)
        {
            cycles.Setup(r => r.GetAggregationsBetweenDates(LocationId, options.Start, options.End))
                .Returns(buckets.Select(b => b.Cycle).OfType<PhaseCycleAggregation>().ToArray());
            terminations.Setup(r => r.GetAggregationsBetweenDates(LocationId, options.Start, options.End))
                .Returns(buckets.Select(b => b.Termination).OfType<PhaseTerminationAggregation>().ToArray());
        }

        var gapDuration = new Mock<LeftTurnGapDurationService>(MockBehavior.Strict, null, null, null, null, null, null);
        gapDuration.Setup(s => s.ExecuteAsync(It.IsAny<GapDurationOptions>(), null, default))
            .ReturnsAsync(new GapDurationResult { GapDurationPercent = 80, Demand = 80, Capacity = 100 });
        var volume = new Mock<LeftTurnVolumeService>(MockBehavior.Strict, null, null, null, null);
        volume.Setup(s => s.ExecuteAsync(It.IsAny<VolumeOptions>(), null, default)).ReturnsAsync(new VolumeResult());

        var service = new LeftTurnGapReportService(
            null!, locations.Object, null!, cycles.Object, terminations.Object, null!, null!, null!,
            null!, null!, gapDuration.Object, null!, null!, volume.Object, null!);
        return service.ExecuteAsync(options, null, default);
    }
}
