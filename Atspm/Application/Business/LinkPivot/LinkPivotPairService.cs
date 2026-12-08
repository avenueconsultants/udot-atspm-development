#region license
// Copyright 2026 Utah Departement of Transportation
// for Application - Utah.Udot.Atspm.Business.LinkPivot/LinkPivotPairService.cs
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
using Utah.Udot.Atspm.Repositories.EventLogRepositories;

namespace Utah.Udot.Atspm.Business.LinkPivot
{
    public class LinkPivotPairService
    {
        private readonly LocationPhaseService locationPhaseService;
        private readonly IIndianaEventLogRepository controllerEventLogRepository;
        private readonly PlanService planService;

        public LinkPivotPairService(LocationPhaseService locationPhaseService, IIndianaEventLogRepository controllerEventLogRepository, PlanService planService)
        {
            this.locationPhaseService = locationPhaseService;
            this.controllerEventLogRepository = controllerEventLogRepository;
            this.planService = planService;
        }

        public async Task<LinkPivotPair> GetLinkPivotPairAsync(Approach signalApproach,
            Approach downSignalApproach,
            LinkPivotOptions options,
            List<DateOnly> daysToInclude,
            int linkNumber,
            LinkPivotRequestCache cache = null)
        {
            LinkPivotPair linkPivotPair = new LinkPivotPair();

            linkPivotPair.UpstreamLocationApproach = signalApproach;
            linkPivotPair.DownstreamLocationApproach = downSignalApproach;
            linkPivotPair.StartDate = options.StartDate;
            linkPivotPair.LinkNumber = linkNumber;
            if (IsApproachNull(linkPivotPair))
            {
                throw new Exception("Route approaches are misconfigured");
            }

            await SetPcds(options.StartTime, options.EndTime, daysToInclude, options.CycleLength, linkPivotPair, cache);

            linkPivotPair.AogTotalBefore = linkPivotPair.AogUpstreamBefore + linkPivotPair.AogDownstreamBefore;
            linkPivotPair.PaogTotalBefore = LinkPivotMath.PercentOnGreen(
                linkPivotPair.AogTotalBefore, linkPivotPair.TotalVolumeUpstream + linkPivotPair.TotalVolumeDownstream);

            if (options.CycleLength > 0 && linkPivotPair.TotalVolumeUpstream + linkPivotPair.TotalVolumeDownstream > 0)
                OptimizeOffset(options, linkPivotPair);

            return linkPivotPair;
        }

        private void OptimizeOffset(LinkPivotOptions options, LinkPivotPair pair)
        {
            var downstreamBias = options.BiasDirection == "Downstream" ? 1 + options.Bias / 100d : 1;
            var upstreamBias = options.BiasDirection == "Downstream" ? 1 : 1 + options.Bias / 100d;
            var upstreamSamples = pair.UpstreamPcd.Where(pcd => pcd.TotalVolume > 0).ToList();
            var downstreamSamples = pair.DownstreamPcd.Where(pcd => pcd.TotalVolume > 0).ToList();

            pair.SecondsAdded = 0;
            pair.AogUpstreamPredicted = pair.AogUpstreamBefore;
            pair.AogDownstreamPredicted = pair.AogDownstreamBefore;
            var bestScore = pair.AogUpstreamBefore * upstreamBias + pair.AogDownstreamBefore * downstreamBias;
            pair.ResultsGraph.Add(0, bestScore);
            pair.UpstreamResultsGraph.Add(0, pair.AogUpstreamBefore);
            pair.DownstreamResultsGraph.Add(0, pair.AogDownstreamBefore);

            for (var seconds = 1; seconds <= options.CycleLength; seconds++)
            {
                foreach (var pcd in upstreamSamples)
                    locationPhaseService.LinkPivotAddSeconds(pcd, -1);
                foreach (var pcd in downstreamSamples)
                    locationPhaseService.LinkPivotAddSeconds(pcd, 1);

                var upstreamAog = upstreamSamples.Sum(pcd => pcd.TotalArrivalOnGreen);
                var downstreamAog = downstreamSamples.Sum(pcd => pcd.TotalArrivalOnGreen);
                var score = upstreamAog * upstreamBias + downstreamAog * downstreamBias;
                pair.ResultsGraph.Add(seconds, score);
                pair.UpstreamResultsGraph.Add(seconds, upstreamAog);
                pair.DownstreamResultsGraph.Add(seconds, downstreamAog);

                if (score > bestScore)
                {
                    bestScore = score;
                    pair.SecondsAdded = seconds;
                    pair.AogUpstreamPredicted = upstreamAog;
                    pair.AogDownstreamPredicted = downstreamAog;
                }
            }

            pair.AogTotalPredicted = pair.AogUpstreamPredicted + pair.AogDownstreamPredicted;
            pair.MaxArrivalOnGreen = pair.AogTotalPredicted;
            pair.PaogUpstreamPredicted = LinkPivotMath.PercentOnGreen(pair.AogUpstreamPredicted, pair.TotalVolumeUpstream);
            pair.PaogDownstreamPredicted = LinkPivotMath.PercentOnGreen(pair.AogDownstreamPredicted, pair.TotalVolumeDownstream);
            pair.PaogTotalPredicted = LinkPivotMath.PercentOnGreen(
                pair.AogTotalPredicted, pair.TotalVolumeUpstream + pair.TotalVolumeDownstream);
        }

