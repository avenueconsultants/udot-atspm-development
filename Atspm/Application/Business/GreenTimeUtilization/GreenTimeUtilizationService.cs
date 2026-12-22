#region license
// Copyright 2026 Utah Departement of Transportation
// for Application - Utah.Udot.Atspm.Business.GreenTimeUtilization/GreenTimeUtilizationService.cs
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

using Utah.Udot.Atspm.Business.Common;
using Utah.Udot.Atspm.Data.Models.EventLogModels;
using Utah.Udot.Atspm.TempExtensions;

namespace Utah.Udot.Atspm.Business.GreenTimeUtilization
{
    public class GreenTimeUtilizationService
    {
        //define ECs
        private readonly PlanService planService;

        public GreenTimeUtilizationService(
            PlanService planService)
        {
            this.planService = planService;
        }

        public GreenTimeUtilizationResult GetChartData(
            PhaseDetail phaseDetail,
            GreenTimeUtilizationOptions options,
            List<IndianaEvent> detectorEvents, //DetectorType 4
            List<IndianaEvent> cycleEvents, //PHASE_BEGIN_GREEN, PHASE_BEGIN_YELLOW
            IReadOnlyList<Plan> planData,
            List<IndianaEvent> controllerEventLogs
            ) // the plans/splits input is still TBD
        {
            var protectedPhaseNumber = phaseDetail.Approach.ProtectedPhaseNumber;
            var isPermissivePhase = phaseDetail.PhaseNumber != protectedPhaseNumber;
            IReadOnlyList<IndianaEvent> protectedEvents = Array.Empty<IndianaEvent>();
            if (isPermissivePhase && protectedPhaseNumber > 0 && phaseDetail.PhaseNumber > 0)
            {
                protectedEvents = controllerEventLogs.GetEventsByEventCodes(
                    options.Start, options.End.AddMinutes(options.XAxisBinSize), new short[] { 1, 8 }, protectedPhaseNumber);
            }

            var bins = new List<BarStack>();
            var averageSplits = new List<DataPointForDouble>();
            int xAxisBinNumber = 0;
            //loop for each Agg bin
            for (var StartBinTime = options.Start; StartBinTime < options.End; StartBinTime = StartBinTime.AddMinutes(options.XAxisBinSize), xAxisBinNumber++)
            {
                DateTime endAggTime = StartBinTime.AddMinutes(options.XAxisBinSize) <= options.End ? StartBinTime.AddMinutes(options.XAxisBinSize) : options.End; //make the enddate the end of the bin or the end of the ananlysis period, whichever is sooner
                List<double> greenDurationList = new List<double>();
                List<int> BinValueList = new List<int>(new int[99]);

                //determine timestamps of the first timeStamp and last yellow
                var firstGreen = cycleEvents.Where(x => x.Timestamp > StartBinTime && x.EventCode == 1).OrderBy(x => x.Timestamp).FirstOrDefault();
                if (firstGreen is null || firstGreen.Timestamp > endAggTime)
                {
                    continue; //skip this agg and go to the next if there is no timeStamp at all or if there isw no timeStamp in the agg period
                }
                var lastGreen = cycleEvents.Where(x => x.Timestamp < endAggTime && x.EventCode == 1).OrderByDescending(x => x.Timestamp).FirstOrDefault();
                var lastYellow = cycleEvents.Where(x => x.Timestamp > lastGreen.Timestamp && x.EventCode == 8).OrderBy(x => x.Timestamp).FirstOrDefault();
                if (lastGreen is null || lastYellow is null)
                {
                    continue; //skip this agg and go to the next if there is no timeStamp at all or if there isw no timeStamp in the agg period
                }

                //get the event lists for the agg bin

                var aggDetections = detectorEvents
                    .Where(x => x.Timestamp >= firstGreen.Timestamp &&
                                x.Timestamp <= lastYellow.Timestamp)
                    .OrderBy(x => x.Timestamp);
                var greenList = cycleEvents
                        .Where(x => x.EventCode == 1 &&
                                    x.Timestamp >= firstGreen.Timestamp &&
                                    x.Timestamp <= lastGreen.Timestamp)
                        .OrderBy(x => x.Timestamp);
                var yellowList = cycleEvents
                    .Where(x => x.EventCode == 8 &&
                                x.Timestamp >= firstGreen.Timestamp &&
                                x.Timestamp <= lastYellow.Timestamp)
                    .OrderBy(x => x.Timestamp);

                foreach (var green in greenList)
                {
                    var yellow = yellowList.FirstOrDefault(x => x.Timestamp >= green.Timestamp);
                    if (yellow == null)
                        continue;

                    var effectiveGreenStart = GetEffectiveGreenStart(green.Timestamp, yellow.Timestamp, protectedEvents);
                    var greenDuration = yellow.Timestamp - effectiveGreenStart;
                    greenDurationList.Add(greenDuration.TotalSeconds);

                    // A fully covered cycle contributes zero seconds and no detections to the averages.
                    if (greenDuration == TimeSpan.Zero)
                        continue;

                    var greenDetections = aggDetections
                        .Where(x => x.Timestamp >= effectiveGreenStart && x.Timestamp <= yellow.Timestamp);
                    foreach (var detection in greenDetections)
                    {
                        TimeSpan timeSinceGreenStart = detection.Timestamp - effectiveGreenStart;
                        var yAxisBinNumber = (int)(timeSinceGreenStart.TotalSeconds / options.YAxisBinSize);
                        if (BinValueList.Count <= yAxisBinNumber)
                        {
                            int howMany = yAxisBinNumber - BinValueList.Count + 1;  //check the numbering on this, might need to add 1, etc)
                            for (int i = 1; i <= howMany; i++)
                            {
                                BinValueList.Add(0); //add a new value of 0 -- not sure if this is the right statement yet
                            }
                        }
                        BinValueList[yAxisBinNumber] = BinValueList[yAxisBinNumber] + 1;

                    }
                }

                createStack(bins, BinValueList, greenDurationList.Count, xAxisBinNumber);
                averageSplits.Add(new DataPointForDouble(StartBinTime, greenDurationList.Average()));
            }

            //get plans
            var plans = planService.GetSplitMonitorPlans(options.Start, options.End, options.LocationIdentifier, planData);
            var durYellowRed = GetYellowRedTimeSeconds(options, phaseDetail.PhaseNumber, cycleEvents);
            var programmedSplits = new List<ProgrammedSplit>();
            foreach (Plan analysisplan in plans)
            {
                var splitTime = GetProgrammedSplitTime(phaseDetail.PhaseNumber, analysisplan.Start, analysisplan.End.AddMinutes(-1), controllerEventLogs);
                programmedSplits.Add(new ProgrammedSplit(analysisplan, options.Start, splitTime, durYellowRed));
            }

            GreenTimeUtilizationResult result = new GreenTimeUtilizationResult(
                phaseDetail.Approach.Id,
                phaseDetail.Approach.Location.LocationIdentifier,
                options.Start,
                options.End,
                bins,
                averageSplits,
                programmedSplits.Select(p => new DataPointForDouble(p.Timestamp, p.ProgValue)).ToList(),
                phaseDetail.PhaseNumber,
                options.YAxisBinSize,
                options.XAxisBinSize,
                plans.ToList()
                );
            result.ApproachDescription = phaseDetail.Approach.Description;
            result.LocationDescription = phaseDetail.Approach.Location.LocationDescription();
            return result;
        }

