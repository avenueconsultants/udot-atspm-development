# Turning Movement Counts Design

## Purpose

Support historical turning movement analysis at any intersection statewide. For each requested movement and date range, show detailed counts, the busiest day in each month and the highest hour. Explain where detector assignments or data gaps limit the answer.

## Current Behavior

[`TurningMovementCountReportService`](../Atspm/ReportApi/ReportServices/TurningMovementCountReportService.cs) uses one location version as of the request start for the entire report. Within that version's direction, lane type and movement group it orders by detector ID and corrects event 82 once per channel. Table peak volumes refer to the **intersection vehicle peak**, which can differ from each movement's own peak.

The caller passes the requested bounds to [`EventLogEFRepositoryBase`](../Atspm/Infrastructure/Repositories/EventLogRepositories/EventLogEFRepositoryBase.cs). It reads overlapping compressed blocks, then [`EventLogSpecification`](../Atspm/Application/Specifications/EventLogsSpecifications.cs) filters timestamps inclusively through the end. Neither layer adds padding. The later ±12-hour plan filter cannot retrieve events outside that read.

[`EventAggregationHostedService`](../Atspm/Infrastructure/Services/HostedServices/EventAggregationHostedService.cs) builds 15-minute segments and [selects the latest active version](../Atspm/Infrastructure/Extensions/ILocationRepositoryExtensions.cs) starting on or before the supplied aggregation date, normally local midnight. It uses that selection all day. [`AggregateDetectorEventsStep`](../Atspm/Application/Analysis/WorkflowSteps/AggregateDetectorEventsStep.cs) counts raw event 82 timestamps for every detector on every approach. It can emit zero for every segment even with empty input. [`AggregateSignalEventsStep`](../Atspm/Application/Analysis/WorkflowSteps/AggregateSignalEventsStep.cs) counts all location Indiana events per segment.

The following proposals preserve the default detailed log view. Reading correction padding and using the effective configuration throughout the range intentionally fix counts at boundaries and across version changes.

## Report Controls

Place a manual **Count source** selector above the calendar. The duration hints are guidance only.

| Choice | Calendar category | Calendar type |
| --- | --- | --- |
| Event logs (≈ 1 day) | `raw` | `IndianaEvent` |
| Detector activation aggregates (≈ > 1 day) | `aggregation` | `DetectorEventCountAggregation` |

Default to event logs. Neither source has a date cap. Never switch automatically, fill gaps from the other source or retry against it. Warn about expensive requests and allow cancellation.

The shared [performance measures page](../Atspm/WebUI/src/pages/performance-measures/index.tsx) uses `useMissingDays`. Switch only the TMC calendar to [`useDayAvailability`](../Atspm/WebUI/src/features/dataAvailability/useDayAvailability.ts) with the selected category and type. Keep other charts unchanged. The hook already rejects stale responses but uses boolean `hasData` and returns an empty list on errors. Expose request status so TMC can show present or missing after a successful lookup and unknown while pending, failed or indeterminate. Refresh on source changes without clearing dates. Presence says nothing about movement coverage or zero traffic.

An independent **Report view** selector offers **Detailed counts** (default) and **Monthly peak summary** with either source. Keep direction, lane, movement and `CombineThruRight` settings across views. Offer all days, weekdays, weekends and individual days of the week. Default to all days. Apply filters before ranking and show the selected scope.

## Proposed Monthly Peak Summary

Group by local year-month, approach direction, lane type and movement group. Treat stored timestamps as controller-local wall time without conversion. Use half-open intervals `[start, end)`. The timestamps carry no offset to distinguish repeated hours. Exclude fall-back days as ambiguous and spring-forward days as incomplete under the proposed 96-quarter rule.

1. For each selected full local day, sum covered intervals for the daily total. Evaluate rolling 60-minute windows starting every 15 minutes from local midnight, entirely within that day. Sum four consecutive, complete 15-minute quarters. Use the earliest start on ties.
2. Rank complete days by **daily total** descending, then earliest date. Show the winner with weekday, date, daily volume, its peak start and end, hour volume and peak hour factor. Allow expansion to the ranked days.
3. Separately show the **highest hour in the month** across eligible days, with its date, time and volume. Break equal volumes by earliest instant. The busiest day and highest hour may differ. Mark ties and retain tied candidates in the breakdown.
4. Calculate peak hour factor as `hour volume / (4 × largest quarter volume)`, rounded to two decimals with .NET midpoint-to-even rounding. A covered zero day has total zero and no peak time or factor. If all eligible days are zero, show zero traffic without naming a winner.

