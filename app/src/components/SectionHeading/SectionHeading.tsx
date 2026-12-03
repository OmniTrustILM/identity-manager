interface SectionHeadingProps {
    title: string;
    caption?: string;
    level?: 2 | 3;
    /** Lets a section name itself by this heading. */
    id?: string;
}

export function SectionHeading({ title, caption, level = 2, id }: Readonly<SectionHeadingProps>) {
    const Heading = level === 2 ? 'h2' : 'h3';
    return (
        <div className="flex flex-col gap-s0">
            <Heading id={id} className="text-title font-semibold text-primary">
                {title}
            </Heading>
            {caption && <p className="text-caption text-secondary">{caption}</p>}
        </div>
    );
}
