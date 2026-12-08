using Moq;
using System;
using System.Linq;
using System.Threading.Tasks;
using Utah.Udot.Atspm.Business.Common;
using Utah.Udot.Atspm.Business.LinkPivot;
using Utah.Udot.Atspm.Data.Enums;
using Utah.Udot.Atspm.Data.Models;
using Utah.Udot.Atspm.Data.Models.EventLogModels;
using Utah.Udot.Atspm.Data.Models.MeasureOptions;
using Utah.Udot.Atspm.Repositories.AggregationRepositories;
using Utah.Udot.Atspm.Repositories.ConfigurationRepositories;
using Utah.Udot.Atspm.Repositories.EventLogRepositories;
using Xunit;

namespace Utah.Udot.ATSPM.ApplicationTests.Business.LinkPivot
{
    public class LinkPivotServiceTests
    {
        [Theory]
        [InlineData(false, null)]
        [InlineData(true, 0)]
        public async Task GetLinkPivotPair_DistinguishesZeroPercentFromZeroVolume(bool hasArrival, int? expectedPercent)
        {
            var date = new DateOnly(2026, 1, 1);
            var time = new TimeOnly(8, 0);
            var logs = new Mock<IIndianaEventLogRepository>();
            logs.Setup(repository => repository.GetEventsBetweenDates(It.IsAny<string>(), It.IsAny<DateTime>(), It.IsAny<DateTime>()))
                .Returns((string location, DateTime _, DateTime _) =>
                {
                    var cycle = new (short Code, short Parameter, int Seconds)[] { (9, 2, 0), (1, 2, 20), (8, 2, 80), (9, 2, 90) }.ToList();
                    if (location == "A" && hasArrival)
                        cycle.Add((82, 1, 5));

                    return cycle.Select(entry => new IndianaEvent
                    {
                        LocationIdentifier = location,
                        Timestamp = date.ToDateTime(time).AddSeconds(entry.Seconds),
                        EventCode = entry.Code,
                        EventParam = entry.Parameter
                    }).ToList();
                });

            var plans = new PlanService(Mock.Of<ISignalTimingPlanRepository>());
            var phases = new LocationPhaseService(plans, new CycleService(), null);
            var service = new LinkPivotPairService(phases, logs.Object, plans);
            var pair = await service.GetLinkPivotPairAsync(CreateApproach("A"), CreateApproach("B"), new LinkPivotOptions
            {
                StartDate = date,
                EndDate = date,
                StartTime = time,
                EndTime = time.AddMinutes(2),
                CycleLength = 90,
                Bias = 25,
                BiasDirection = "Upstream"
            }, [date], 1);

            Assert.Equal(expectedPercent, pair.PaogTotalBefore);
            Assert.Equal(expectedPercent, pair.PaogTotalPredicted);
            Assert.Equal(expectedPercent, pair.SecondsAdded);
            Assert.Null(pair.PaogDownstreamBefore);
            Assert.Null(pair.PaogDownstreamPredicted);
        }

        private static Approach CreateApproach(string identifier)
        {
            var detection = new DetectionType();
            detection.MeasureTypes.Add(new MeasureType { Id = 13 });
            var approach = new Approach
            {
                Location = new Location { LocationIdentifier = identifier },
                ProtectedPhaseNumber = 2
            };
            var detector = new Detector { DetectorChannel = 1, Approach = approach };
            detector.DetectionTypes.Add(detection);
            approach.Detectors.Add(detector);
            return approach;
        }

        [Theory]
        [InlineData("Downstream", "A", "B")]
        [InlineData("Upstream", "B", "A")]
        public async Task GetData_DistinguishesRecordedZeroFromMissingOffset(string direction, string first, string anchor)
        {
            var date = new DateOnly(2026, 1, 1);
            var startTime = new TimeOnly(8, 0);
            var offsetEvent = new IndianaEvent
            {
                LocationIdentifier = "B",
                Timestamp = date.ToDateTime(startTime).AddHours(-4),
                EventCode = (short)IndianaEnumerations.OffsetLengthChange,
                EventParam = 0
            };

            var logs = new Mock<IIndianaEventLogRepository>();
            logs.Setup(repository => repository.GetEventsBetweenDates(It.IsAny<string>(), It.IsAny<DateTime>(), It.IsAny<DateTime>()))
                .Returns((string location, DateTime start, DateTime end) =>
                    location == "B" && start <= offsetEvent.Timestamp && offsetEvent.Timestamp < end
                        ? new[] { offsetEvent }
                        : Array.Empty<IndianaEvent>());

            var locations = new Mock<ILocationRepository>();
            locations.Setup(repository => repository.GetLatestVersionOfLocation(It.IsAny<string>()))
                .Returns((string identifier) =>
                {
                    var location = new Location { LocationIdentifier = identifier };
                    location.Approaches.Add(new Approach
                    {
                        Location = location,
                        ProtectedPhaseNumber = 2,
                        DirectionTypeId = DirectionTypes.EB,
                        DirectionType = new DirectionType { Description = "Eastbound" }
                    });
                    return location;
                });

            var plans = new PlanService();
            var phases = new LocationPhaseService(plans, new CycleService(), null);
            var pairs = new LinkPivotPairService(phases, logs.Object, plans);
            var service = new LinkPivotService(logs.Object, locations.Object, pairs);
            var route = new[] { "A", "B" }.Select((identifier, index) => new RouteLocation
            {
                LocationIdentifier = identifier,
                Order = index,
                PrimaryPhase = 2,
                OpposingPhase = 2,
                PrimaryDirectionId = DirectionTypes.EB,
                OpposingDirectionId = DirectionTypes.EB
            }).ToList();

            var result = await service.GetData(new LinkPivotOptions
            {
                StartDate = date,
                EndDate = date,
                StartTime = startTime,
                EndTime = new TimeOnly(9, 0),
                CycleLength = 90,
                Direction = direction
            }, route, new LinkPivotRequestCache());

            Assert.Null(result.Adjustments.Single(row => row.LocationIdentifier == "A").ExistingOffset);
            Assert.Equal(0, result.Adjustments.Single(row => row.LocationIdentifier == "B").ExistingOffset);
            Assert.Collection(result.Adjustments,
                row =>
                {
                    Assert.Equal(first, row.LocationIdentifier);
                    Assert.Null(row.Delta);
                    Assert.Null(row.Adjustment);
                },
                row =>
                {
                    Assert.Equal(anchor, row.LocationIdentifier);
                    Assert.Equal(0, row.Delta);
                    Assert.Equal(0, row.Adjustment);
                });
            var link = Assert.Single(result.ApproachLinks);
            Assert.Null(link.PAogTotalBefore);
            Assert.Null(link.PAogTotalPredicted);
            Assert.Null(link.TotalChartRemaining);
            Assert.Null(result.TotalPaogBefore);
            Assert.Null(result.TotalPaogPredicted);
        }
    }
}
