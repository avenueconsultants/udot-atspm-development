using System;
using System.Linq;
using Utah.Udot.Atspm.Business.TurningMovementCounts;
using Xunit;

namespace Utah.Udot.Atspm.ApplicationTests.Business.TurningMovementCounts;

[Trait("Category", "Unit")]
[Trait("Feature", "ReportApi")]
public class MovementHistoryTests
{
    private static readonly DateTime Day = new(2025, 2, 1);
    private static readonly MovementKey Key = new("Eastbound", "Vehicle", "Left");

    [Fact]
    public void BusiestDayAndHighestHourAreIndependentAndTiesAreStable()
    {
        var steady = MovementHistory.Summarize(Day, Enumerable.Repeat(2, 96).ToArray(), 96, []);
        var high = new int[96];
        new[] { 10, 20, 30, 40 }.CopyTo(high, 1);
        var spike = MovementHistory.Summarize(Day.AddDays(1), high, 96, []);
        var partial = MovementHistory.Summarize(Day.AddDays(3), Enumerable.Repeat(100, 96).ToArray(), 95, ["Gap"]);
        var ranked = MovementHistory.Rank(Key, Day, [partial, steady with { Date = Day.AddDays(2) }, spike, steady],
            Day, Day.AddMonths(1));
        Assert.Equal(3, ranked.CompleteDays);
        Assert.Equal(Day, ranked.BusiestDay);
        Assert.Equal(Day.AddDays(1).AddMinutes(15), ranked.HighestHour);
        Assert.Equal(93, steady.PeakStarts.Count);
        Assert.Equal(0.62, spike.PeakHourFactor);
        Assert.Null(partial.Volume);
        Assert.False(ranked.Shortened);
    }

    [Fact]
    public void ZeroIsEligibleWithoutAWinner()
    {
        var zero = MovementHistory.Summarize(Day, new int[96], 96, []);
        var month = MovementHistory.Rank(Key, Day, [zero], Day, Day.AddDays(1));
        Assert.True(month.Shortened);
        Assert.Equal(1, month.CompleteDays);
        Assert.Equal(0, zero.Volume);
        Assert.Null(zero.PeakHourFactor);
        Assert.Null(month.HighestHour);
        Assert.Null(month.BusiestDay);
    }

    [Theory]
    [InlineData(3, 9)]
    [InlineData(11, 2)]
    public void ClockChangesAreIneligible(int month, int day)
    {
        Assert.Null(MovementHistory.Summarize(new DateTime(2025, month, day), new int[96], 96, []).Volume);
    }

    [Fact]
    public void ZeroTotalsAreEligibleOnlyWithAllQuartersPresent()
    {
        var zero = MovementHistory.Summarize(Day, new int[96], 96, []);
        var missing = MovementHistory.Summarize(Day, new int[96], 95, ["Missing detector interval"]);
        Assert.Equal(0, zero.Volume);
        Assert.Null(missing.Volume);
        Assert.Null(zero.PeakHourFactor);
    }
}