        private async Task SetPcds(
            TimeOnly startTime,
            TimeOnly endTime,
            List<DateOnly> daysToInclude,
            int cycleTime,
            LinkPivotPair linkPivotPair,
            LinkPivotRequestCache cache)
        {
            foreach (var dt in daysToInclude)
            {
                var tempStartDate = dt.ToDateTime(startTime);
                var tempEndDate = dt.ToDateTime(endTime);
                var upstreamPcd = await GetPcdAsync(cycleTime, linkPivotPair.UpstreamLocationApproach, tempStartDate, tempEndDate, cache);
                if (upstreamPcd?.Cycles?.Count > 0)
                {
                    linkPivotPair.UpstreamPcd.Add(upstreamPcd);
                    linkPivotPair.AogUpstreamBefore += upstreamPcd.TotalArrivalOnGreen;
                    linkPivotPair.TotalVolumeUpstream += upstreamPcd.TotalVolume;
                }
                var downstreamPcd = await GetPcdAsync(cycleTime, linkPivotPair.DownstreamLocationApproach, tempStartDate, tempEndDate, cache);
                if (downstreamPcd?.Cycles?.Count > 0)
                {
                    linkPivotPair.DownstreamPcd.Add(downstreamPcd);
                    linkPivotPair.AogDownstreamBefore += downstreamPcd.TotalArrivalOnGreen;
                    linkPivotPair.TotalVolumeDownstream += downstreamPcd.TotalVolume;
                }
            }
            linkPivotPair.PaogUpstreamBefore = LinkPivotMath.PercentOnGreen(linkPivotPair.AogUpstreamBefore, linkPivotPair.TotalVolumeUpstream);
            linkPivotPair.PaogDownstreamBefore = LinkPivotMath.PercentOnGreen(linkPivotPair.AogDownstreamBefore, linkPivotPair.TotalVolumeDownstream);
        }

        private async Task<LocationPhase> GetPcdAsync(
            int cycleTime,
            Approach approach,
            DateTime tempStartDate,
            DateTime tempEndDate,
            LinkPivotRequestCache cache)
        {
            var start = tempStartDate.AddHours(-2);
            var end = tempEndDate.AddHours(2);
            var logs = GetEventsBetweenDates(approach.Location.LocationIdentifier, start, end, cache);
            if (logs.Count == 0)
                return null;
            var planFallbackLogs = logs
                .Where(e => e.Timestamp >= tempStartDate && e.Timestamp < tempEndDate)
                .ToList();
            var plans = await planService.GetPlansAsync(approach.Location.LocationIdentifier, tempStartDate, tempEndDate, planFallbackLogs);
            var pcd = await locationPhaseService.GetLocationPhaseDataWithApproach(approach, tempStartDate, tempEndDate, 15, 13, logs, plans, true, null, cycleTime);
            return pcd;
        }

        private List<IndianaEvent> GetEventsBetweenDates(
            string locationIdentifier,
            DateTime start,
            DateTime end,
            LinkPivotRequestCache cache)
        {
            return cache != null
                ? cache.GetEvents(
                    locationIdentifier,
                    start,
                    end,
                    controllerEventLogRepository.GetEventsBetweenDates)
                : controllerEventLogRepository.GetEventsBetweenDates(locationIdentifier, start, end).ToList();
        }

        private static bool IsApproachNull(LinkPivotPair linkPivotPair)
        {
            if (linkPivotPair.UpstreamLocationApproach == null || linkPivotPair.DownstreamLocationApproach == null)
            {
                return true;
            }
            return false;
        }
    }
}
