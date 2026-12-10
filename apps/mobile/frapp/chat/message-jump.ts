/**
 * A jump to one message in the open conversation, on the phone (#6993). The
 * hook is shared with web in `@repo/hooks/message-jump` (#7585); the phone
 * passes `consumeNamed`, its own way of taking `message=` off the route.
 */
export {
  useMessageJump,
  type JumpLanding,
  type JumpNotice,
} from "@repo/hooks/message-jump";
