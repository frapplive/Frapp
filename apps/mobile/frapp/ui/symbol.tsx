import type { ComponentType } from "react";
import Svg, { Path } from "react-native-svg";
import type { LucideProps } from "lucide-react-native";
import Activity from "lucide-react-native/icons/activity";
import Archive from "lucide-react-native/icons/archive";
import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowLeftRight from "lucide-react-native/icons/arrow-left-right";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import AtSign from "lucide-react-native/icons/at-sign";
import Award from "lucide-react-native/icons/award";
import Ban from "lucide-react-native/icons/ban";
import Bell from "lucide-react-native/icons/bell";
import BellOff from "lucide-react-native/icons/bell-off";
import BellDot from "lucide-react-native/icons/bell-dot";
import BellRing from "lucide-react-native/icons/bell-ring";
import Blend from "lucide-react-native/icons/blend";
import BookOpen from "lucide-react-native/icons/book-open";
import Bot from "lucide-react-native/icons/bot";
import CalendarClock from "lucide-react-native/icons/calendar-clock";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import CalendarPlus from "lucide-react-native/icons/calendar-plus";
import CalendarX from "lucide-react-native/icons/calendar-x";
import Camera from "lucide-react-native/icons/camera";
import ChartNoAxesColumn from "lucide-react-native/icons/chart-no-axes-column";
import Check from "lucide-react-native/icons/check";
import CheckCheck from "lucide-react-native/icons/check-check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import Circle from "lucide-react-native/icons/circle";
import CircleCheck from "lucide-react-native/icons/circle-check";
import CircleDashed from "lucide-react-native/icons/circle-dashed";
import CircleExclamationPoint from "lucide-react-native/icons/circle-exclamation-point";
import CircleMinus from "lucide-react-native/icons/circle-minus";
import CirclePause from "lucide-react-native/icons/circle-pause";
import CirclePlay from "lucide-react-native/icons/circle-play";
import CircleQuestionMark from "lucide-react-native/icons/circle-question-mark";
import CircleX from "lucide-react-native/icons/circle-x";
import ClipboardCopy from "lucide-react-native/icons/clipboard-copy";
import ClipboardList from "lucide-react-native/icons/clipboard-list";
import Clock from "lucide-react-native/icons/clock";
import CloudExclamationPoint from "lucide-react-native/icons/cloud-exclamation-point";
import CloudOff from "lucide-react-native/icons/cloud-off";
import Coins from "lucide-react-native/icons/coins";
import Copy from "lucide-react-native/icons/copy";
import CopyPlus from "lucide-react-native/icons/copy-plus";
import CreditCard from "lucide-react-native/icons/credit-card";
import Dot from "lucide-react-native/icons/dot";
import Download from "lucide-react-native/icons/download";
import Droplet from "lucide-react-native/icons/droplet";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import ExternalLink from "lucide-react-native/icons/external-link";
import Eye from "lucide-react-native/icons/eye";
import EyeOff from "lucide-react-native/icons/eye-off";
import FaceSlightlySmiling from "lucide-react-native/icons/face-slightly-smiling";
import FaceSlightlySmilingPlus from "lucide-react-native/icons/face-slightly-smiling-plus";
import FileDown from "lucide-react-native/icons/file-down";
import FileSearch from "lucide-react-native/icons/file-search";
import FileSpreadsheet from "lucide-react-native/icons/file-spreadsheet";
import FileText from "lucide-react-native/icons/file-text";
import Flag from "lucide-react-native/icons/flag";
import Folder from "lucide-react-native/icons/folder";
import FolderInput from "lucide-react-native/icons/folder-input";
import FolderPlus from "lucide-react-native/icons/folder-plus";
import FolderUp from "lucide-react-native/icons/folder-up";
import Forward from "lucide-react-native/icons/forward";
import Gift from "lucide-react-native/icons/gift";
import Globe from "lucide-react-native/icons/globe";
import GraduationCap from "lucide-react-native/icons/graduation-cap";
import GripVertical from "lucide-react-native/icons/grip-vertical";
import Hammer from "lucide-react-native/icons/hammer";
import Hand from "lucide-react-native/icons/hand";
import Handshake from "lucide-react-native/icons/handshake";
import Hash from "lucide-react-native/icons/hash";
import Heart from "lucide-react-native/icons/heart";
import House from "lucide-react-native/icons/house";
import Image from "lucide-react-native/icons/image";
import ImagePlus from "lucide-react-native/icons/image-plus";
import Images from "lucide-react-native/icons/images";
import Info from "lucide-react-native/icons/info";
import Landmark from "lucide-react-native/icons/landmark";
import Laptop from "lucide-react-native/icons/laptop";
import Layers from "lucide-react-native/icons/layers";
import LayoutGrid from "lucide-react-native/icons/layout-grid";
import Lightbulb from "lucide-react-native/icons/lightbulb";
import Link from "lucide-react-native/icons/link";
import LinkBroken from "lucide-react-native/icons/link-broken";
import ListChecks from "lucide-react-native/icons/list-checks";
import ListFilter from "lucide-react-native/icons/list-filter";
import ListIndentDecrease from "lucide-react-native/icons/list-indent-decrease";
import ListIndentIncrease from "lucide-react-native/icons/list-indent-increase";
import ListPlus from "lucide-react-native/icons/list-plus";
import ListStart from "lucide-react-native/icons/list-start";
import ListX from "lucide-react-native/icons/list-x";
import LoaderCircle from "lucide-react-native/icons/loader-circle";
import Lock from "lucide-react-native/icons/lock";
import LogOut from "lucide-react-native/icons/log-out";
import Mail from "lucide-react-native/icons/mail";
import MapPin from "lucide-react-native/icons/map-pin";
import Maximize from "lucide-react-native/icons/maximize";
import Maximize2 from "lucide-react-native/icons/maximize-2";
import Megaphone from "lucide-react-native/icons/megaphone";
import Menu from "lucide-react-native/icons/menu";
import Merge from "lucide-react-native/icons/merge";
import MessageCircle from "lucide-react-native/icons/message-circle";
import MessageSquare from "lucide-react-native/icons/message-square";
import MessageSquarePlus from "lucide-react-native/icons/message-square-plus";
import MessageSquareOff from "lucide-react-native/icons/message-square-off";
import MessagesSquare from "lucide-react-native/icons/messages-square";
import Mic from "lucide-react-native/icons/mic";
import Minimize2 from "lucide-react-native/icons/minimize-2";
import Minus from "lucide-react-native/icons/minus";
import Monitor from "lucide-react-native/icons/monitor";
import Moon from "lucide-react-native/icons/moon";
import MoveHorizontal from "lucide-react-native/icons/move-horizontal";
import MoveVertical from "lucide-react-native/icons/move-vertical";
import NotebookText from "lucide-react-native/icons/notebook-text";
import Palette from "lucide-react-native/icons/palette";
import Paperclip from "lucide-react-native/icons/paperclip";
import Pause from "lucide-react-native/icons/pause";
import PawPrint from "lucide-react-native/icons/paw-print";
import Pencil from "lucide-react-native/icons/pencil";
import Phone from "lucide-react-native/icons/phone";
import Pin from "lucide-react-native/icons/pin";
import PinOff from "lucide-react-native/icons/pin-off";
import Pizza from "lucide-react-native/icons/pizza";
import Plane from "lucide-react-native/icons/plane";
import Play from "lucide-react-native/icons/play";
import Plus from "lucide-react-native/icons/plus";
import Presentation from "lucide-react-native/icons/presentation";
import Printer from "lucide-react-native/icons/printer";
import QrCode from "lucide-react-native/icons/qr-code";
import Repeat from "lucide-react-native/icons/repeat";
import Reply from "lucide-react-native/icons/reply";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import RotateCcwClock from "lucide-react-native/icons/rotate-ccw-clock";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import ScanSearch from "lucide-react-native/icons/scan-search";
import Search from "lucide-react-native/icons/search";
import Send from "lucide-react-native/icons/send";
import Settings from "lucide-react-native/icons/settings";
import Shapes from "lucide-react-native/icons/shapes";
import Share from "lucide-react-native/icons/share";
import Sheet from "lucide-react-native/icons/sheet";
import ShieldCheck from "lucide-react-native/icons/shield-check";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import Smartphone from "lucide-react-native/icons/smartphone";
import Sparkle from "lucide-react-native/icons/sparkle";
import SquareCheck from "lucide-react-native/icons/square-check";
import SquarePen from "lucide-react-native/icons/square-pen";
import Star from "lucide-react-native/icons/star";
import StarOff from "lucide-react-native/icons/star-off";
import Tag from "lucide-react-native/icons/tag";
import Tags from "lucide-react-native/icons/tags";
import TextAlignStart from "lucide-react-native/icons/text-align-start";
import ThumbsDown from "lucide-react-native/icons/thumbs-down";
import ThumbsUp from "lucide-react-native/icons/thumbs-up";
import Timer from "lucide-react-native/icons/timer";
import Trash from "lucide-react-native/icons/trash";
import Triangle from "lucide-react-native/icons/triangle";
import Undo2 from "lucide-react-native/icons/undo-2";
import Unplug from "lucide-react-native/icons/unplug";
import Upload from "lucide-react-native/icons/upload";
import User from "lucide-react-native/icons/user";
import UserCheck from "lucide-react-native/icons/user-check";
import UserMinus from "lucide-react-native/icons/user-minus";
import UserPlus from "lucide-react-native/icons/user-plus";
import Users from "lucide-react-native/icons/users";
import Volleyball from "lucide-react-native/icons/volleyball";
import Vote from "lucide-react-native/icons/vote";
import Wallet from "lucide-react-native/icons/wallet";
import WifiOff from "lucide-react-native/icons/wifi-off";
import Wrench from "lucide-react-native/icons/wrench";
import X from "lucide-react-native/icons/x";
import { GIF_GLYPH } from "@repo/chat-core/gif-layout";
import {
  FILLED_SYMBOLS,
  type SymbolName as IconName,
} from "@repo/theme/symbols";
import { color, size, text } from "@repo/theme/phone";