Show complete days out of selected days, covered versus expected intervals and exclusion reasons per movement. Exclude partial boundary days, gaps, uncertain mappings and unknown coverage from both rankings. Keep observed counts available in detail. Label incomplete results “Highest among complete days” and identify shortened months. With no eligible days, show insufficient coverage and null statistics.

Select either winning date to open Detailed counts for that local day, highlight the movement's winning window and retain the source, filters and original range for Back. Keep the detailed intersection peak separately labeled.

## Proposed Count Pipeline

Use two readers feeding one interval calculator in `Application/Business/TurningMovementCounts`. Process long ranges in cancellable chunks with bounded memory. Carry boundary data across chunks and assign each interval once.

### Check measurability before bulk reads

Before reading counts, evaluate each requested movement across every applicable configuration version. Record which spans are separately measurable, combined only, missing or ambiguous. Return reasons for unmeasurable spans and continue with eligible movements and spans. If none qualify, skip the bulk read and report the configuration limitation.

### Resolve the version before the channel

The [standard transfer mapping](../Atspm/DatabaseInstaller/Services/TransferConfigCommandHostedService.cs) assigns **Lane-by-lane Count** to Turning Movement Counts (metric 5). Approach Volume (metric 7) supports both **Advanced Count** and **Lane-by-lane Count**. Both readers must use the same TMC eligibility from the effective configuration.

1. For the string `LocationIdentifier`, load the version in effect at the start and all subsequent changes. Split at each effective start. For each interval select the latest applicable version starting at or before it. Flag absent, deleted or ambiguous configurations. [Version creation](../Atspm/Application/Extensions/LocationRepositoryExtensions.cs) resets approach and detector IDs. Never select a version by ID.
2. Traverse only that version's approaches and their metric 5 detectors. Require `detector.ApproachId == approach.Id`. Map log channels through those detectors. For aggregates require the same location and interval plus **both** `row.ApproachId == approach.Id` and `row.DetectorPrimaryId == detector.Id` on that approach. Never substitute an older ID or join an unmatched row by channel.
3. Only then group by direction, lane type and movement, including any requested combination. Count equivalent channel duplicates once within that version and group. Detector ID may break a tie only among equivalent rows there. Conflicting assignments, offsets, latencies or duplicate counts invalidate the affected interval. Never infer an exclusive turn from a shared lane.
4. A midnight change starts a new aggregation day. For a mid-day change, split logs at the change and exclude the affected movement's aggregate day from ranking if its expected IDs or mapping change. Show only correctly matched whole quarters in detail. Flag straddling quarters and stale midnight IDs as unavailable until correctly regenerated. Never carry the midnight mapping forward past its validity.

### Read and align intervals

- **Logs.** Apply `shift = GetOffset() milliseconds − LatencyCorrection seconds` once to event 82. Check both settings even near the stop bar, where they may be zero. Read early by the largest positive shift and late by the magnitude of the most negative shift, including adjacent versions. Resolve the physical channel at the raw timestamp, then bin corrected timestamps within the request. If a correction crosses an incompatible reassignment, flag the affected interval rather than counting it twice or moving it to a different turn. Padding and the inclusive repository end cannot establish in-range activity.
- **Aggregates.** Call `IDetectorEventCountAggregationRepository.GetAggregationsBetweenDates(locationIdentifier, start, end)` with quarter-aligned chunks because it returns contained rows. Sum matched `EventCount` values in stored time without offset or latency adjustment. Require whole, nonoverlapping 15-minute segments with quarter-aligned endpoints. Allow 15, 30 or 60-minute bins. Reject 5 minutes and misaligned requests with supported alternatives. Never prorate or reconstruct minutes. Check historical files for incompatible widths and boundary behavior.
- **Statistics.** Preserve detailed vehicle peak starts at request-relative `BinSize` steps. Generalize [`TurningMovementCountsStatistics`](../Atspm/Application/Business/TurningMovementCounts/TurningMovementCountsStatistics.cs) to sum exact intervals. Use four actual quarters within the winning hour regardless of display bin. Return a null factor with a reason if quarters cannot be resolved.
- **Plans.** Use `PlanService` separately for detailed overlays. When plan events are needed, explicitly request the full ±12-hour context for event 131. Missing plans must not suppress counts. Skip overlays for summaries.

### Quarter coverage

Use the selected source alone for counts. For aggregates, require a correctly matched row for every required detector in the quarter. A stored zero counts even if aggregation filled a controller gap. A missing or ambiguous entry leaves the quarter incomplete. Do not consult signal totals, raw logs or detector health to validate stored counts. Revisit this assumption if aggregation semantics change.

For Event logs, a quarter with events and no matching activations counts as zero. A quarter without events or corrected hits is missing. Plan events fetched separately for detailed overlays never supply coverage.

