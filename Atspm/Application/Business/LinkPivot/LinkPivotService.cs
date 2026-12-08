#region license
// Copyright 2026 Utah Departement of Transportation
// for Application - Utah.Udot.Atspm.Business.LinkPivot/LinkPivotService.cs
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

using Microsoft.EntityFrameworkCore;
using Utah.Udot.Atspm.Data.Enums;
using Utah.Udot.Atspm.Data.Models.EventLogModels;
using Utah.Udot.Atspm.Extensions;
using Utah.Udot.Atspm.Repositories.ConfigurationRepositories;
using Utah.Udot.Atspm.Repositories.EventLogRepositories;
using Utah.Udot.Atspm.TempExtensions;

namespace Utah.Udot.Atspm.Business.LinkPivot
{
    public class LinkPivotService
    {
        private readonly ILocationRepository locationRepository;
        private readonly LinkPivotPairService linkPivotPairService;
        private readonly IIndianaEventLogRepository controllerEventLogRepository;

        public LinkPivotService(IIndianaEventLogRepository controllerEventLogRepository, ILocationRepository locationRepository, LinkPivotPairService linkPivotPairService)
        {
            this.controllerEventLogRepository = controllerEventLogRepository;
            this.locationRepository = locationRepository;
            this.linkPivotPairService = linkPivotPairService;
        }

        public async Task<LinkPivotResult> GetData(LinkPivotOptions options, List<RouteLocation> routeLocations, LinkPivotRequestCache cache = null)
        {
            routeLocations = routeLocations.OrderBy(routeLocation => routeLocation.Order).ToList();
            LinkPivot linkPivot = new LinkPivot(options.StartDate.ToDateTime(options.StartTime), options.EndDate.ToDateTime(options.EndTime));
            var (lp, pairedApproches) = await GetAdjustmentObjectsAsync(options, routeLocations, cache);

            if (lp.Count == 0 || pairedApproches.Count == 0)
            {
                throw new Exception("Issue grabbing approach data for route locations.");
            }


            linkPivot.Adjustments = lp;
            linkPivot.PairedApproaches = pairedApproches;

            LinkPivotResult linkPivotResult = new LinkPivotResult();

            foreach (var a in linkPivot.Adjustments)
            {
                linkPivotResult.Adjustments.Add(new LinkPivotAdjustment(a.LinkNumber,
                    a.LocationIdentifier,
                    a.Location,
                    a.Delta,
                    a.ExistingOffset,
                    a.Adjustment));
            }

            // The last location anchors the adjustments and has no outgoing link.
            var links = linkPivot.Adjustments.Take(linkPivot.Adjustments.Count - 1).ToList();
            foreach (var a in links)
            {
                linkPivotResult.ApproachLinks.Add(new LinkPivotApproachLink(a.LocationIdentifier,
                    a.Location, a.UpstreamApproachDirection,
                    a.DownstreamLocationIdentifier, a.DownstreamLocation, a.DownstreamApproachDirection, a.PAOGUpstreamBefore,
                    a.PAOGUpstreamPredicted, a.PAOGDownstreamBefore, a.PAOGDownstreamPredicted,
                    a.AOGUpstreamBefore, a.AOGUpstreamPredicted, a.AOGDownstreamBefore,
                    a.AOGDownstreamPredicted, a.Delta, a.ResultChartLocation, a.AogTotalBefore,
                    a.PAogTotalBefore, a.AogTotalPredicted, a.PAogTotalPredicted, a.LinkNumber
                    ));
            }

            var downstreamVolume = links.Sum(a => a.DownstreamVolume);
            var upstreamVolume = links.Sum(a => a.UpstreamVolume);
            var totalVolume = downstreamVolume + upstreamVolume;

            linkPivotResult.TotalAogDownstreamBefore = SumAvailable(links.Select(a => a.AOGDownstreamBefore));
            linkPivotResult.TotalAogDownstreamPredicted = SumAvailable(links.Select(a => a.AOGDownstreamPredicted));
            linkPivotResult.TotalAogUpstreamBefore = SumAvailable(links.Select(a => a.AOGUpstreamBefore));
            linkPivotResult.TotalAogUpstreamPredicted = SumAvailable(links.Select(a => a.AOGUpstreamPredicted));
            linkPivotResult.TotalAogBefore = SumAvailable(links.Select(a => a.AogTotalBefore));
            linkPivotResult.TotalAogPredicted = SumAvailable(links.Select(a => a.AogTotalPredicted));

            // Predictions use the same detected vehicles as the baseline.
            linkPivotResult.TotalPaogDownstreamBefore = LinkPivotMath.PercentOnGreen(linkPivotResult.TotalAogDownstreamBefore, downstreamVolume);
            linkPivotResult.TotalPaogUpstreamBefore = LinkPivotMath.PercentOnGreen(linkPivotResult.TotalAogUpstreamBefore, upstreamVolume);
            linkPivotResult.TotalPaogBefore = LinkPivotMath.PercentOnGreen(linkPivotResult.TotalAogBefore, totalVolume);
            linkPivotResult.TotalPaogDownstreamPredicted = LinkPivotMath.PercentOnGreen(linkPivotResult.TotalAogDownstreamPredicted, downstreamVolume);
            linkPivotResult.TotalPaogUpstreamPredicted = LinkPivotMath.PercentOnGreen(linkPivotResult.TotalAogUpstreamPredicted, upstreamVolume);
            linkPivotResult.TotalPaogPredicted = LinkPivotMath.PercentOnGreen(linkPivotResult.TotalAogPredicted, totalVolume);

            linkPivotResult.SetSummary();

            return linkPivotResult;
        }

