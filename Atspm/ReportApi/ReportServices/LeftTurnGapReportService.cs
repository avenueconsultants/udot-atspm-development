#region license
// Copyright 2026 Utah Departement of Transportation
// for ReportApi - Utah.Udot.Atspm.ReportApi.ReportServices/LeftTurnGapReportService.cs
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

using Utah.Udot.Atspm.Business.LeftTurnGapReport;
using Utah.Udot.Atspm.Data.Enums;
using Utah.Udot.Atspm.Data.Models.EventLogModels;

namespace Utah.Udot.Atspm.ReportApi.ReportServices
{
    /// <summary>
    /// Left turn gap analysis report service
    /// </summary>
    public class LeftTurnGapReportService : ReportServiceBase<LeftTurnGapReportOptions, IEnumerable<LeftTurnGapReportResult>>
    {
        private readonly IApproachRepository approachRepository;
        private readonly ILocationRepository locationRepository;
        private readonly IEventLogRepository controllerEventLogRepository;
        private readonly IPhasePedAggregationRepository phasePedAggregationRepository;
        private readonly IApproachSplitFailAggregationRepository approachSplitFailAggregationRepository;
        private readonly IPhaseLeftTurnGapAggregationRepository phaseLeftTurnGapAggregationRepository;
        private readonly IDetectorEventCountAggregationRepository detectorEventCountAggregationRepository;
        private readonly LeftTurnReportService leftTurnReportService;
        private readonly LeftTurnPeakHourService leftTurnPeakHourService;
        private readonly LeftTurnGapDurationService leftTurnGapDurationService;
        private readonly LeftTurnSplitFailService leftTurnSplitFailService;
        private readonly LeftTurnPedActuationService leftTurnPedActuationService;
        private readonly LeftTurnVolumeService leftTurnVolumeService;
        private readonly ILogger<LeftTurnGapReportService> logger;

        /// <inheritdoc/>
        public LeftTurnGapReportService(
            IApproachRepository approachRepository,
            ILocationRepository locationRepository,
            IDetectorEventCountAggregationRepository detectorEventCountAggregationRepository,
            IEventLogRepository controllerEventLogRepository,
            IPhasePedAggregationRepository phasePedAggregationRepository,
            IApproachSplitFailAggregationRepository approachSplitFailAggregationRepository,
            IPhaseLeftTurnGapAggregationRepository phaseLeftTurnGapAggregationRepository,
            LeftTurnReportService leftTurnReportPreCheckService,
            LeftTurnPeakHourService leftTurnPeakHourService,
            LeftTurnGapDurationService leftTurnGapDurationService,
            LeftTurnSplitFailService leftTurnSplitFailService,
            LeftTurnPedActuationService leftTurnPedActuationService,
            LeftTurnVolumeService leftTurnVolumeService,
            ILogger<LeftTurnGapReportService> logger)
        {
            this.approachRepository = approachRepository;
            this.locationRepository = locationRepository;
            this.controllerEventLogRepository = controllerEventLogRepository;
            this.phasePedAggregationRepository = phasePedAggregationRepository;
            this.approachSplitFailAggregationRepository = approachSplitFailAggregationRepository;
            this.phaseLeftTurnGapAggregationRepository = phaseLeftTurnGapAggregationRepository;
            this.detectorEventCountAggregationRepository = detectorEventCountAggregationRepository;
            leftTurnReportService = leftTurnReportPreCheckService;
            this.leftTurnPeakHourService = leftTurnPeakHourService;
            this.leftTurnGapDurationService = leftTurnGapDurationService;
            this.leftTurnSplitFailService = leftTurnSplitFailService;
            this.leftTurnPedActuationService = leftTurnPedActuationService;
            this.leftTurnVolumeService = leftTurnVolumeService;
            this.logger = logger;
        }

