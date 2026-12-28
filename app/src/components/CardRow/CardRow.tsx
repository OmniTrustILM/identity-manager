import type { ReactNode } from 'react';
import type { Icon } from '../../design-system/icons';
import { IconTile } from '../IconTile/IconTile';
import type { Tone } from '../tone';

interface CardRowBodyProps {
    icon: Icon;
    tone: Tone;
    name: string;
    detail?: string;
    /** The class of the detail line. */
    detailTone?: string;
    /** Sits under the detail, e.g. what a renewal says. */
    status?: ReactNode;
    /** Sits inline after the name, e.g. a small marker. */
    nameExtra?: ReactNode;
    /** Right of the texts; in a narrow container (`@container` ancestor) it moves under them, left aligned. */
    trailing?: ReactNode;
    selected?: boolean;
}

interface CardRowProps extends CardRowBodyProps {
    /** Makes the row a button. */
    onSelect?: () => void;
    /** Accessible name of the button when the visible text is not enough. */
    label?: string;
}

/** The classes of the element that holds a row's body, for rows that are not buttons. */
export const cardRowClass = (selected: boolean) =>
    `flex w-full min-w-0 items-center gap-s3 rounded-control px-s2 text-left ${selected ? 'bg-row-current' : 'hover:bg-row-hover'}`;

/** The tile, the texts and the trailing content of a row, to put in an element of the caller's choice. */
export function CardRowBody({
    icon,
    tone,
    name,
    detail,
    detailTone = 'text-secondary',
    status,
    nameExtra,
    trailing,
    selected = false,
}: Readonly<CardRowBodyProps>) {
    return (
        <>
            <IconTile icon={icon} tone={tone} />
            <span
                className={`flex min-w-0 flex-1 items-center gap-s3 py-s2 @max-sm:flex-col @max-sm:items-stretch @max-sm:gap-s1 ${selected ? '' : 'border-b border-separator'}`}
            >
                <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex min-w-0 items-center gap-s1">
                        <span title={name} className="truncate text-body font-semibold text-primary">
                            {name}
                        </span>
                        {nameExtra}
                    </span>
                    {detail && (
                        <span title={detail} className={`truncate text-caption ${detailTone}`}>
                            {detail}
                        </span>
                    )}
                    {status}
                </span>
                {trailing && (
                    <span className="flex shrink-0 flex-col items-end whitespace-nowrap @max-sm:items-start @max-sm:whitespace-normal">
                        {trailing}
                    </span>
                )}
            </span>
        </>
    );
}

export function CardRow({ onSelect, label, ...body }: Readonly<CardRowProps>) {
    const className = cardRowClass(body.selected ?? false);
    const content = <CardRowBody {...body} />;

    // WebKit skips plain buttons when tabbing unless they carry a tabindex.
    if (onSelect) {
        return (
            <button
                type="button"
                tabIndex={0}
                aria-label={label}
                aria-current={body.selected || undefined}
                onClick={onSelect}
                className={className}
            >
                {content}
            </button>
        );
    }
    return <div className={className}>{content}</div>;
}
