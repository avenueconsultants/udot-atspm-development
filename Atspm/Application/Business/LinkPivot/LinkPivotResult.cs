#region license
// Copyright 2026 Utah Departement of Transportation
// for Application - Utah.Udot.Atspm.Business.LinkPivot/LinkPivotResult.cs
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

namespace Utah.Udot.Atspm.Business.LinkPivot
{
    public class LinkPivotForTsd
    {
        public LinkPivotForTsd(string direction, LinkPivotResult data)
        {
            Direction = direction;
            Data = data;
        }

        public string Direction { get; set; }
        public LinkPivotResult Data { get; set; }

    }

    public class LinkPivotResult
    {

        public LinkPivotResult()
        {
            Adjustments = new List<LinkPivotAdjustment>();
            ApproachLinks = new List<LinkPivotApproachLink>();
        }

        public List<LinkPivotAdjustment> Adjustments { get; set; }
        public List<LinkPivotApproachLink> ApproachLinks { get; set; }

        //Summary Info
        public double? TotalAogDownstreamBefore { get; set; }

        public int? TotalPaogDownstreamBefore { get; set; }
        public double? TotalAogDownstreamPredicted { get; set; }
        public int? TotalPaogDownstreamPredicted { get; set; }
        public double? TotalAogUpstreamBefore { get; set; }
        public int? TotalPaogUpstreamBefore { get; set; }
        public double? TotalAogUpstreamPredicted { get; set; }
        public int? TotalPaogUpstreamPredicted { get; set; }
        public double? TotalAogBefore { get; set; }
        public int? TotalPaogBefore { get; set; }
        public double? TotalAogPredicted { get; set; }
        public int? TotalPaogPredicted { get; set; }

        //Total change chart
        public int? TotalChartExisting { get; set; }

        public int? TotalChartPositiveChange { get; set; }
        public int? TotalChartNegativeChange { get; set; }
        public int? TotalChartRemaining { get; set; }

        //Total upstream change chart
        public int? TotalUpstreamChartExisting { get; set; }

        public int? TotalUpstreamChartPositiveChange { get; set; }
        public int? TotalUpstreamChartNegativeChange { get; set; }
        public int? TotalUpstreamChartRemaining { get; set; }

        //Total downstream change chart
        public int? TotalDownstreamChartExisting { get; set; }

        public int? TotalDownstreamChartPositiveChange { get; set; }
        public int? TotalDownstreamChartNegativeChange { get; set; }
        public int? TotalDownstreamChartRemaining { get; set; }

        public void SetSummary()
        {
            (TotalChartExisting, TotalChartPositiveChange, TotalChartNegativeChange, TotalChartRemaining) =
                LinkPivotMath.ChartSegments(TotalPaogBefore, TotalPaogPredicted);
            (TotalUpstreamChartExisting, TotalUpstreamChartPositiveChange, TotalUpstreamChartNegativeChange, TotalUpstreamChartRemaining) =
                LinkPivotMath.ChartSegments(TotalPaogUpstreamBefore, TotalPaogUpstreamPredicted);
            (TotalDownstreamChartExisting, TotalDownstreamChartPositiveChange, TotalDownstreamChartNegativeChange, TotalDownstreamChartRemaining) =
                LinkPivotMath.ChartSegments(TotalPaogDownstreamBefore, TotalPaogDownstreamPredicted);
        }
    }
}
