import { type ReactNode, useId } from 'react';
import { IconTile } from '../components/IconTile/IconTile';
import { SectionHeading } from '../components/SectionHeading/SectionHeading';
import type { Tone } from '../components/tone';
import type { Icon } from '../design-system/icons';

/** The class of a button that sits in a row; give it a look of its own. */
export const rowButton = 'h-control shrink-0 rounded-control px-s3 text-body disabled:opacity-disabled';

/** The class of the main button of a row. */
export const primaryButton = `${rowButton} bg-accent text-on-accent`;

/** The class of a button of a row that is not the main one. */
export const secondaryButton = `${rowButton} border border-button-edge bg-button text-primary`;

/** A titled panel of rows; `note` is shown under the panel. */
export function Group({ title, children, note }: Readonly<{ title: string; children: ReactNode; note?: ReactNode }>) {
    const id = useId();
    return (
        <section aria-labelledby={id} className="flex flex-col gap-s2">
            <SectionHeading id={id} title={title} />
            <ul className="flex flex-col rounded-panel border border-panel-edge bg-panel p-s1">{children}</ul>
            {note}
        </section>
    );
}

interface GroupRowProps {
    icon: Icon;
    tone: Tone;
    name: string;
    /** The second line, under the name. */
    detail: string;
    detailTone?: string;
    /** What the row says at its end, before the buttons; in a narrow container it moves under the second line. */
    meta?: ReactNode;
    metaTone?: string;
    buttons?: ReactNode;
}

/** A card row of a group: the tile, the name with its second line, a note and the buttons at the end. */
export function GroupRow({
    icon,
    tone,
    name,
    detail,
    detailTone = 'text-secondary',
    meta,
    metaTone = 'text-secondary',
    buttons,
}: Readonly<GroupRowProps>) {
    return (
        <li className="group flex items-center gap-s3 px-s2">
            <IconTile icon={icon} tone={tone} />
            <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-s3 border-b border-separator py-s2 group-last:border-b-0 @max-2xl:grid-cols-[minmax(0,1fr)_auto] @max-2xl:gap-x-s2 @max-2xl:gap-y-s1">
                <span className="flex min-w-0 flex-col">
                    <span title={name} className="truncate text-body font-semibold text-primary">
                        {name}
                    </span>
                    <span title={detail} className={`truncate text-caption ${detailTone}`}>
                        {detail}
                    </span>
                </span>
                {meta && (
                    <span
                        className={`text-caption ${metaTone} ${buttons ? '' : 'col-span-2 text-right @max-2xl:text-left'} @max-2xl:col-start-1 @max-2xl:row-start-2 @max-2xl:self-start`}
                    >
                        {meta}
                    </span>
                )}
                {buttons && (
                    <span className="col-start-3 flex items-center gap-s2 @max-2xl:col-start-2 @max-2xl:row-span-2 @max-2xl:row-start-1">
                        {buttons}
                    </span>
                )}
            </div>
        </li>
    );
}
