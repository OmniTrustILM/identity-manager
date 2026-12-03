export {
    Archive as ArchivedIcon,
    Ban as RevokedIcon,
    CircleX as ExpiredIcon,
    Hourglass as ExpiringIcon,
    AlarmClock as AlarmIcon,
    CloudUpload as AddToIlmIcon,
    Bell as AskedIcon,
    AppWindow as OpenAppIcon,
    TriangleAlert as WarningIcon,
    BadgeCheck as ManagedIcon,
    BadgeCheck as CertificateSessionIcon,
    CircleMinus as NotInIlmIcon,
    Cloud as InIlmIcon,
    CloudOff as OfflineIcon,
    KeyRound as SignInKeyIcon,
    KeyRound as KeyIcon,
    Cpu as ChipIcon,
    FileKey as SoftwareKeyIcon,
    CreditCard as SmartCardIcon,
    Laptop as LaptopIcon,
    Search as SearchIcon,
    Monitor as MonitorIcon,
    RefreshCw as SyncIcon,
    CircleAlert as ProblemIcon,
    CircleCheck as FineIcon,
    Link as ConnectionIcon,
    Info as InfoIcon,
    ChevronsUpDown as SelectIcon,
    ChevronRight as NextIcon,
    LayoutGrid as OverviewIcon,
    LoaderCircle as BusyIcon,
    Lock as LockIcon,
    Eye as ShowIcon,
    EyeOff as HideIcon,
    Plus as PlusIcon,
    ExternalLink as ExternalIcon,
    Check as CheckIcon,
    ChevronDown as DropdownIcon,
    FileText as FileIcon,
    Inbox as RequestsIcon,
    Settings as SettingsIcon,
    CircleUser as PersonIcon,
    UserCheck as ApprovalIcon,
    FilePlus as PreparedIcon,
    FileX as EndedIcon,
    type LucideIcon as Icon,
} from 'lucide-react';
import { createLucideIcon } from 'lucide-react';
import type { SVGProps } from 'react';

/** A certificate with its ribbon. */
export const CertificateIcon = createLucideIcon('certificate', [
    ['rect', { x: '3', y: '4', width: '18', height: '12', rx: '2', key: 'card' }],
    ['path', { d: 'M7 8.5h6M7 11.5h4', key: 'lines' }],
    ['circle', { cx: '16.5', cy: '11', r: '2', key: 'seal' }],
    ['path', { d: 'M15.2 13v6l1.3-1 1.3 1v-6', key: 'ribbon' }],
]);

/** The OmniTrust mark, in its brand colours whatever the scheme; decorative, beside the product name. */
export function AppIcon(props: Readonly<SVGProps<SVGSVGElement>>) {
    return (
        <svg aria-hidden="true" viewBox="0 0 78.9 78.9" xmlns="http://www.w3.org/2000/svg" {...props}>
            <path
                fill="#B3B3B4"
                d="M59.62 25.15c2.88 4.04 4.59 8.97 4.59 14.3 0 13.65-11.11 24.76-24.76 24.76s-24.76-11.11-24.76-24.76c0-5.33 1.71-10.26 4.59-14.3l-10.48-10.48c-5.49 6.78-8.8 15.4-8.8 24.78 0 21.75 17.7 39.45 39.45 39.45s39.45-17.7 39.45-39.45c0-9.38-3.31-18-8.8-24.78l-10.48 10.48z"
            />
            <path
                fill="#0073CF"
                d="M46.8 46.8v-30.99c2.83 0.88 5.45 2.26 7.75 4.03l10.44-10.44c-6.9-5.85-15.81-9.4-25.54-9.4s-18.64 3.55-25.53 9.41l10.44 10.44c2.3-1.77 4.91-3.15 7.75-4.03v30.99h14.69z"
            />
        </svg>
    );
}