        private static void createStack(List<BarStack> bins, List<int> binValueList, int cycleCount, int xAxisBinNumber)
        {
            int maxI = 0;
            for (int i = 0; i < binValueList.Count; i++)
            {
                if (binValueList[i] != 0 && i > maxI)
                {
                    maxI = i;
                }
            }

            for (int yAxisBinNumber = 0; yAxisBinNumber <= maxI; yAxisBinNumber++)
            {
                double value = Math.Round(binValueList[yAxisBinNumber] / (double)cycleCount, 2);
                bins.Add(new BarStack(xAxisBinNumber, yAxisBinNumber, value));
            }
        }

        private int GetProgrammedSplitTime(
            int phaseNumber,
            DateTime startDate,
            DateTime endDate,
            List<IndianaEvent> controllerEventLogs)
        {
            var eventCode = GetEventCodeForPhase(phaseNumber);
            if (eventCode == null)
                return 0;
            return controllerEventLogs.GetEventsByEventCodes(startDate, endDate, new List<short> { eventCode.Value })
                .Where(e => e.Timestamp <= startDate)
                .OrderByDescending(e => e.Timestamp)
                .Select(e => e.EventParam)
                .FirstOrDefault();
        }

        private static short? GetEventCodeForPhase(int phaseNumber)
        {
            // Programmed split changes use event codes 134-149 for phases 1-16
            // and 203-218 for phases 17-32.
            if (phaseNumber >= 1 && phaseNumber <= 16)
            {
                return (short)(133 + phaseNumber);
            }

            if (phaseNumber >= 17 && phaseNumber <= 32)
            {
                return (short)(186 + phaseNumber);
            }

            return null;
        }

        private double GetYellowRedTimeSeconds(
            GreenTimeUtilizationOptions options,
            int phaseNumber,
            List<IndianaEvent> cycleEvents)
        {
            var yrEventNumbers = new List<short> { 8, 11 };
            var yrEvents = cycleEvents.GetEventsByEventCodes(options.Start, options.End, yrEventNumbers, phaseNumber);
            var yellowList = yrEvents.Where(x => x.EventCode == 8)
                .OrderBy(x => x.Timestamp);
            var redList = yrEvents.Where(x => x.EventCode == 11)
                .OrderBy(x => x.Timestamp);
            var startyellow = yellowList.FirstOrDefault();
            var endRedClear = redList.Where(x => x.Timestamp > startyellow.Timestamp).OrderBy(x => x.Timestamp)
                    .FirstOrDefault();
            if (startyellow is null || endRedClear is null)
            {
                return 0;
            }
            else
            {
                TimeSpan spanYellowRed = endRedClear.Timestamp - startyellow.Timestamp;
                return spanYellowRed.TotalSeconds;
            }
        }

        private static DateTime GetEffectiveGreenStart(
            DateTime greenStart, DateTime yellowStart, IReadOnlyList<IndianaEvent> protectedEvents)
        {
            // Adjust the permissive start only when both greens begin together.
            if (!protectedEvents.Any(e => e.EventCode == 1 && e.Timestamp == greenStart))
                return greenStart;

            // A new green before yellow means the matched cycle is missing its protected yellow.
            var nextProtectedEvent = protectedEvents
                .Where(e => e.Timestamp > greenStart)
                .MinBy(e => e.Timestamp);
            if (nextProtectedEvent?.EventCode != 8)
                return greenStart;

            return nextProtectedEvent.Timestamp < yellowStart ? nextProtectedEvent.Timestamp : yellowStart;
        }

    }
}

