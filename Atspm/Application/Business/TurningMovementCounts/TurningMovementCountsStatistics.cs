#region license
// Copyright 2026 Utah Departement of Transportation
// for Application - Utah.Udot.Atspm.Business.TurningMovementCounts/TurningMovementCountsStatistics.cs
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

namespace Utah.Udot.Atspm.Business.TurningMovementCounts
{
    /// <summary>
    /// Computes peak hours from exact minute or quarter-hour counts.
    /// </summary>
    public static class TurningMovementCountsStatistics
    {
        public static double Factor(int volume, int peakQuarter) =>
            Math.Round(volume / (4.0 * peakQuarter), 2, MidpointRounding.ToEven);

        public static (KeyValuePair<DateTime, int>? PeakHour, double? PeakHourFactor) Calculate(
            IReadOnlyList<DataPointForInt> minuteVolumes, DateTime start, DateTime end, int binSize, int resolution = 1)
        {
            if (resolution is not (1 or 15) || binSize % resolution != 0)
                throw new ArgumentOutOfRangeException(nameof(resolution));
            var hour = 60 / resolution;
            var quarter = 15 / resolution;
            if (binSize <= 0 || binSize > 60 || 60 % binSize != 0)
                throw new ArgumentOutOfRangeException(nameof(binSize));

            if (end - start < TimeSpan.FromHours(1))
                return (null, null);

            var minutes = minuteVolumes
                .Where(v => v.Timestamp >= start && v.Timestamp < end)
                .GroupBy(v => v.Timestamp)
                .Select(g => new DataPointForInt(g.Key, g.Sum(v => v.Value)))
                .OrderBy(v => v.Timestamp)
                .ToList();
            var sums = new int[minutes.Count + 1];
            for (var i = 0; i < minutes.Count; i++)
                sums[i + 1] = sums[i] + minutes[i].Value;

            var bestIndex = -1;
            var bestSum = 0;
            for (var i = 0; i + hour <= minutes.Count; i++)
            {
                var candidate = minutes[i].Timestamp;
                if ((candidate - start).Ticks % TimeSpan.FromMinutes(binSize).Ticks != 0 ||
                    candidate.AddHours(1) > end ||
                    minutes[i + hour - 1].Timestamp != candidate.AddMinutes(60 - resolution))
                    continue;

                var count = sums[i + hour] - sums[i];
                if (count > bestSum)
                {
                    bestSum = count;
                    bestIndex = i;
                }
            }

            // Zero traffic has no meaningful peak hour or peak-hour factor.
            if (bestIndex < 0)
                return (null, null);

            var peakQuarter = Enumerable.Range(0, 4)
                .Max(q => sums[bestIndex + (q + 1) * quarter] - sums[bestIndex + q * quarter]);
            return (new KeyValuePair<DateTime, int>(minutes[bestIndex].Timestamp, bestSum),
                Factor(bestSum, peakQuarter));
        }
    }
}