        private static double? SumAvailable(IEnumerable<double?> values)
        {
            var available = values.OfType<double>().ToList();
            return available.Count > 0 ? available.Sum() : null;
        }

        private async Task<(List<AdjustmentObject>, List<LinkPivotPair>)> GetAdjustmentObjectsAsync(
            LinkPivotOptions options,
            List<RouteLocation> routeLocations,
            LinkPivotRequestCache cache)
        {
            List<LinkPivotPair> pairedApproaches = new List<LinkPivotPair>();
            List<AdjustmentObject> adjustments = new List<AdjustmentObject>();
            var routeLocationsInTraversalOrder = GetRouteLocationsInTraversalOrder(options, routeLocations);
            var existingOffsetsByLocationIdentifier = routeLocationsInTraversalOrder
                .Select(routeLocation => routeLocation.LocationIdentifier)
                .Distinct()
                .ToDictionary(
                    locationIdentifier => locationIdentifier,
                    locationIdentifier => GetExistingOffset(options, locationIdentifier, cache));

            int[] daysOfWeek = options.DaysOfWeek ?? Array.Empty<int>();
            var daysToInclude = GetDaysToProcess(options.StartDate, options.EndDate, daysOfWeek);
            await CreatePairedApproaches(
                routeLocationsInTraversalOrder,
                pairedApproaches,
                daysToInclude,
                options,
                cache);

            //Cycle through the LinkPivotPair list and add the statistics to the LinkPivotadjustmentTable
            for (var i = 0; i < routeLocationsInTraversalOrder.Count - 1; i++)
            {
                var routeLocation = routeLocationsInTraversalOrder[i];

                //Make sure the list is in the correct order after parrallel processing
                var lpp = pairedApproaches.FirstOrDefault(p =>
                    p.UpstreamLocationApproach.Location.LocationIdentifier == routeLocation.LocationIdentifier);
                if (lpp != null)
                {
                    var a = new AdjustmentObject()
                    {
                        LocationIdentifier = lpp.UpstreamLocationApproach.Location.LocationIdentifier,
                        Location = FormatLocationName(lpp.UpstreamLocationApproach.Location),
                        DownstreamLocation = FormatLocationName(lpp.DownstreamLocationApproach.Location),
                        Delta = lpp.SecondsAdded,
                        ExistingOffset = GetExistingOffsetValue(
                            existingOffsetsByLocationIdentifier,
                            lpp.UpstreamLocationApproach.Location.LocationIdentifier),
                        PAOGDownstreamBefore = lpp.PaogDownstreamBefore,
                        PAOGDownstreamPredicted = lpp.PaogDownstreamPredicted,
                        PAOGUpstreamBefore = lpp.PaogUpstreamBefore,
                        PAOGUpstreamPredicted = lpp.PaogUpstreamPredicted,
                        AOGDownstreamBefore = lpp.DownstreamPcd.Count > 0 ? lpp.AogDownstreamBefore : null,
                        AOGDownstreamPredicted = lpp.DownstreamPcd.Count > 0 && lpp.SecondsAdded.HasValue ? lpp.AogDownstreamPredicted : null,
                        AOGUpstreamBefore = lpp.UpstreamPcd.Count > 0 ? lpp.AogUpstreamBefore : null,
                        AOGUpstreamPredicted = lpp.UpstreamPcd.Count > 0 && lpp.SecondsAdded.HasValue ? lpp.AogUpstreamPredicted : null,
                        DownstreamLocationIdentifier = lpp.DownstreamLocationApproach.Location.LocationIdentifier,
                        DownstreamApproachDirection = lpp.DownstreamLocationApproach.DirectionType.Description,
                        UpstreamApproachDirection = lpp.UpstreamLocationApproach.DirectionType.Description,
                        ResultChartLocation = lpp.ResultChartLocation,
                        AogTotalBefore = lpp.UpstreamPcd.Count + lpp.DownstreamPcd.Count > 0 ? lpp.AogTotalBefore : null,
                        PAogTotalBefore = lpp.PaogTotalBefore,
                        AogTotalPredicted = lpp.SecondsAdded.HasValue ? lpp.AogTotalPredicted : null,
                        PAogTotalPredicted = lpp.PaogTotalPredicted,
                        LinkNumber = lpp.LinkNumber,
                        DownstreamVolume = lpp.TotalVolumeDownstream,
                        UpstreamVolume = lpp.TotalVolumeUpstream
                    };
                    adjustments.Add(a);
                }
            }

            //Set the end row to have zero for the ajustments. No adjustment can be made because 
            //downstream is unknown. The end row is determined by the starting point seleceted by the user
            AddLastAdjusment(
                routeLocationsInTraversalOrder.LastOrDefault(),
                adjustments,
                existingOffsetsByLocationIdentifier,
                cache);

            int? cumulativeChange = 0;
            for (var i = adjustments.Count - 1; i >= 0; i--)
            {
                cumulativeChange += adjustments[i].Delta;
                if (options.CycleLength > 0 && cumulativeChange > options.CycleLength)
                    cumulativeChange -= options.CycleLength;
                adjustments[i].Adjustment = cumulativeChange;
            }
            return (adjustments, pairedApproaches);
        }