        /// <inheritdoc/>
        public override async Task<IEnumerable<LeftTurnGapReportResult>> ExecuteAsync(LeftTurnGapReportOptions options, IProgress<int> progress = null, CancellationToken cancelToken = default)
        {
            var results = new List<LeftTurnGapReportResult>();
            var location = locationRepository.GetLatestVersionOfLocation(options.LocationIdentifier, options.Start);
            var approaches = options.ApproachIds
                .Select(id => location.Approaches.FirstOrDefault(a => a.Id == id))
                .OfType<Approach>()
                .ToList();
            if (approaches.Count == 0)
                return results;

            var protectedPhases = approaches.Select(a => a.ProtectedPhaseNumber).Where(p => p > 0).ToHashSet();
            var eventsByController = options.GetGapReport && protectedPhases.Count > 0
                ? await ReadGapOutEvents(options, protectedPhases, cancelToken)
                : [];

            async Task<LeftTurnGapReportResult> BuildRow(Approach approach)
            {
                var result = await GetApproachResult(options, approach);
                if (eventsByController.Length > 0 && approach.ProtectedPhaseNumber > 0)
                    result.GapOutPercent = GetGapOutPercent(options,
                        eventsByController.Select(controller => controller[approach.ProtectedPhaseNumber]));

                return result;
            }

            foreach (var approach in approaches)
            {
                if (options.GetAMPMPeakPeriod)
                {
                    SetHoursAndMinutes(options, 6, 0, 9, 0);
                    var approachResultAM = await BuildRow(approach);
                    approachResultAM.PeakPeriodDescription = "AM Peak";
                    results.Add(approachResultAM);

                    SetHoursAndMinutes(options, 15, 0, 18, 0);
                    var approachResultPM = await BuildRow(approach);
                    approachResultPM.PeakPeriodDescription = "PM Peak";
                    results.Add(approachResultPM);
                }
                else if (options.GetAMPMPeakHour)
                {
                    var peakHourOptions = new PeakHourOptions
                    {
                        LocationIdentifier = options.LocationIdentifier,
                        ApproachId = approach.Id,
                        DaysOfWeek = options.DaysOfWeek,
                        Start = options.Start,
                        End = options.End

                    };
                    var peakResult = await leftTurnPeakHourService.ExecuteAsync(peakHourOptions, null);

                    SetHoursAndMinutes(options, peakResult.AmStartHour, peakResult.AmStartMinute, peakResult.AmEndHour, peakResult.AmEndMinute);
                    var approachResultAM = await BuildRow(approach);
                    approachResultAM.PeakPeriodDescription = "AM Peak";
                    results.Add(approachResultAM);


                    SetHoursAndMinutes(options, peakResult.PmStartHour, peakResult.PmStartMinute, peakResult.PmEndHour, peakResult.PmEndMinute);
                    var approachResultPM = await BuildRow(approach);
                    approachResultPM.PeakPeriodDescription = "PM Peak";
                    results.Add(approachResultPM);
                }
                else if (options.Get24HourPeriod)
                {
                    var approachResult = await BuildRow(approach);
                    approachResult.Get24HourPeriod = true;
                    results.Add(approachResult);
                }
                else
                {
                    var approachResult = await BuildRow(approach);
                    approachResult.PeakPeriodDescription = "Custom";
                    results.Add(approachResult);
                }
            }
            return results;
        }



        private static void SetHoursAndMinutes(LeftTurnGapReportOptions options, int startHour, int startMinute, int endHour, int endMinute)
        {
            options.StartHour = startHour;
            options.StartMinute = startMinute;
            options.EndHour = endHour;
            options.EndMinute = endMinute;
        }

        private async Task<ILookup<int, IndianaEvent>[]> ReadGapOutEvents(
            LeftTurnGapReportOptions options, HashSet<int> protectedPhases, CancellationToken cancelToken)
        {
            // Read pre-range events to establish the green already active at the report boundary.
            var archiveStart = options.Start >= DateTime.MinValue.AddDays(1)
                ? options.Start.AddDays(-1)
                : DateTime.MinValue;
            var eventsByDevice = new Dictionary<int, List<IndianaEvent>>();
            try
            {
                await foreach (var archive in controllerEventLogRepository
                    .GetData<IndianaEvent>(options.LocationIdentifier, archiveStart, options.End)
                    .WithCancellation(cancelToken))
                {
                    if (!eventsByDevice.TryGetValue(archive.DeviceId, out var events))
                        eventsByDevice.Add(archive.DeviceId, events = new List<IndianaEvent>());

                    events.AddRange(archive.Data.Where(e => e.Timestamp >= archiveStart && e.Timestamp < options.End
                        && protectedPhases.Contains(e.EventParam) && IsGapOutPhaseEvent(e)));
                }
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                cancelToken.ThrowIfCancellationRequested();
                logger.LogWarning(exception, "Gap-out percentage unavailable for location {LocationIdentifier} from {Start} to {End}.",
                    options.LocationIdentifier, options.Start, options.End);
                return [];
            }

            return eventsByDevice.Values.Select(events => events.OrderBy(e => e.Timestamp).ThenBy(e => e.EventCode)
                .ToLookup(e => (int)e.EventParam)).ToArray();
        }

        private static bool IsGapOutPhaseEvent(IndianaEvent phaseEvent) =>
            (IndianaEnumerations)phaseEvent.EventCode is IndianaEnumerations.PhaseBeginGreen
                or IndianaEnumerations.PhaseGapOut or IndianaEnumerations.PhaseMaxOut or IndianaEnumerations.PhaseForceOff
                or IndianaEnumerations.PhaseGreenTermination or IndianaEnumerations.PhaseBeginYellowChange
                or IndianaEnumerations.PhaseInactive;

