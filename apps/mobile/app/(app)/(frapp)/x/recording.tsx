import { useLocalSearchParams } from "expo-router";
import { RECORDING_SCREEN_WORDS } from "@repo/hooks/meeting-capture";
import { RecordingScreen } from "@/frapp/minutes/recording";
import {
  RECORDING_EVENT_PARAM,
  RECORDING_MEETING_PARAM,
  RECORDING_START_PARAM,
} from "@/frapp/shell/places";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/**
 * Recording a meeting (#7282): `/x/recording?meeting=<minutes>`, pushed
 * from a meeting's Minutes bar (with `&record=1`) or the recording pill.
 */
export default function NewFrappRecording() {
  const params = useLocalSearchParams<{
    [RECORDING_MEETING_PARAM]?: string | string[];
    [RECORDING_START_PARAM]?: string | string[];
    [RECORDING_EVENT_PARAM]?: string | string[];
  }>();
  const meetingId = firstParam(params[RECORDING_MEETING_PARAM]);
  if (!meetingId) {
    return <EmptyLine line={RECORDING_SCREEN_WORDS.cantRecord} />;
  }
  return (
    <RecordingScreen
      key={meetingId}
      meetingId={meetingId}
      record={firstParam(params[RECORDING_START_PARAM]) === "1"}
      fromEvent={Boolean(firstParam(params[RECORDING_EVENT_PARAM]))}
    />
  );
}
