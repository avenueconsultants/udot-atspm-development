// #region license
// Copyright 2026 Utah Departement of Transportation
// for WebUI - types.ts
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//http://www.apache.org/licenses/LICENSE-2.
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
// #endregion
import { ToolType } from '@/features/charts/common/types'
import { RawPurdueCoordinationDiagramData } from '@/features/charts/purdueCoordinationDiagram/types'

export interface LinkPivotAdjustmentOptions {
  startDate: string
  endDate: string
  startTime: string
  endTime: string
  routeId: string
  cycleLength: number
  daysOfWeek: number[]
  direction: 'Downstream' | 'Upstream'
  bias: number
  biasDirection: 'Downstream' | 'Upstream'
}

export interface LinkPivotPcdOptions {
  startDate: string
  endDate: string
  startTime: string
  endTime: string
  locationIdentifier: string
  downstreamLocationIdentifier: string
  downstreamApproachDirection: string
  upstreamApproachDirection: string
  delta: number
}

export type LinkPivotOptions = LinkPivotAdjustmentOptions | LinkPivotPcdOptions

export interface LinkPivotComponentDto {
  locationIdentifier: string
  downstreamLocationIdentifier: string
  downstreamApproachDirection: string
  upstreamApproachDirection: string
  delta: number
}

export interface AdjustmentDto {
  linkNumber: number
  locationIdentifier: string
  location: string
  delta: number | null
  existingOffset: number | null
  adjustment: number | null
}

export interface ApproachLinksDto {
  locationIdentifier: string
  location: string
  upstreamApproachDirection: string
  downstreamLocationIdentifier: string
  downstreamLocation: string
  downstreamApproachDirection: string
  paogUpstreamBefore: number | null
  paogUpstreamPredicted: number | null
  paogDownstreamBefore: number | null
  paogDownstreamPredicted: number | null
  aogUpstreamBefore: number | null
  aogUpstreamPredicted: number | null
  aogDownstreamBefore: number | null
  aogDownstreamPredicted: number | null
  delta: number | null
  resultChartLocation: null
  upstreamCombinedLocation: string
  downstreamCombinedLocation: string
  aogTotalBefore: number | null
  pAogTotalBefore: number | null
  aogTotalPredicted: number | null
  pAogTotalPredicted: number | null
  totalChartExisting: number | null
  totalChartPositiveChange: number | null
  totalChartNegativeChange: number | null
  totalChartRemaining: number | null
  upstreamChartExisting: number | null
  upstreamChartPositiveChange: number | null
  upstreamChartNegativeChange: number | null
  upstreamChartRemaining: number | null
  downstreamChartExisting: number | null
  downstreamChartPositiveChange: number | null
  downstreamChartNegativeChange: number | null
  downstreamChartRemaining: number | null
  totalChartName: string
  upstreamChartName: string
  downstreamChartName: string
  linkNumber: number
}

export interface CorridorSummary {
  totalAogDownstreamBefore: number | null
  totalPaogDownstreamBefore: number | null
  totalAogDownstreamPredicted: number | null
  totalPaogDownstreamPredicted: number | null
  totalAogUpstreamBefore: number | null
  totalPaogUpstreamBefore: number | null
  totalAogUpstreamPredicted: number | null
  totalPaogUpstreamPredicted: number | null
  totalAogBefore: number | null
  totalPaogBefore: number | null
  totalAogPredicted: number | null
  totalPaogPredicted: number | null
  totalChartExisting: number | null
  totalChartPositiveChange: number | null
  totalChartNegativeChange: number | null
  totalChartRemaining: number | null
  totalUpstreamChartExisting: number | null
  totalUpstreamChartPositiveChange: number | null
  totalUpstreamChartNegativeChange: number | null
  totalUpstreamChartRemaining: number | null
  totalDownstreamChartExisting: number | null
  totalDownstreamChartPositiveChange: number | null
  totalDownstreamChartNegativeChange: number | null
  totalDownstreamChartRemaining: number | null
}

export interface RawLinkPivotData extends CorridorSummary {
  adjustments: AdjustmentDto[]
  approachLinks: ApproachLinksDto[]
}

export interface RawLinkPivotForTsdData {
  direction: 'Primary' | 'Opposing'
  data: RawLinkPivotData
}

export interface RawLinkPivotPcdData
  extends RawExistingPcdData,
    RawPredictedPcdData {}

export interface RawExistingPcdData {
  existingTotalAOG: number
  existingTotalPAOG: number | null
  existingVolume: number
  pcdExisting: RawPurdueCoordinationDiagramData[]
}

export interface RawPredictedPcdData {
  predictedTotalAOG: number
  predictedTotalPAOG: number | null
  predictedVolume: number
  pcdPredicted: RawPurdueCoordinationDiagramData[]
}

export interface RawLpPcdData {
  totalAog: number
  totalPAog: number | null
  volume: number
  pcd: RawPurdueCoordinationDiagramData[]
}

export interface RawLinkPivotPcdResponse {
  type: ToolType.LpPcd
  data: RawLinkPivotPcdData
}
