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
using Utah.Udot.Atspm.Data.Enums;
using Utah.Udot.Atspm.Data.Models;
using Utah.Udot.Atspm.Data.Models.EventLogModels;
using Utah.Udot.Atspm.Data.Models.MeasureOptions;
using Utah.Udot.Atspm.Repositories.ConfigurationRepositories;
using Utah.Udot.Atspm.Repositories.EventLogRepositories;
using Utah.Udot.Atspm.ReportApi.ReportServices;
using static Utah.Udot.Atspm.Data.Enums.IndianaEnumerations;

namespace ReportApiTests;

public class LeftTurnGapReportServiceTests
{
    private const string LocationId = "101";
    private const int ProtectedPhase = 1;
    private const int PermissivePhase = 6;
    private static readonly DateTime Monday = new(2026, 4, 6);

    [Fact]
    public async Task PeakRows_UseTheirOwnSelectedTerminationsForTheProtectedPhase()
    {
        var options = CreateOptions();
        options.GetAMPMPeakPeriod = true;
        var rows = await Run(options,
            [.. GreenEnding(Monday.AddHours(6), PhaseGapOut),
             .. GreenEnding(Monday.AddHours(8), PhaseMaxOut),
             .. GreenEnding(Monday.AddHours(15), PhaseForceOff),
             .. GreenEnding(Monday.AddHours(9), PhaseGapOut),
             .. GreenEnding(Monday.AddHours(6), PhaseGapOut, PermissivePhase),
             .. GreenEnding(Monday.AddDays(1).AddHours(6), PhaseGapOut)]);

        Assert.Collection(rows,
            row =>
            {
                Assert.Equal("AM Peak", row.PeakPeriodDescription);
                Assert.Equal(50d, row.GapOutPercent);
                Assert.Equal(0.8d, row.VCRatio);
                Assert.True(row.GapDurationConsiderForStudy);
            },
            row =>
            {
                Assert.Equal("PM Peak", row.PeakPeriodDescription);
                Assert.Equal(0d, row.GapOutPercent);
            });
    }

    [Fact]
    public async Task CustomWindow_UsesExactTerminationTimesAndCountsEachGreenOnce()
    {
        var options = CreateOptions();
        options.StartMinute = 7;
        options.EndMinute = 7;
        var start = Monday.AddHours(8).AddMinutes(7);
        var end = start.AddHours(1);
        var row = Assert.Single(await Run(options,
            [.. GreenEnding(start.AddMinutes(-2), PhaseMaxOut),
             .. GreenEnding(start, PhaseGapOut),
             .. GreenEnding(end.AddSeconds(-40), PhaseMaxOut, endCode: PhaseBeginYellowChange),
             .. GreenEnding(end, PhaseGapOut)]));

        Assert.Equal(50d, row.GapOutPercent);
    }

    [Fact]
    public async Task MultipleReasonsAndEndEvents_StillCountAsOneOccurrence()
    {
        var start = Monday.AddHours(8);
        var row = Assert.Single(await Run(CreateOptions(),
            [Event(start, PhaseBeginGreen), Event(start.AddSeconds(5), PhaseMaxOut),
             Event(start.AddSeconds(10), PhaseGapOut), Event(start.AddSeconds(15), PhaseGreenTermination),
             Event(start.AddSeconds(16), PhaseBeginYellowChange)]));

        Assert.Equal(100d, row.GapOutPercent);
    }

