#region license
// Copyright 2026 Utah Department of Transportation
// for ApplicationTests - GreenTimeUtilizationServiceTests.cs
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

using System;
using System.Collections.Generic;
using System.Linq;
using Utah.Udot.Atspm.Business.Common;
using Utah.Udot.Atspm.Business.GreenTimeUtilization;
using Utah.Udot.Atspm.Data.Models;
using Utah.Udot.Atspm.Data.Models.EventLogModels;
using Utah.Udot.Atspm.Data.Models.MeasureOptions;
using Xunit;

namespace Utah.Udot.Atspm.ApplicationTests.BusinessTests.GreenTimeUtilizationTests
{
    [Trait("Category", "Unit")]
    [Trait("Feature", "ReportApi")]
    public class GreenTimeUtilizationServiceTests
    {
        private static readonly DateTime Start = new(2026, 12, 8, 7, 0, 0);
        private readonly GreenTimeUtilizationService service = new(new PlanService());

        [Theory]
        [InlineData(true)]
        [InlineData(false)]
        public void GetChartData_SharedPhasePreservesThroughGreenInEitherOrder(bool permissiveFirst)
        {
            var events = new List<IndianaEvent>
            {
                Green(1, 10), Green(2, 10), Yellow(1, 25), Yellow(2, 70)
            };
            var originalTimestamps = events.Select(e => e.Timestamp).ToArray();

            var first = GetChart(events, protectedPhase: permissiveFirst ? 1 : 2);
            var second = GetChart(events, protectedPhase: permissiveFirst ? 2 : 1);

            var permissive = permissiveFirst ? first : second;
            var through = permissiveFirst ? second : first;
            Assert.Equal(originalTimestamps, events.Select(e => e.Timestamp));
            Assert.Equal(45, Assert.Single(permissive.AverageSplits).Value);
            Assert.Equal(60, Assert.Single(through.AverageSplits).Value);
        }

        [Fact]
        public void GetChartData_PermissiveDetectionsAreRelativeToProtectedYellow()
        {
            var events = new List<IndianaEvent>
            {
                Green(1, 10), Green(2, 10), Yellow(1, 25), Yellow(2, 70)
            };

            var chart = GetChart(events, 1, 18, 25, 29);

            // The detection at 18 seconds occurred during protected green.
            Assert.Equal(new[] { 1d, 0d, 1d }, chart.Bins.Select(bin => bin.Value));
        }

        [Theory]
        [InlineData(70)]
        [InlineData(75)]
        public void GetChartData_FullyCoveredCycleCountsForBothAveragesWithoutDetections(int protectedYellow)
        {
            var events = new List<IndianaEvent>
            {
                Green(1, 10), Green(2, 10), Yellow(2, 70), Yellow(1, protectedYellow),
                Green(2, 110), Yellow(2, 170)
            };

            var chart = GetChart(events, 1, 70, 111);

            // One zero-duration cycle and one 60-second cycle with a single detection.
            Assert.Equal(30, Assert.Single(chart.AverageSplits).Value);
            Assert.Equal(0.5, Assert.Single(chart.Bins).Value);
        }

        [Fact]
        public void GetChartData_PermissiveOnlyApproachUsesFullGreen()
        {
            var events = new List<IndianaEvent> { Green(2, 10), Yellow(2, 70) };

            var chart = GetChart(events, protectedPhase: 0);

            Assert.Equal(60, Assert.Single(chart.AverageSplits).Value);
        }

        [Theory]
        [InlineData(5, 25)]
        [InlineData(10, null)]
        public void GetChartData_WithoutMatchingProtectedIntervalUsesFullGreen(int protectedStart, int? protectedEnd)
        {
            var events = new List<IndianaEvent>
            {
                Green(1, protectedStart), Green(2, 10), Yellow(2, 70)
            };
            if (protectedEnd.HasValue)
                events.Add(Yellow(1, protectedEnd.Value));

            var chart = GetChart(events, protectedPhase: 1);

            Assert.Equal(60, Assert.Single(chart.AverageSplits).Value);
        }

        [Fact]
        public void GetChartData_MissingProtectedYellowDoesNotUseYellowFromNextCycle()
        {
            var events = new List<IndianaEvent>
            {
                Green(1, 10), Green(2, 10), Yellow(2, 70),
                Green(1, 110), Green(2, 110), Yellow(1, 130), Yellow(2, 170)
            };

            var chart = GetChart(events, protectedPhase: 1);

            // Keep the first 60 seconds intact and subtract 20 seconds from the second cycle.
            Assert.Equal(50, Assert.Single(chart.AverageSplits).Value);
        }

        private GreenTimeUtilizationResult GetChart(List<IndianaEvent> events, int protectedPhase, params int[] detections)
        {
            var options = new GreenTimeUtilizationOptions
            {
                LocationIdentifier = "7105",
                Start = Start,
                End = Start.AddMinutes(15),
                XAxisBinSize = 15,
                YAxisBinSize = 2
            };
            var phase = new PhaseDetail
            {
                PhaseNumber = 2,
                IsPermissivePhase = protectedPhase != 2,
                Approach = new Approach
                {
                    Location = new Location { LocationIdentifier = options.LocationIdentifier },
                    ProtectedPhaseNumber = protectedPhase,
                    PermissivePhaseNumber = protectedPhase == 2 ? null : 2
                }
            };
            var detectorEvents = detections.Select(second => new IndianaEvent
            {
                EventCode = 82,
                Timestamp = Start.AddSeconds(second)
            }).ToList();
            var cycleEvents = events.Where(e => e.EventParam == phase.PhaseNumber).ToList();
            return service.GetChartData(phase, options, detectorEvents, cycleEvents, Array.Empty<Plan>(), events);
        }

        private static IndianaEvent Green(short phase, int second) =>
            new() { EventCode = 1, EventParam = phase, Timestamp = Start.AddSeconds(second) };

        private static IndianaEvent Yellow(short phase, int second) =>
            new() { EventCode = 8, EventParam = phase, Timestamp = Start.AddSeconds(second) };
    }
}