Require all 96 quarters for daily rankings and averages. Weight averages by eligible days, including zero days. Partial days can show observed peak windows and factors for four consecutive covered quarters. Keep exclusions visible and omit partial days from monthly rankings.

## API and UI

Extend `TurningMovementCountsOptions` with proposed `countSource`, `reportView` and `includedDaysOfWeek` fields. Use Sunday = 0 through Saturday = 6 for `includedDaysOfWeek`, matching .NET, JavaScript and the calendar hook. Omitted values mean logs, detail and all days. Validate enums, nonempty day selections, range and applicable bin alignment. Preserve existing detail fields and add optional summary rows, coverage, timing basis, warnings and the actual source used. Return explicit no-data states for valid empty requests. Surface read failures separately.

Regenerate the WebUI report client and update chart options, results, drill-down and exports. Bind finished report headings and all exports to the returned source and executed filters, even after controls change. Include units, coverage and timing warnings. Return compact daily statistics for summaries without the full chart series.

## Validation and Acceptance

Use synthetic locations, configuration histories and date ranges for core acceptance. Run the suite offline without any particular intersection, study period or downloaded dataset.

- Place calculator tests in `ApplicationTests/Business/TurningMovementCounts` with class traits `Category=Unit` and `Feature=ReportApi`. Cover distinct winners, ties, zero versus unknown, missing quarters, month boundaries, DST exclusions and Sunday/Saturday filters. Quarters 10, 20, 30 and 40 give volume 100 and factor 0.62 after rounding 0.625 to even.
- Check measurability across multiple versions before either reader runs. Verify that a shared lane cannot supply an exclusive movement, an entirely unmeasurable request skips bulk reads and partially measurable requests retain exclusion reasons.
- Check that a stored zero qualifies and a missing detector row excludes the day. Confirm aggregate summaries never read event logs or plans and detail can request plan context separately.
- Test version changes at midnight and mid-day, a reused channel with new IDs, a detector under the wrong approach, equivalent duplicates and conflicting corrections. Verify explicit repository padding, inclusive-end clipping, exact quarter boundaries, empty-input zeros, chunk overlap, unsupported bins and missing plans. Assert legacy defaults and no fallback between count sources.
- Use separate `Category=Integration`, `Feature=ReportApi` classes for workflow tests. Compare both readers on synthetic events and equivalent aggregates. Require parity for matching timing and configuration, and test expected differences when a correction crosses a boundary.
- Test all four UI combinations over short and multi-month ranges, stale calendar responses, retained dates, unknown versus missing versus zero, export labels and drill-down round trips. Account for every requested month, including those with no eligible days.

## Future Corridor Overview

Defer corridor implementation. A future overview would order intersections by `RouteLocation.Order`, resolve travel using `PrimaryDirectionId` and `OpposingDirectionId`, and reuse the same calculator per location. Show coverage beside each result. Navigate from corridor overview to intersection monthly summary to detailed counts, preserving route, travel direction, dates, day filters, movement settings and source on return.

## Appendix A — Region 4 validation

This is the first real-world integration case. The local analysis can answer Region 4 independently of the feature release. The study year, location identifier, detector mapping and historical availability remain unconfirmed. Utah has no daylight saving transition during the May–September study window.

0. **Check measurability first.** Confirm the study year and SR-9/SR-59 location identifier with Region 4. Before the bulk download, inspect every configuration effective May through September for dedicated northbound-to-westbound Lane-by-lane Count detection. Record measurable spans and shared or missing lanes. If none qualify, report that limitation immediately. If only some qualify, scope conclusions to those spans.
1. For local testing, download the full five months from [UDOT ATSPM](https://atspm.udot.utah.gov), May 1 through September 30 inclusive in local time. Obtain logs with correction context, detector and signal event aggregates, historical configuration and available health records. Document unavailable sources, dates, retention limits and processing gaps. Verify actual deployment mappings, midnight snapshots and quarter boundaries.
2. Independently calculate each source's monthly results locally before the feature is built. Compare complete overlapping days by channel, movement, quarter and total. Require equality with equivalent timing and configuration. Trace differences at corrected boundaries and version changes. Report Region 4's busiest day, its peak hour and the highest hour per month with dates, times, volumes, ties and coverage for all days and Saturdays alone. Highlight northbound to westbound and disclose insufficient coverage.
3. **Open question for Region 4.** Should Memorial Day, July 4, Pioneer Day and Labor Day be flagged or excluded? Until decided, include them according to their actual day of week.
4. Once the feature is available, compare both sources against the independent local results for all five months, including excluded days and reasons. Keep this case separate from core acceptance. Tag tests using downloaded fixtures with `Category=Integration`, `Feature=ReportApi` and `Requires=TestData`. Resolve fixtures relative to the test project.
