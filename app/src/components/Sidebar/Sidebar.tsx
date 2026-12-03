import { type KeyboardEvent, useRef, useState } from 'react';
import { CertificateSessionIcon, PersonIcon } from '../../design-system/icons';
import type { Section } from '../../sections';
import { strings } from '../../strings';

/** Who is signed in: a person by username, or a certificate sign-in by the name of the ILM user. */
export interface Account {
    kind: 'person' | 'certificate';
    text: string;
}

interface SidebarProps {
    sections: Section[];
    /** An entry apart from the sections, at the bottom. */
    bottom?: Section;
    current: string;
    onSelect: (id: string) => void;
    /** Heads the list as a small label. */
    title?: string;
    /** Shown under the title. */
    account?: Account;
    /** A count next to an entry, by section id; zero or missing shows none. */
    counts?: Readonly<Record<string, number>>;
}

export function Sidebar({ sections, bottom, current, onSelect, title, account, counts }: Readonly<SidebarProps>) {
    const [focused, setFocused] = useState(current);
    const buttons = useRef<(HTMLButtonElement | null)[]>([]);
    const entries = bottom ? [...sections, bottom] : sections;

    const moveFocus = (event: KeyboardEvent, index: number) => {
        const last = entries.length - 1;
        const target = { ArrowDown: Math.min(index + 1, last), ArrowUp: Math.max(index - 1, 0), Home: 0, End: last }[event.key];
        if (target !== undefined) {
            event.preventDefault();
            buttons.current[target]?.focus();
        }
    };

    const entry = ({ id, label, icon: SectionIcon }: Section, index: number) => {
        const count = counts?.[id] ?? 0;
        return (
            <button
                key={id}
                ref={(button) => {
                    buttons.current[index] = button;
                }}
                type="button"
                tabIndex={id === focused ? 0 : -1}
                aria-current={id === current ? 'page' : undefined}
                onFocus={() => setFocused(id)}
                onKeyDown={(event) => moveFocus(event, index)}
                onClick={() => onSelect(id)}
                className="group flex h-control items-center gap-s2 rounded-control px-s3 text-left text-body text-primary hover:bg-row-hover aria-[current=page]:bg-row-current aria-[current=page]:font-medium motion-safe:transition-colors in-data-[os=windows]:h-button"
            >
                <SectionIcon aria-hidden className="size-icon shrink-0 text-secondary group-aria-[current=page]:text-accent" />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                {count > 0 && (
                    <span className="shrink-0 rounded-pill bg-accent px-s2 text-caption font-semibold text-on-accent">{count}</span>
                )}
            </button>
        );
    };

    return (
        <nav
            aria-label={strings.navigation}
            className="flex w-sidebar shrink-0 flex-col gap-s0 bg-transparent p-s2 in-data-[os=linux]:bg-sidebar in-data-[os=macos]:pt-titlebar"
        >
            {(title || account) && (
                <div className="flex flex-col gap-s0 px-s3 pb-s3 in-data-[os=macos]:pt-s4">
                    {title && <p className="text-caption font-semibold tracking-wider text-tertiary uppercase">{title}</p>}
                    {account && (
                        <p className="flex min-w-0 items-center gap-s2 text-body text-secondary">
                            {account.kind === 'person' ? (
                                <PersonIcon aria-hidden className="size-icon-small shrink-0" />
                            ) : (
                                <CertificateSessionIcon aria-hidden className="size-icon-small shrink-0" />
                            )}
                            <span className="truncate" title={account.text}>
                                {account.text}
                            </span>
                        </p>
                    )}
                </div>
            )}
            {sections.map((section, index) => entry(section, index))}
            {bottom && <div className="mt-auto flex flex-col border-t border-separator pt-s2">{entry(bottom, sections.length)}</div>}
        </nav>
    );
}