    [Fact]
    public async Task UnknownOrIncompleteGreens_DoNotProduceARate()
    {
        var start = Monday.AddHours(8);
        var row = Assert.Single(await Run(CreateOptions(),
            [Event(start, PhaseGapOut), Event(start.AddSeconds(5), PhaseGreenTermination),
             Event(start.AddMinutes(1), PhaseBeginGreen), Event(start.AddMinutes(2), PhaseGreenTermination),
             Event(start.AddMinutes(3), PhaseBeginGreen), Event(start.AddMinutes(4), PhaseGapOut)]));

        Assert.Null(row.GapOutPercent);
        using var payload = JsonDocument.Parse(JsonSerializer.Serialize(row, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        Assert.False(payload.RootElement.TryGetProperty("gapOutPercent", out _));
    }

    [Theory]
    [InlineData(-2)]
    [InlineData(1)]
    public async Task GreenAlreadyActiveAtReportStart_UsesItsTerminationInsideTheRange(int reasonOffsetSeconds)
    {
        var options = CreateOptions();
        options.Get24HourPeriod = true;
        var start = options.Start;
        var row = Assert.Single(await Run(options,
            [.. GreenEnding(start.AddMinutes(-2), PhaseGapOut),
             Event(start.AddSeconds(-20), PhaseBeginGreen),
             Event(start.AddSeconds(reasonOffsetSeconds), PhaseGapOut),
             Event(start.AddSeconds(5), PhaseGreenTermination),
             .. GreenEnding(start.AddMinutes(2), PhaseMaxOut)]));

        Assert.Equal(50d, row.GapOutPercent);
    }

    [Fact]
    public async Task PhaseInactive_DiscardsAnIncompleteGreenBeforeTheNextTermination()
    {
        var start = Monday.AddHours(8);
        var row = Assert.Single(await Run(CreateOptions(),
            [Event(start, PhaseBeginGreen), Event(start.AddSeconds(5), PhaseGapOut),
             Event(start.AddSeconds(15), PhaseInactive), Event(start.AddMinutes(2), PhaseGreenTermination),
             .. GreenEnding(start.AddMinutes(3), PhaseForceOff)]));

        Assert.Equal(0d, row.GapOutPercent);
    }

    [Fact]
    public async Task KnownNonGapOut_SerializesNumericZero()
    {
        var row = Assert.Single(await Run(CreateOptions(), GreenEnding(Monday.AddHours(8), PhaseMaxOut)));

        using var payload = JsonDocument.Parse(JsonSerializer.Serialize(row, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        Assert.Equal(0d, payload.RootElement.GetProperty("gapOutPercent").GetDouble());
    }

    [Fact]
    public async Task PermissiveOnlyApproach_DoesNotUseAnotherApproachsProtectedPhase()
    {
        var options = CreateOptions();
        options.ApproachIds = [1, 2];
        var rows = await Run(options, GreenEnding(Monday.AddHours(8), PhaseGapOut, PermissivePhase), protectedPhase: 0);

        Assert.Collection(rows, row => Assert.Null(row.GapOutPercent), row => Assert.Equal(100d, row.GapOutPercent));
    }

    [Fact]
    public async Task FullDay_IncludesTerminationsThroughTheLastMinute()
    {
        var options = CreateOptions();
        options.Get24HourPeriod = true;
        var row = Assert.Single(await Run(options, GreenEnding(Monday.AddDays(1).AddSeconds(-5), PhaseGapOut)));

        Assert.Equal(100d, row.GapOutPercent);
    }

    [Fact]
    public async Task OvernightWindow_UsesTheWeekdayOfItsStart()
    {
        var options = CreateOptions();
        options.StartHour = 23;
        options.EndHour = 1;
        var row = Assert.Single(await Run(options,
            [.. GreenEnding(Monday.AddMinutes(15), PhaseMaxOut),
             .. GreenEnding(Monday.AddDays(1).AddMinutes(15), PhaseGapOut),
             .. GreenEnding(Monday.AddDays(1).AddHours(1), PhaseMaxOut)]));

        Assert.Equal(100d, row.GapOutPercent);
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

    private static IndianaEvent[] GreenEnding(
        DateTime end, IndianaEnumerations reason, int phase = ProtectedPhase, IndianaEnumerations endCode = PhaseGreenTermination) =>
        [Event(end.AddSeconds(-25), PhaseBeginGreen, phase),
         Event(end.AddSeconds(-5), reason, phase),
         Event(end, endCode, phase),
         Event(end, PhaseBeginYellowChange, phase)];

    private static IndianaEvent Event(DateTime timestamp, IndianaEnumerations code, int phase = ProtectedPhase) => new()
    {
        Timestamp = timestamp,
        EventCode = (short)code,
        EventParam = (short)phase
    };

    private static Task<IEnumerable<LeftTurnGapReportResult>> Run(
        LeftTurnGapReportOptions options,
        IndianaEvent[]? events = null,
        int protectedPhase = ProtectedPhase)
    {
        var location = new Location { LocationIdentifier = LocationId };
        location.Approaches.Add(new Approach
        {
            Id = 1,
            Location = location,
            ProtectedPhaseNumber = protectedPhase,
            PermissivePhaseNumber = PermissivePhase
        });
        location.Approaches.Add(new Approach { Id = 2, Location = location, ProtectedPhaseNumber = PermissivePhase });
        var locations = new Mock<ILocationRepository>(MockBehavior.Strict);
        locations.Setup(r => r.GetLatestVersionOfLocation(LocationId, options.Start)).Returns(location);
        var controller = new Mock<IEventLogRepository>(MockBehavior.Strict);
        if (options.GetGapReport)
        {
            var archiveStart = options.Start.AddDays(-1);
            var archives = (events ?? []).GroupBy(e => e.Timestamp.Date.AddHours(e.Timestamp.Hour))
                .Where(hour => hour.Key < options.End && hour.Key.AddHours(1) > archiveStart)
                .Select(hour => new CompressedEventLogs<IndianaEvent>
                {
                    LocationIdentifier = LocationId,
                    Start = hour.Key,
                    End = hour.Key.AddHours(1),
                    Data = hour.ToList()
                });
            controller.Setup(r => r.GetData<IndianaEvent>(LocationId, archiveStart, options.End))
                .Returns(archives.ToAsyncEnumerable());
        }

        var gapDuration = new Mock<LeftTurnGapDurationService>(MockBehavior.Strict, null, null, null, null, null, null);
        gapDuration.Setup(s => s.ExecuteAsync(It.IsAny<GapDurationOptions>(), null, default))
            .ReturnsAsync(new GapDurationResult { GapDurationPercent = 80, Demand = 80, Capacity = 100 });
        var volume = new Mock<LeftTurnVolumeService>(MockBehavior.Strict, null, null, null, null);
        volume.Setup(s => s.ExecuteAsync(It.IsAny<VolumeOptions>(), null, default)).ReturnsAsync(new VolumeResult());

        var service = new LeftTurnGapReportService(
            null!, locations.Object, null!, controller.Object, null!, null!, null!,
            null!, null!, gapDuration.Object, null!, null!, volume.Object, null!);
        return service.ExecuteAsync(options, null, default);
    }
}