        private static List<RouteLocation> GetRouteLocationsInTraversalOrder(LinkPivotOptions options, List<RouteLocation> routeLocations)
        {
            return options.Direction == "Upstream"
                ? routeLocations.OrderByDescending(routeLocation => routeLocation.Order).ToList()
                : routeLocations.OrderBy(routeLocation => routeLocation.Order).ToList();
        }

        private void AddLastAdjusment(
            RouteLocation routeLocation,
            List<AdjustmentObject> adjustments,
            Dictionary<string, int?> existingOffsetsByLocationIdentifier,
            LinkPivotRequestCache cache)
        {
            if (routeLocation != null)
            {
                var location = GetLatestVersionOfLocation(routeLocation.LocationIdentifier, cache);

                adjustments.Add(new AdjustmentObject()
                {
                    LocationIdentifier = routeLocation.LocationIdentifier,
                    Location = FormatLocationName(location),
                    DownstreamLocation = "",
                    Delta = 0,
                    ExistingOffset = GetExistingOffsetValue(
                        existingOffsetsByLocationIdentifier,
                        routeLocation.LocationIdentifier),
                    DownstreamLocationIdentifier = routeLocation.LocationIdentifier,
                    DownstreamApproachDirection = routeLocation.PrimaryDirection != null ? routeLocation.PrimaryDirection.Description : "",
                    UpstreamApproachDirection = routeLocation.PrimaryDirection != null ? routeLocation.PrimaryDirection?.Description : "",
                    ResultChartLocation = "",
                    LinkNumber = adjustments.Count + 1,
                });
            }
        }

        private static string FormatLocationName(Location location)
        {
            if (location == null)
            {
                return "";
            }

            return string.Join(" & ", new[] { location.PrimaryName, location.SecondaryName }
                .Where(name => !string.IsNullOrWhiteSpace(name)));
        }

        private int? GetExistingOffset(LinkPivotOptions options, string locationIdentifier, LinkPivotRequestCache cache)
        {
            var start = options.StartDate.ToDateTime(options.StartTime);
            var end = options.EndDate.ToDateTime(options.EndTime);
            var controllerEventLogs = GetEventsBetweenDates(
                locationIdentifier,
                start.AddHours(-12),
                end.AddHours(12),
                cache);
            var offsetLengthChangeEvents = controllerEventLogs
                .GetEventsByEventCodes(
                    start.AddHours(-12),
                    end.AddHours(12),
                    new List<short> { (short)IndianaEnumerations.OffsetLengthChange });

            return GetEventOverlappingTime(start, offsetLengthChangeEvents)
                .FirstOrDefault()?.EventParam;
        }

        private Location GetLatestVersionOfLocation(string locationIdentifier, LinkPivotRequestCache cache)
        {
            return cache?.GetLocation(locationIdentifier, locationRepository.GetLatestVersionOfLocation)
                ?? locationRepository.GetLatestVersionOfLocation(locationIdentifier);
        }

        private IReadOnlyList<IndianaEvent> GetEventsBetweenDates(
            string locationIdentifier,
            DateTime start,
            DateTime end,
            LinkPivotRequestCache cache)
        {
            return cache?.GetEvents(
                locationIdentifier,
                start,
                end,
                controllerEventLogRepository.GetEventsBetweenDates)
                ?? controllerEventLogRepository.GetEventsBetweenDates(locationIdentifier, start, end);
        }

