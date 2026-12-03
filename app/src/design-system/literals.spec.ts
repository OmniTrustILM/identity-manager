import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findLiterals } from './literals';

const sourceRoot = join(import.meta.dirname, '..');
const checkedDirs = ['sections', 'components'];
const skipped = /\.(?:spec\.tsx?|ct\.tsx|pen)$/;

function sourceFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
            return sourceFiles(path);
        }
        return /\.tsx?$/.test(entry.name) && !skipped.test(entry.name) ? [path] : [];
    });
}

describe('findLiterals', () => {
    it.each([
        ['hex colour', 'bg-[#fff]', '#fff'],
        ['long hex colour', "color: '#1a2b3c'", '#1a2b3c'],
        ['hex colour with alpha', "'#1a2b3c4d'", '#1a2b3c4d'],
        ['rgb', 'rgb(0, 0, 0)', 'rgb('],
        ['rgba', 'rgba(0, 0, 0, 0.5)', 'rgba('],
        ['hsl', 'hsl(10 20% 30%)', 'hsl('],
        ['hsla', 'hsla(10 20% 30% / 0.5)', 'hsla('],
        ['oklch', 'oklch(0.5 0.1 200)', 'oklch('],
        ['pixel length', 'width: 12px', '12px'],
        ['arbitrary margin', 'mt-[3px]', '3px'],
        ['arbitrary size', 'size-[13px]', '13px'],
        ['rem length', 'w-[2.5rem]', '2.5rem'],
        ['em length', 'w-[1em]', '1em'],
        ['padding', 'p-2', 'p-2'],
        ['axis padding', 'px-4', 'px-4'],
        ['margin', 'mt-1', 'mt-1'],
        ['negative margin', '-mt-1', '-mt-1'],
        ['gap', 'gap-3', 'gap-3'],
        ['space', 'space-y-2', 'space-y-2'],
        ['inset offset', 'top-1', 'top-1'],
        ['inset', 'inset-2', 'inset-2'],
        ['translate', 'translate-x-1', 'translate-x-1'],
        ['fractional step', 'p-0.5', 'p-0.5'],
        ['variant prefix', 'hover:px-4', 'px-4'],
        ['default size', 'size-4', 'size-4'],
        ['default radius', 'rounded', 'rounded'],
        ['side radius', 'rounded-t', 'rounded-t'],
        ['named radius', 'rounded-md', 'rounded-md'],
        ['full radius', 'rounded-full', 'rounded-full'],
        ['side named radius', 'rounded-t-lg', 'rounded-t-lg'],
        ['palette text', 'text-red-500', 'text-red-500'],
        ['palette background', 'bg-gray-100', 'bg-gray-100'],
        ['white', 'bg-white', 'bg-white'],
        ['black with opacity', 'bg-black/50', 'bg-black'],
        ['palette border', 'border-gray-200', 'border-gray-200'],
    ])('finds a %s', (_name, source, snippet) => {
        expect(findLiterals(`<div className="${source}" />`)).toContain(snippet);
    });

    it.each([
        'p-s3',
        'gap-s1',
        'mt-s0',
        'size-icon',
        'size-icon-small',
        'h-control',
        'w-sidebar',
        'p-0',
        'm-0',
        'inset-0',
        'top-0',
        'top-1/2',
        '-translate-y-1/2',
        'w-1/2',
        'rounded-control',
        'rounded-t-control',
        'rounded-window',
        'rounded-tile',
        'rounded-tile-large',
        'rounded-panel',
        'rounded-pill',
        'rounded-none',
        'bg-surface',
        'text-secondary',
        'border-separator',
        'accent-accent',
        'pl-[calc(var(--spacing-s3)+var(--spacing-icon))]',
        'checked:shadow-[inset_0_0_0_var(--spacing-s1)_var(--color-field)]',
    ])('accepts %s', (classes) => {
        expect(findLiterals(`<div className="${classes}" />`)).toEqual([]);
    });

    it('ignores line, block and JSDoc comments', () => {
        const source = [
            '// the panel is 760 px wide, #fff',
            '/* 12px and rounded-full',
            ' * p-2 */',
            '/**',
            ' * 3px mt-1',
            ' */',
            'const a = 1;',
        ].join('\n');
        expect(findLiterals(source)).toEqual([]);
    });
});

describe('sections and components', () => {
    const files = checkedDirs.flatMap((dir) => sourceFiles(join(sourceRoot, dir)));

    it('finds files to check', () => {
        expect(files.length).toBeGreaterThan(0);
    });

    it.each(files.map((file) => [relative(sourceRoot, file), file]))('%s uses tokens only', (_name, file) => {
        const offenders = findLiterals(readFileSync(file as string, 'utf8'));
        expect(offenders, `${_name} has literals: ${offenders.join(', ')}`).toEqual([]);
    });
});
