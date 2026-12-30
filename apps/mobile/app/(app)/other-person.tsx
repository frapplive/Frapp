import { useLocalSearchParams } from "expo-router";
import {
  CHAT_LINK_CHANNEL_PARAM,
  SHARED_NOT_FOUND_REFUSAL,
} from "@repo/validation";
import { OutsidePersonScreen } from "@/frapp/directory/outside-person-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import {
  OTHER_CHAPTER_PARAM,
  OTHER_PERSON_PARAM,
  REQUEST_PARAM,
} from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/** Someone at another chapter, pushed over what named them. */
export default function NewFrappOtherPerson() {
  const params = useLocalSearchParams<{
    [OTHER_PERSON_PARAM]?: string | string[];
    [OTHER_CHAPTER_PARAM]?: string | string[];
    [CHAT_LINK_CHANNEL_PARAM]?: string | string[];
    [REQUEST_PARAM]?: string | string[];
  }>();
  const userId = firstParam(params[OTHER_PERSON_PARAM]);
  const chapterId = firstParam(params[OTHER_CHAPTER_PARAM]);
  if (!userId || !chapterId) {
    return <GoneScreen line={SHARED_NOT_FOUND_REFUSAL} />;
  }
  return (
    <OutsidePersonScreen
      key={`${userId}:${chapterId}`}
      userId={userId}
      chapterId={chapterId}
      openIn={firstParam(params[CHAT_LINK_CHANNEL_PARAM])}
      openInRequest={firstParam(params[REQUEST_PARAM])}
    />
  );
}