        private static double? GetGapOutPercent(LeftTurnGapReportOptions options, IEnumerable<IEnumerable<IndianaEvent>> controllerStreams)
        {
            var fullDay = options.Get24HourPeriod && !options.GetAMPMPeakHour && !options.GetAMPMPeakPeriod;
            var startTime = fullDay ? TimeSpan.Zero : new TimeSpan(options.StartHour ?? 0, options.StartMinute ?? 0, 0);
            var endTime = fullDay || options.EndHour is null && options.EndMinute is null
                ? TimeSpan.FromDays(1)
                : new TimeSpan(options.EndHour ?? 23, options.EndMinute ?? 59, 0);

            bool InWindow(DateTime timestamp)
            {
                if (timestamp < options.Start || timestamp >= options.End)
                    return false;

                var time = timestamp.TimeOfDay;
                var day = (int)timestamp.DayOfWeek;
                if (endTime >= startTime)
                    return time >= startTime && time < endTime && options.DaysOfWeek.Contains(day);

                // The weekday selection applies to the start of an overnight window.
                return time >= startTime && options.DaysOfWeek.Contains(day)
                    || time < endTime && options.DaysOfWeek.Contains((day + 6) % 7);
            }

            var classifiedCount = 0;
            var gapOutCount = 0;
            foreach (var (timestamp, reason) in controllerStreams.SelectMany(GetClassifiedTerminations))
            {
                if (!InWindow(timestamp))
                    continue;

                classifiedCount++;
                if (reason == IndianaEnumerations.PhaseGapOut)
                    gapOutCount++;
            }

            return classifiedCount > 0 ? 100d * gapOutCount / classifiedCount : null;
        }

        private static IEnumerable<(DateTime Timestamp, IndianaEnumerations Reason)> GetClassifiedTerminations(
            IEnumerable<IndianaEvent> phaseEvents)
        {
            var greenActive = false;
            IndianaEnumerations? reason = null;
            foreach (var phaseEvent in phaseEvents)
            {
                var code = (IndianaEnumerations)phaseEvent.EventCode;
                switch (code)
                {
                    case IndianaEnumerations.PhaseBeginGreen:
                        greenActive = true;
                        reason = null;
                        break;
                    case IndianaEnumerations.PhaseGapOut:
                    case IndianaEnumerations.PhaseMaxOut:
                    case IndianaEnumerations.PhaseForceOff:
                        if (greenActive)
                            reason = code;
                        break;
                    case IndianaEnumerations.PhaseGreenTermination:
                    case IndianaEnumerations.PhaseBeginYellowChange:
                        // Either event can close the green. When both are logged, count it once.
                        if (greenActive && reason.HasValue)
                            yield return (phaseEvent.Timestamp, reason.Value);
                        greenActive = false;
                        break;
                    case IndianaEnumerations.PhaseInactive:
                        // The phase is over, even if its green termination was missing from the log.
                        greenActive = false;
                        reason = null;
                        break;
                }
            }
        }

