import type { ReactNode } from 'react';

interface FactRowProps {
    label: string;
    children: ReactNode;
}

/** One label and value pair; place it inside a `<dl>`. */
export function FactRow({ label, children }: Readonly<FactRowProps>) {
    return (
        <div className="flex gap-s3 py-s1">
            <dt className="w-label-column shrink-0 @max-xs:w-label-column-compact text-body text-secondary">{label}</dt>
            <dd className="min-w-0 flex-1 select-text break-words text-body text-primary">{children}</dd>
        </div>
    );
}