        private static int? GetExistingOffsetValue(
            Dictionary<string, int?> existingOffsetsByLocationIdentifier,
            string locationIdentifier)
        {
            return existingOffsetsByLocationIdentifier.TryGetValue(locationIdentifier, out var existingOffset)
                ? existingOffset
                : null;
        }

        private static List<IndianaEvent> GetEventOverlappingTime(
            DateTime start,
            IReadOnlyList<IndianaEvent> events)
        {
            var eventAtStart = events.Where(e => e.Timestamp == start).ToList();
            if (eventAtStart.Count == 0)
            {
                var eventsInTimeSpan = events.Where(e => e.Timestamp < start)
                    ?.GroupBy(log => log.EventCode)
                    ?.Select(group => group.OrderByDescending(e => e.Timestamp).FirstOrDefault())
                    .ToList();

                if (eventsInTimeSpan != null && eventsInTimeSpan.Count != 0)
                    eventAtStart = eventsInTimeSpan;
            }

            return eventAtStart.ToList();
        }

        private async Task CreatePairedApproaches(
            List<RouteLocation> routeLocations,
            List<LinkPivotPair> PairedApproaches,
            List<DateOnly> daysToInclude,
            LinkPivotOptions options,
            LinkPivotRequestCache cache)
        {
            for (var i = 0; i < routeLocations.Count - 1; i++)
            {
                var upstreamRouteLocation = routeLocations[i];
                var downstreamRouteLocation = routeLocations[i + 1];

                var upstreamLocation = GetLatestVersionOfLocation(upstreamRouteLocation.LocationIdentifier, cache);
                var downstreamLocation = GetLatestVersionOfLocation(downstreamRouteLocation.LocationIdentifier, cache);

                var upstreamApproach = GetApproach(upstreamLocation, upstreamRouteLocation, downstreamRouteLocation);
                var downstreamApproach = GetApproach(downstreamLocation, downstreamRouteLocation, upstreamRouteLocation);
                var linkNumber = i + 1;

                var linkPivotPair = await linkPivotPairService.GetLinkPivotPairAsync(
                    upstreamApproach,
                    downstreamApproach,
                    options,
                    daysToInclude,
                    linkNumber,
                    cache);
                PairedApproaches.Add(linkPivotPair);
            }
        }

        private static Approach GetApproach(Location location, RouteLocation routeLocation, RouteLocation adjacentRouteLocation)
        {
            var usePrimaryApproach = adjacentRouteLocation.Order > routeLocation.Order;
            var phaseNumber = usePrimaryApproach ? routeLocation.PrimaryPhase : routeLocation.OpposingPhase;
            var directionTypeId = usePrimaryApproach ? routeLocation.PrimaryDirectionId : routeLocation.OpposingDirectionId;
            var isOverlap = usePrimaryApproach ? routeLocation.IsPrimaryOverlap : routeLocation.IsOpposingOverlap;

            return location.Approaches.FirstOrDefault(a =>
                a.ProtectedPhaseNumber == phaseNumber &&
                a.DirectionTypeId == directionTypeId &&
                a.IsProtectedPhaseOverlap == isOverlap
                );
        }

        private List<DateOnly> GetDaysToProcess(DateOnly startDate, DateOnly endDate, int[] daysOfWeek)
        {
            bool addAllDays = daysOfWeek.Length == 0;
            List<DateOnly> datesToInclude = new List<DateOnly>();
            var days = endDate.DayNumber - startDate.DayNumber;

            for (int i = 0; i <= days; i++)
            {
                var date = startDate.AddDays(i);
                if (daysOfWeek.Contains((int)date.DayOfWeek) || addAllDays)
                {
                    datesToInclude.Add(date);
                }
            }

            return datesToInclude;
        }
    }

    public class LinkPivotRequestCache
    {
        private readonly Dictionary<string, Location> locationsByIdentifier = [];
        private readonly Dictionary<EventLogCacheKey, List<IndianaEvent>> eventLogsByRange = [];

        public Location GetLocation(string locationIdentifier, Func<string, Location> loadLocation)
        {
            if (!locationsByIdentifier.TryGetValue(locationIdentifier, out var location))
            {
                location = loadLocation(locationIdentifier);
                locationsByIdentifier[locationIdentifier] = location;
            }

            return location;
        }

        public List<IndianaEvent> GetEvents(
            string locationIdentifier,
            DateTime start,
            DateTime end,
            Func<string, DateTime, DateTime, IReadOnlyList<IndianaEvent>> loadEvents)
        {
            var key = new EventLogCacheKey(locationIdentifier, start, end);
            if (!eventLogsByRange.TryGetValue(key, out var events))
            {
                events = loadEvents(locationIdentifier, start, end).ToList();
                eventLogsByRange[key] = events;
            }

            return events;
        }

        private readonly record struct EventLogCacheKey(
            string LocationIdentifier,
            DateTime Start,
            DateTime End);
    }
}
