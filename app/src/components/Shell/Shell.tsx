import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppInfo } from '../../app-info';
import { onNavigate, onOpenSection, pendingNavigation, pendingSection } from '../../bridge';
import { NavigationContext, type Showing } from '../../navigation';
import type { Section } from '../../sections';
import { type Account, Sidebar } from '../Sidebar/Sidebar';

interface ShellProps {
    sections: Section[];
    /** The entry apart from the sections, at the bottom of the sidebar; the shell can be asked to open it. */
    bottom?: Section;
    /** Shown across the top of the content, above the section. */
    banner?: ReactNode;
    /** Who is signed in, under the product name in the sidebar. */
    account?: Account;
    /** Counts next to sidebar entries, by section id. */
    counts?: Readonly<Record<string, number>>;
}

export function Shell({ sections: given, bottom, banner, account, counts }: Readonly<ShellProps>) {
    const info = useAppInfo();
    const [current, setCurrent] = useState(given[0]?.id);
    const [showing, setShowing] = useState<Showing | null>(null);
    const seen = useRef(new Map<string, Section>());
    for (const section of given) {
        seen.current.set(section.id, section);
    }
    // A section that stops being offered while it is open stays, with its sidebar entry, until another is selected.
    const kept = current !== undefined && !given.some((section) => section.id === current) ? seen.current.get(current) : undefined;
    const sections = kept ? [...given, kept] : given;
    const entries = [...sections, ...(bottom ? [bottom] : [])];
    const open = entries.find((section) => section.id === current);
    // The tray asked for Requests before the inventory offered it; it opens once offered, unless the person moved on.
    const wantsRequests = useRef(false);
    const select = (id: string) => {
        wantsRequests.current = false;
        const entry = entries.find((section) => section.id === id);
        if (entry?.open) {
            entry.open();
        } else {
            setShowing(null);
            setCurrent(id);
        }
    };
    const hasOverview = given.some((section) => section.id === 'overview');
    const hasRequests = given.some((section) => section.id === 'requests');
    const hasCertificates = given.some((section) => section.id === 'certificates');
    // Read by the navigation callback, which can resolve after the render that created it.
    const requestsOffered = useRef(hasRequests);
    requestsOffered.current = hasRequests;
    const showCertificate = useCallback(
        (fingerprint: string) => {
            wantsRequests.current = false;
            if (hasCertificates) {
                setShowing((before) => ({ fingerprint, id: (before?.id ?? 0) + 1 }));
                setCurrent('certificates');
            }
        },
        [hasCertificates],
    );

    useEffect(() => {
        // The tray summary asks the window to show Overview or one certificate. The request is kept until taken, so a
        // click made before this listener exists still shows it. Once this effect is cleaned up the request is left for
        // the next one.
        let live = true;
        const take = () =>
            pendingNavigation()
                .then((to) => {
                    if (to) {
                        wantsRequests.current = to.to === 'requests' && !requestsOffered.current;
                    }
                    if (to?.to === 'certificate') {
                        showCertificate(to.fingerprint);
                    } else if (to?.to === 'requests' && requestsOffered.current) {
                        setShowing(null);
                        setCurrent('requests');
                    } else if (to && hasOverview) {
                        setShowing(null);
                        setCurrent('overview');
                    }
                })
                .catch(() => undefined);
        const listening = onNavigate(() => live && take())
            .then((stop) => {
                if (live) {
                    void take();
                }
                return stop;
            })
            .catch(() => () => undefined);
        return () => {
            live = false;
            void listening.then((stop) => stop());
        };
    }, [hasOverview, showCertificate]);
    useEffect(() => {
        if (hasRequests && wantsRequests.current) {
            wantsRequests.current = false;
            setShowing(null);
            setCurrent('requests');
        }
    }, [hasRequests]);
    const navigation = useMemo(() => ({ showing, showCertificate }), [showing, showCertificate]);

    useEffect(() => {
        if (!bottom || bottom.open) {
            return;
        }
        // The tray menu asks for the page this way; it is the only section it opens. The request is kept until taken,
        // so a click made before this listener exists still opens it. Once this effect is cleaned up the request is
        // left for the next one.
        let live = true;
        const take = () =>
            pendingSection()
                .then((id) => {
                    if (id === bottom.id) {
                        wantsRequests.current = false;
                        setCurrent(id);
                    }
                })
                .catch(() => undefined);
        const listening = onOpenSection(() => live && take())
            .then((stop) => {
                if (live) {
                    void take();
                }
                return stop;
            })
            .catch(() => () => undefined);
        return () => {
            live = false;
            void listening.then((stop) => stop());
        };
    }, [bottom]);

    return (
        <div className="flex h-screen">
            <Sidebar
                sections={sections}
                bottom={bottom}
                current={current ?? ''}
                onSelect={select}
                title={info.name}
                account={account}
                counts={counts}
            />
            <div className="flex min-w-0 flex-1 flex-col bg-surface in-data-[os=windows]:rounded-tl-window in-data-[os=windows]:border-t in-data-[os=windows]:border-l in-data-[os=windows]:border-panel-edge">
                {banner && <div className="in-data-[os=macos]:mt-titlebar">{banner}</div>}
                <main className={`flex-1 overflow-auto p-s5 ${banner ? '' : 'in-data-[os=macos]:pt-titlebar'}`}>
                    {open && (
                        <NavigationContext.Provider value={navigation}>
                            <open.Component />
                        </NavigationContext.Provider>
                    )}
                </main>
            </div>
        </div>
    );
}
