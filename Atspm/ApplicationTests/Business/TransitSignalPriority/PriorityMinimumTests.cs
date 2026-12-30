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

using System.Collections.Generic;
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
    }
}
