"use client";

import { chapterMarkStates } from "@repo/ui/states/chapter-mark";
import { ChapterMark } from "@repo/ui/web/chapter-mark";
import { MarkRow } from "@repo/ui/web/mark-row";
import { markRowStates } from "@repo/ui/states/mark-row";
import { ChapterTag } from "@repo/ui/web/chapter-tag";
import { chapterTagStates } from "@repo/ui/states/chapter-tag";
import { ChapterTile, ChapterTiles } from "@repo/ui/web/chapter-tile";
import { chapterTileStates } from "@repo/ui/states/chapter-tile";
import { SeasonCard } from "@repo/ui/web/season-card";
import { seasonCardStates } from "@repo/ui/states/season-card";
import { WarnStrip } from "@repo/ui/web/warn-strip";
import { warnStripStates } from "@repo/ui/states/warn-strip";
import { Button } from "@repo/ui/web/button";
import { FactBars } from "@repo/ui/web/fact";
import { FigureBars } from "@repo/ui/web/figures";
import { SaidCard } from "@repo/ui/web/said-card";
import { saidCardStates } from "@repo/ui/states/said-card";
import { UpvoteButton, UpvoteTile } from "@repo/ui/web/upvote";
import { upvoteStates } from "@repo/ui/states/upvote";
import { LiveDot } from "@repo/ui/web/live-dot";
import { liveDotStates } from "@repo/ui/states/live-dot";
import { DoneMark } from "@repo/ui/web/done-mark";
import { doneMarkStates } from "@repo/ui/states/done-mark";
import { Face } from "@repo/ui/web/face";
import { EditBadge } from "@repo/ui/web/edit-badge";
import { editBadgeStates } from "@repo/ui/states/edit-badge";
import { DriveMark } from "@repo/ui/web/drive-mark";
import { driveMarkStates } from "@repo/ui/states/drive-mark";
import { KindTile } from "@repo/ui/web/kind-tile";
import { kindTileStates } from "@repo/ui/states/kind-tile";
import { Swatch } from "@repo/ui/web/swatch";
import { swatchStates } from "@repo/ui/states/swatch";
import { CompareTable } from "@repo/ui/web/compare-table";
import { compareTableStates } from "@repo/ui/states/compare-table";
import { Sample, Samples } from "./gallery-kit";

/** Small marks: whose something is, and how it stands. */
export function Marks() {
  return (
    <Samples>
      {Object.entries(chapterMarkStates).map(([state, mark]) => (
        <Sample key={state} label={`a chapter’s mark: ${state}`}>
          <ChapterMark {...mark} />
        </Sample>
      ))}

      {Object.entries(markRowStates).map(([state, row]) => (
        <Sample key={state} label={`chapters’ marks in a row: ${state}`}>
          <MarkRow {...row} />
        </Sample>
      ))}

      {Object.entries(chapterTagStates).map(([state, { props }]) => (
        <Sample
          key={state}
          label={`whose chapter someone speaks for: ${state}`}
        >
          <ChapterTag {...props} />
        </Sample>
      ))}

      <Sample stack label="chapters as tiles, by how much each has sent">
        <ChapterTiles>
          {Object.entries(chapterTileStates).map(([state, tile]) => (
            <ChapterTile
              key={state}
              {...tile}
              onOpen={tile.track ? () => {} : undefined}
            />
          ))}
        </ChapterTiles>
      </Sample>

      {Object.entries(seasonCardStates).map(([state, season]) => (
        <Sample key={state} stack label={`a season: ${state}`}>
          <SeasonCard {...season} />
        </Sample>
      ))}

      {Object.entries(warnStripStates).map(([state, { answers, ...strip }]) => (
        <Sample key={state} stack label={`a strip on top of a page: ${state}`}>
          <WarnStrip
            {...strip}
            action={
              answers ? (
                <Button size="small" label={answers} track="gallery: strip" />
              ) : null
            }
          />
        </Sample>
      ))}

      {Object.entries(saidCardStates).map(([state, card]) => (
        <Sample key={state} stack label={`what someone said: ${state}`}>
          <SaidCard {...card} />
        </Sample>
      ))}

      {Object.entries(upvoteStates).map(([state, upvote]) => (
        <Sample key={state} label={`an upvote: ${state}`}>
          <UpvoteTile {...upvote} />
          <UpvoteButton {...upvote} />
        </Sample>
      ))}

      {Object.entries(liveDotStates).map(([state, props]) => (
        <Sample key={state} label={`a recording’s dot: ${state}`}>
          <LiveDot {...props} />
        </Sample>
      ))}

      {Object.entries(doneMarkStates).map(([state, props]) => (
        <Sample key={state} label={`a step: ${state}`}>
          <DoneMark {...props} />
        </Sample>
      ))}

      {Object.entries(editBadgeStates).map(([state, props]) => (
        <Sample key={state} label={`a pencil: ${state}`}>
          <span className="fr:relative">
            <Face name="Maya Chen" size="card" />
            <EditBadge {...props} />
          </span>
        </Sample>
      ))}

      {Object.entries(driveMarkStates).map(([state, props]) => (
        <Sample key={state} label={`Drive’s mark: ${state}`}>
          <DriveMark {...props} />
        </Sample>
      ))}

      {Object.entries(kindTileStates).map(([state, props]) => (
        <Sample key={state} label={`a kind on the calendar: ${state}`}>
          <KindTile {...props} />
        </Sample>
      ))}

      <Sample stack label="numbers and facts on their way">
        <FigureBars />
        <FactBars />
      </Sample>

      {Object.entries(swatchStates).map(([state, swatch]) => (
        <Sample key={state} label={`a color: ${state}`}>
          <span className="fr:w-control-large">
            <Swatch {...swatch} />
          </span>
        </Sample>
      ))}

      {Object.entries(compareTableStates).map(([state, table]) => (
        <Sample key={state} stack label={`two records side by side: ${state}`}>
          <CompareTable {...table} />
        </Sample>
      ))}
    </Samples>
  );
}