/**
 * The new Frapp's symbols on the phone, by meaning (`@repo/theme/symbols`),
 * drawn from Lucide's phone package so each is the very shape web draws
 * under the same name (`apps/web/frapp/ui/symbol.tsx`). Until 2026-12-14 the
 * phone drew Feather, which lacks many shapes, so meanings borrowed the
 * nearest one (Appearance drew Edit's pencil, Pin a map pin, Flag Report's
 * flag; Paul, 2026-12-14). This is the one file in the phone's new tree that
 * imports an icon set (`packages/eslint-config/ui-rules.js`), and
 * `symbol.spec.tsx` checks each name draws the icon the register names.
 *
 * `gif` is the one drawn here: Lucide has no GIF mark, so it is web's own,
 * from `@repo/chat-core/gif-layout`.
 */
type LucideIcon = ComponentType<LucideProps>;

const ICON: Record<IconName, LucideIcon> = {
  back: ChevronLeft,
  open: ChevronRight,
  expand: ChevronDown,
  collapse: ChevronUp,
  close: X,
  more: Ellipsis,
  plus: Plus,
  minus: Minus,
  search: Search,
  opens: ExternalLink,
  goTo: ArrowRight,
  arrowUp: ArrowUp,
  arrowDown: ArrowDown,
  expandPane: Maximize2,
  collapsePane: Minimize2,
  fullScreen: Maximize,
  wide: MoveHorizontal,
  dragAcross: MoveHorizontal,
  dragUpDown: MoveVertical,
  handle: Menu,
  grip: GripVertical,
  home: House,
  grid: LayoutGrid,
  filter: ListFilter,
  check: Check,
  readAll: CheckCheck,
  select: SquareCheck,
  unread: Circle,
  presence: Circle,
  dot: Dot,
  chat: MessageCircle,
  calendar: CalendarDays,
  messages: Send,
  message: Send,
  profile: User,
  channel: Hash,
  people: Users,
  folder: Folder,
  photos: Images,
  recruitment: Handshake,
  council: Landmark,
  school: GraduationCap,
  settings: Settings,
  news: Gift,
  notifications: Bell,
  notificationsOff: BellOff,
  suggested: Sparkle,
  history: RotateCcwClock,
  conversations: MessagesSquare,
  edit: Pencil,
  appearance: Palette,
  status: FaceSlightlySmiling,
  idle: Moon,
  roles: Tags,
  leave: LogOut,
  undo: Undo2,
  adjust: SlidersHorizontal,
  phoneApp: Smartphone,
  web: Monitor,
  desktopApp: Laptop,
  browser: Globe,
  phone: Phone,
  email: Mail,
  qrCode: QrCode,
  verified: ShieldCheck,
  public: Globe,
  everyone: Globe,
  compose: SquarePen,
  send: ArrowUp,
  reply: Reply,
  thread: MessageSquare,
  forward: Forward,
  copy: Copy,
  duplicate: CopyPlus,
  link: Link,
  unlink: LinkBroken,
  disconnect: Unplug,
  pin: Pin,
  unpin: PinOff,
  pinToTop: ListStart,
  unpinFromTop: ListX,
  markUnread: Mail,
  mention: AtSign,
  react: FaceSlightlySmilingPlus,
  tag: Tag,
  report: Flag,
  mute: MessageSquareOff,
  block: Ban,
  timeOut: Timer,
  hide: EyeOff,
  viewAs: Eye,
  follow: BellRing,
  /** Nudge someone about their task (#8003). */
  nudge: BellDot,
  unfollow: BellOff,
  remind: Clock,
  remindAt: CalendarClock,
  announcement: Megaphone,
  attachment: Paperclip,
  mic: Mic,
  camera: Camera,
  photo: Image,
  addPhoto: ImagePlus,
  star: Star,
  unstar: StarOff,
  poll: ChartNoAxesColumn,
  vote: Vote,
  signup: ClipboardList,
  thumbsUp: ThumbsUp,
  thumbsDown: ThumbsDown,
  thinkHarder: Lightbulb,
  thinking: LoaderCircle,
  bot: Bot,
  event: CalendarDays,
  addToCalendar: CalendarPlus,
  removeDate: CalendarX,
  findTime: CalendarClock,
  task: ListChecks,
  addToAgenda: ListPlus,
  place: MapPin,
  repeat: Repeat,
  description: TextAlignStart,
  time: Clock,
  minutes: NotebookText,
  document: FileText,
  records: FileSearch,
  attendance: UserCheck,
  start: CirclePlay,
  tabled: CirclePause,
  indent: ListIndentIncrease,
  outdent: ListIndentDecrease,
  merge: Merge,
  suggestions: MessageSquarePlus,
  building: Hammer,
  scan: ScanSearch,
  done: CircleCheck,
  waiting: Clock,
  excused: CircleMinus,
  absent: CircleX,
  problem: CircleExclamationPoint,
  notStarted: CircleDashed,
  help: CircleQuestionMark,
  details: Info,
  lock: Lock,
  offline: WifiOff,
  notSynced: CloudExclamationPoint,
  cloudOff: CloudOff,
  unavailable: CircleMinus,
  possibleDuplicate: Blend,
  upload: Upload,
  download: Download,
  exportPdf: FileDown,
  print: Printer,
  sheet: FileSpreadsheet,
  copyForSheets: ClipboardCopy,
  spreadsheet: Sheet,
  slides: Presentation,
  newFolder: FolderPlus,
  moveToFolder: FolderInput,
  upFolder: FolderUp,
  drive: Triangle,
  share: Share,
  archive: Archive,
  delete: Trash,
  retry: RotateCcw,
  restart: RotateCw,
  switchChapter: ArrowLeftRight,
  tool: Wrench,
  customTint: Droplet,
  tier: Layers,
  invite: UserPlus,
  removeMember: UserMinus,
  person: User,
  points: Award,
  gavePoints: Star,
  starred: Star,
  dues: Wallet,
  adjustPoints: Coins,
  billing: CreditCard,
  study: BookOpen,
  hours: Clock,
  activity: Activity,
  reports: ChartNoAxesColumn,
  checkIn: SquareCheck,
  play: Play,
  pause: Pause,
  frequent: Clock,
  smileys: FaceSlightlySmiling,
  bodies: Hand,
  nature: PawPrint,
  food: Pizza,
  travel: Plane,
  activities: Volleyball,
  objects: Lightbulb,
  symbols: Heart,
  flags: Flag,
  otherEmoji: Shapes,
};

