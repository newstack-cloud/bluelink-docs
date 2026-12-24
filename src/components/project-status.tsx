import Link from 'fumadocs-core/link';
import type { ReactNode } from 'react';
import Logo from './logo';

export default function ProjectStatus() {
    return (
        <div className="mx-auto w-full max-w-3xl px-6 py-16 sm:py-24">
            <div className="logo-container">
                <Logo width={96} />
            </div>
            <p className="mt-8 inline-flex items-center gap-2 rounded-full border bg-fd-card px-3 py-1 text-sm font-medium">
                <span aria-hidden="true" className="size-2 rounded-full bg-amber-500" />
                Paused indefinitely since December 2026
            </p>
            <h1 className="mt-6 text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
                Bluelink is no longer in active development
            </h1>
            <p className="mt-6 text-pretty text-lg text-fd-muted-foreground">
                Bluelink is an infrastructure as code tool that models infrastructure as relationships: you link
                resources together, and it works out the permissions, networking and configuration between them.
                Work on it has stopped, with no date for picking it up again.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
                <Link
                    href="/docs/bluelink"
                    className="rounded-md bg-blue-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:bg-blue-500 dark:hover:bg-blue-400 dark:focus-visible:outline-blue-500"
                >
                    Read the docs
                </Link>
                <Link href="https://github.com/newstack-cloud/bluelink" className="text-sm font-semibold">
                    View the source <span aria-hidden="true">&rarr;</span>
                </Link>
            </div>

            <StatusSection title="What this means">
                <li>
                    There won&apos;t be any new features, bug fixes, security fixes or support. The planned v0 launch isn&apos;t going ahead.
                </li>
                <li>
                    <strong className="text-fd-foreground">Don&apos;t start using Bluelink for anything you depend on.</strong> If you already use it, plan to move to another tool.
                </li>
                <li>
                    <strong className="text-fd-foreground">The plugin registry was shut down in December 2026,</strong> so the CLI and the Bluelink Manager can no longer download plugins from it.
                </li>
                <li>
                    <strong className="text-fd-foreground">bluelink.dev will go offline in June 2027.</strong> Uninstall Bluelink before then: its tools will keep trying to download plugins from an address NewStack no longer controls.
                </li>
                <li>
                    The public repositories stay on GitHub under their existing licences, and so does <StatusLink href="https://github.com/newstack-cloud/bluelink-docs">the source of these docs</StatusLink>.
                </li>
            </StatusSection>

            <StatusSection title="What was built">
                <li>
                    The blueprint specification and framework, which plan and apply changes to infrastructure.
                </li>
                <li>
                    The deploy engine, the CLI and a language server for editing blueprints.
                </li>
                <li>
                    A plugin framework in Go, and a registry for publishing and installing plugins. The registry&apos;s code isn&apos;t public.
                </li>
                <li>
                    <StatusLink href="https://github.com/newstack-cloud/bluelink-provider-aws">An AWS provider</StatusLink> covering a subset of services, including Lambda, API Gateway, DynamoDB, RDS, S3 and SQS.
                </li>
            </StatusSection>

            <StatusSection title="What wasn&apos;t finished">
                <li>
                    Providers for Azure and Google Cloud.
                </li>
                <li>
                    Full coverage of AWS.
                </li>
                <li>
                    Stable interfaces: everything released is a 0.x version, with no compatibility guarantees.
                </li>
            </StatusSection>

            <section className="mt-12 border-t pt-8">
                <h2 className="text-xl font-semibold tracking-tight">What&apos;s next</h2>
                <p className="mt-4 text-fd-muted-foreground">
                    NewStack&apos;s open source work is now focused on <StatusLink href="https://lo1.dev">lo1</StatusLink>, a tool for running
                    a whole multi-service system locally. Celerity, the backend framework built on Bluelink, is{' '}
                    <StatusLink href="https://celerity.dev">paused too</StatusLink>.
                </p>
            </section>
        </div>
    );
}

function StatusSection({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="mt-12">
            <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
            <ul className="mt-4 list-disc space-y-3 pl-5 text-fd-muted-foreground">{children}</ul>
        </section>
    );
}

function StatusLink({ href, children }: { href: string; children: ReactNode }) {
    return (
        <Link href={href} className="font-medium text-blue-600 underline underline-offset-4 dark:text-blue-400">
            {children}
        </Link>
    );
}