        private async Task<LeftTurnGapReportResult> GetApproachResult(LeftTurnGapReportOptions options, Approach approach)
        {
            LeftTurnGapReportResult approachResult = new LeftTurnGapReportResult
            {
                SignalId = options.LocationIdentifier,
                StartDate = options.Start,
                EndDate = options.End,
                StartTime = new TimeSpan(options.StartHour ?? 0, options.StartMinute ?? 0, 0),
                EndTime = new TimeSpan(options.EndHour ?? 0, options.EndMinute ?? 0, 0),
                ApproachDescription = approach.Description,
                SpeedLimit = approach.Mph,
                Location = approach.Location.PrimaryName + " & " + approach.Location.SecondaryName,
                PhaseType = approach.GetPhaseType().GetDisplayName(),
                SignalType = approach.GetSignalHeadType().GetDisplayName()
            };

            if (options.GetGapReport)
            {
                var leftTurnGapOptions = new GapDurationOptions
                {
                    ApproachId = approach.Id,
                    DaysOfWeek = options.DaysOfWeek,
                    Start = options.Start,
                    End = options.End,
                    StartHour = options.StartHour == null ? 0 : options.StartHour.Value,
                    StartMinute = options.StartMinute == null ? 0 : options.StartMinute.Value,
                    EndHour = options.EndHour == null ? 23 : options.EndHour.Value,
                    EndMinute = options.EndMinute == null ? 59 : options.EndMinute.Value,
                    LocationIdentifier = approach.Location.LocationIdentifier
                };
                var gapResult = await leftTurnGapDurationService.ExecuteAsync(leftTurnGapOptions, null);
                approachResult.GapDurationConsiderForStudy = gapResult.GapDurationPercent > options.AcceptableGapPercentage;
                approachResult.Capacity = gapResult.Capacity;
                approachResult.Demand = gapResult.Demand;
                approachResult.VCRatio = gapResult.Capacity == 0 ? 0 : gapResult.Demand / gapResult.Capacity;
                approachResult.AcceptableGapList = gapResult.AcceptableGaps;
            }
            if (options.GetSplitFail)
            {
                var leftTurnSplitFailOptions = new LeftTurnSplitFailOptions
                {
                    ApproachId = approach.Id,
                    DaysOfWeek = options.DaysOfWeek,
                    Start = options.Start,
                    End = options.End,
                    StartHour = options.StartHour == null ? 0 : options.StartHour.Value,
                    StartMinute = options.StartMinute == null ? 0 : options.StartMinute.Value,
                    EndHour = options.EndHour == null ? 23 : options.EndHour.Value,
                    EndMinute = options.EndMinute == null ? 59 : options.EndMinute.Value,
                    LocationIdentifier = approach.Location.LocationIdentifier
                };

                var splitFailResult = await leftTurnSplitFailService.ExecuteAsync(leftTurnSplitFailOptions, null);

                approachResult.SplitFailsConsiderForStudy = splitFailResult.SplitFailPercent > options.AcceptableSplitFailPercentage;
                approachResult.CyclesWithSplitFailNum = splitFailResult.CyclesWithSplitFails;
                approachResult.CyclesWithSplitFailPercent = splitFailResult.SplitFailPercent;
                approachResult.PercentCyclesWithSplitFailList = splitFailResult.PercentCyclesWithSplitFailList;
                approachResult.Direction = splitFailResult.Direction;
            }
            if (options.GetPedestrianCall)
            {
                var pedActuationOptions = new PedActuationOptions
                {
                    ApproachId = approach.Id,
                    DaysOfWeek = options.DaysOfWeek,
                    Start = options.Start,
                    End = options.End,
                    StartHour = options.StartHour == null ? 0 : options.StartHour.Value,
                    StartMinute = options.StartMinute == null ? 0 : options.StartMinute.Value,
                    EndHour = options.EndHour == null ? 23 : options.EndHour.Value,
                    EndMinute = options.EndMinute == null ? 59 : options.EndMinute.Value,
                    LocationIdentifier = approach.Location.LocationIdentifier
                };

                var PedResult = await leftTurnPedActuationService.ExecuteAsync(pedActuationOptions, null);

                approachResult.CyclesWithPedCallNum = PedResult.CyclesWithPedCallsNum;
                approachResult.CyclesWithPedCallPercent = PedResult.CyclesWithPedCallsPercent;
                approachResult.PedActuationsConsiderForStudy = PedResult.CyclesWithPedCallsPercent > 0.3d;
                approachResult.PercentCyclesWithPedsList = PedResult.PercentCyclesWithPedsList;
                approachResult.Direction = PedResult.Direction;
                approachResult.OpposingDirection = PedResult.OpposingDirection;
            }
            if (options.GetConflictingVolume || options.GetGapReport)
            {
                var volumeOptions = new VolumeOptions
                {
                    ApproachId = approach.Id,
                    DaysOfWeek = options.DaysOfWeek,
                    Start = options.Start,
                    End = options.End,
                    StartHour = options.StartHour == null ? 0 : options.StartHour.Value,
                    StartMinute = options.StartMinute == null ? 0 : options.StartMinute.Value,
                    EndHour = options.EndHour == null ? 23 : options.EndHour.Value,
                    EndMinute = options.EndMinute == null ? 59 : options.EndMinute.Value,
                    LocationIdentifier = approach.Location.LocationIdentifier
                };
                var volumeResult = await leftTurnVolumeService.ExecuteAsync(volumeOptions, null);

                if (options.GetConflictingVolume)
                {
                    var considerForStudy = volumeResult.CrossProductReview || volumeResult.DecisionBoundariesReview;
                    approachResult.CrossProductConsiderForStudy = considerForStudy;
                    approachResult.VolumesConsiderForStudy = considerForStudy;
                }
                approachResult.OpposingLanes = volumeResult.OpposingLanes;
                approachResult.CrossProductReview = volumeResult.CrossProductReview;
                approachResult.DecisionBoundariesReview = volumeResult.DecisionBoundariesReview;
                approachResult.LeftTurnVolume = volumeResult.LeftTurnVolume;
                approachResult.OpposingThroughVolume = volumeResult.OpposingThroughVolume;
                approachResult.CrossProductValue = volumeResult.CrossProductValue;
                approachResult.CalculatedVolumeBoundary = volumeResult.CalculatedVolumeBoundary;
                approachResult.DemandList = volumeResult.DemandList;
                approachResult.Direction = volumeResult.Direction;
                approachResult.OpposingDirection = volumeResult.OpposingDirection;
            }
            return approachResult;
        }

    }
}