export type SymbolName = IconName | "gif";

const SIZE = {
  /** Inside a face's corner badge: its caption type's size, as web's `1em`. */
  badge: text("caption").fontSize,
  small: size.iconSmall,
  regular: size.icon,
  large: size.iconLarge,
  back: size.iconBack,
  /** Alone over a screen's one answer: You're here. */
  answer: size.faceLarge,
} as const;

/** Lucide's line weight, which the GIF mark keeps at its own. */
const STROKE = 2;

/**
 * One symbol. Decorative by default: the control or the row it sits in
 * carries the words, so a screen reader skips the glyph.
 */
export function Symbol({
  name,
  size: step = "regular",
  tint = color.text,
}: {
  name: SymbolName;
  size?: keyof typeof SIZE;
  /** A colour token; the text colour when not given. */
  tint?: string;
}) {
  if (name === "gif") {
    return (
      <Svg
        width={SIZE[step]}
        height={SIZE[step]}
        viewBox="0 0 24 24"
        fill="none"
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        <Path
          d={GIF_GLYPH.paths.join("")}
          stroke={tint}
          fill="none"
          strokeWidth={GIF_GLYPH.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  const Icon = ICON[name];
  const filled = FILLED_SYMBOLS.includes(name);
  return (
    <Icon
      size={SIZE[step]}
      color={tint}
      // A line over the fill would show twice as strong in a see-through tint.
      strokeWidth={filled ? 0 : STROKE}
      fill={filled ? tint : "none"}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
