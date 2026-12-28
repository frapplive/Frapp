"use client";

import {
  FindAdd,
  FindCard,
  FindPill,
  FindRow,
  FindWords,
  Opens,
} from "@repo/ui/web/find-card";
import { findCardStates } from "@repo/ui/states/find-card";
import { FrappLockup } from "@repo/ui/web/frapp-lockup";
import { frappLockupStates } from "@repo/ui/states/frapp-lockup";
import { InviteCard } from "@repo/ui/web/invite-card";
import { inviteCardStates } from "@repo/ui/states/invite-card";
import { Later } from "@repo/ui/web/start-later";
import { startLaterStates } from "@repo/ui/states/start-later";
import { MadeRows } from "@repo/ui/web/made-rows";
import { madeRowsStates } from "@repo/ui/states/made-rows";
import { Refused } from "@repo/ui/web/refused";
import { refusedStates } from "@repo/ui/states/refused";
import { Sample, Samples } from "./gallery-kit";

/** What the pages before the app are made of. */
export function Start() {
  return (
    <Samples>
      {Object.entries(frappLockupStates).map(([state, lockup]) => (
        <Sample key={state} label={`its crest and name: ${state}`}>
          <FrappLockup {...lockup} />
        </Sample>
      ))}
      {Object.entries(madeRowsStates).map(([state, made]) => (
        <Sample key={state} stack label={`what is being made: ${state}`}>
          <MadeRows {...made} />
        </Sample>
      ))}
      {Object.entries(startLaterStates).map(([state, later]) => (
        <Sample key={state} label={`later: ${state}`}>
          <Later {...later} onClick={() => {}} />
        </Sample>
      ))}
      {Object.entries(refusedStates).map(([state, refused]) => (
        <Sample key={state} label={`refused: ${state}`}>
          <Refused {...refused} />
        </Sample>
      ))}
      {Object.entries(inviteCardStates).map(([state, card]) => (
        <Sample key={state} stack label={`an invite link: ${state}`}>
          <InviteCard {...card} />
        </Sample>
      ))}
      <Sample stack label="what a search found, and adding what was typed">
        <FindCard
          lifted
          foot={
            <FindAdd
              track="gallery: add"
              label="Add Omega Tau"
              ruled
              onClick={() => {}}
            />
          }
        >
          {Object.entries(findCardStates).map(
            ([state, { words, pill }], at) => (
              <FindRow
                key={state}
                track="gallery: a line"
                label={state}
                ruled={at > 0}
                onClick={() => {}}
              >
                <FindWords {...words} />
                {pill ? <FindPill label={pill} /> : <Opens />}
              </FindRow>
            ),
          )}
        </FindCard>
      </Sample>
    </Samples>
  );
}
