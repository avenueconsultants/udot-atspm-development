#region license
// Copyright 2026 Utah Departement of Transportation
// for ApplicationTests - Utah.Udot.Atspm.Business.TransitSignalPriorityRequest.Tests/PriorityMinimumTests.cs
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

using System;
using System.Collections.Generic;
using Utah.Udot.Atspm.Business.Common;
using Utah.Udot.Atspm.Data.Models.EventLogModels;
using Utah.Udot.Atspm.Business.TransitSignalPriority;
using Utah.Udot.Atspm.Data.Models.MeasureOptions;
using Xunit;

namespace Utah.Udot.Atspm.Business.TransitSignalPriorityRequest.Tests
{
    [Trait("Category", "Unit")]
    [Trait("Feature", "ReportApi")]
    public class PriorityMinimumTests
    {
        [Fact]
        public void Plan7At7001_CapsBothReductionsBeforeCalculatingRingExtensions()
        {
            // Sparse windows produced zero percentiles despite nonzero phase minimums.
            var first = new TransitSignalPhase
            {
                PhaseNumber = 1, ProgrammedSplit = 15, MinTime = 11,
                IsForceOffsLessThan60TSPMax = true
            };
            var fifth = new TransitSignalPhase
            {
                PhaseNumber = 5, ProgrammedSplit = 15, MinTime = 10.7,
                IsForceOffsLessThan40TSPMax = true
            };
            var second = new TransitSignalPhase { PhaseNumber = 2, ProgrammedSplit = 39, MinTime = 9.6 };
            var sixth = new TransitSignalPhase { PhaseNumber = 6, ProgrammedSplit = 39, MinTime = 9.6 };
            var plan = new TransitSignalPriorityPlan { PlanNumber = 7, Phases = { first, second, fifth, sixth } };
            var parameters = new TransitSignalLoadParameters
            {
                LocationPhases = new LocationPhases { DesignatedPhases = new List<int> { 2, 6 } }
            };

            var recommendations = TransitSignalPriorityService.CalculateTransitSignalPriorityMax(
                (parameters, new List<TransitSignalPriorityPlan> { plan }));
            TransitSignalPriorityService.CalculateMaxExtension(recommendations);

            Assert.Equal("Force offs less than 60% — Limited by phase minimum", first.Notes);
            Assert.Equal("Force offs less than 40% — Limited by phase minimum", fifth.Notes);
            foreach (var phase in new[] { first, fifth })
            {
                Assert.Equal(4, phase.RecommendedTSPMax);
                Assert.Equal(4, phase.MaxReduction);
                Assert.Equal(11, phase.PriorityMin);
            }
            foreach (var phase in new[] { second, sixth })
            {
                Assert.Equal(4, phase.MaxExtension);
                Assert.Equal(43, phase.PriorityMax);
            }
        }

        [Theory]
        [InlineData(10.7, 0, 4)]
        [InlineData(11.0000001, 0, 4)]
        [InlineData(11.04, 0, 3)]
        [InlineData(11.1, 0, 3)]
        [InlineData(11, 13, 2)]
        [InlineData(15, 0, 0)]
        [InlineData(16, 0, 0)]
        public void ForceOffsUnder80_LimitsReductionToAvailableWholeSeconds(
            double minimum, double percentile85, int expected)
        {
            var phase = new TransitSignalPhase
            {
                PhaseNumber = 3, ProgrammedSplit = 15, MinTime = minimum,
                IsForceOffsLessThan80TSPMax = true, PercentileSplit85th = percentile85
            };
            var plan = new TransitSignalPriorityPlan { Phases = { phase } };

            TransitSignalPriorityService.CalculateTransitSignalPriorityMax(
                (new TransitSignalLoadParameters(), new List<TransitSignalPriorityPlan> { plan }));

            Assert.Equal(expected, phase.RecommendedTSPMax);
        }

        [Theory]
        [InlineData(15.04, 0, "Programmed split below minimum time, manually review")]
        [InlineData(16, 0, "Programmed split below minimum time, manually review")]
        [InlineData(15.0000001, 0, "Force offs less than 60% — Limited by phase minimum")]
        [InlineData(11, 13, "Force offs less than 60%")]
        [InlineData(11, 11, "Force offs less than 60%")]
        public void Notes_DistinguishInvalidSplitsFromCappedAndUnchangedRecommendations(
            double minimum, double median, string expectedNote)
        {
            var phase = new TransitSignalPhase
            {
                PhaseNumber = 1, ProgrammedSplit = 15, MinTime = minimum,
                IsForceOffsLessThan60TSPMax = true, PercentileSplit50th = median
            };
            var plan = new TransitSignalPriorityPlan { Phases = { phase } };

            TransitSignalPriorityService.CalculateTransitSignalPriorityMax(
                (new TransitSignalLoadParameters(), new List<TransitSignalPriorityPlan> { plan }));

            Assert.Equal(expectedNote, phase.Notes);
            Assert.Equal(median == 0 ? 0 : 15 - median, phase.RecommendedTSPMax);
        }
    }

    [Trait("Category", "Integration")]
    [Trait("Feature", "ReportApi")]
    public class PlanPriorityMinimumTests
    {
        [Fact]
        public void PlanWithoutFreeTiming_PreservesFractionalMinimumThroughRecommendation()
        {
            var start = new DateTime(2026, 12, 7, 9, 0, 0);
            var end = start.AddMinutes(5);
            var location = new LocationPhases { LocationIdentifier = "7001" };
            var service = new TransitSignalPriorityService(null, new PlanService(), null, null);
            var cycle = new TransitSignalPriorityCycle
            {
                PhaseNumber = 1, GreenEvent = start, MinGreen = start.AddSeconds(5),
                YellowEvent = start.AddSeconds(8), RedEvent = start.AddSeconds(11.5),
                EndRedClearanceEvent = start.AddMilliseconds(14040), TerminationEvent = 4
            };
            var split = new IndianaEvent { Timestamp = start, EventCode = 134, EventParam = 15 };

            var plans = service.GetTransitSignalPriorityPlans(start, end, location,
                new[] { new Plan("7", start, end) }, new[] { split },
                new List<TransitSignalPriorityCycle> { cycle });
            TransitSignalPriorityService.CalculateTransitSignalPriorityMax(
                (new TransitSignalLoadParameters { LocationPhases = location }, plans));

            var phase = Assert.Single(Assert.Single(plans).Phases);
            Assert.Equal(11.04, phase.MinTime, 6);
            Assert.Equal(3, phase.RecommendedTSPMax);
        }
    }
}
