// Tailwind utilities that take a spacing, inset or size step; the token scale uses names (s3, icon), never numbers.
const spacing = '-?(?:[pm][xytrblse]?|gap(?:-[xy])?|space-[xy]|inset(?:-[xy])?|top|right|bottom|left|start|end|translate-[xy]|size|[wh])';
const palette =
    '(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\\d{2,3}|white|black';

const forbidden: RegExp[] = [
    /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})\b/gi,
    /\b(?:rgba?|hsla?|oklch)\(/g,
    /\b(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em)\b/g,
    new RegExp(`(?<![\\w-])${spacing}-(?:[1-9]\\d*|0?\\.\\d+)(?:\\.\\d+)?(?![\\w/.-])`, 'g'),
    /(?<![\w-])rounded(?:-(?:[trblse]|tl|tr|bl|br|ss|se|es|ee))?(?:-(?:sm|md|lg|xl|2xl|3xl|full))?(?![\w-])/g,
    new RegExp(
        `(?<![\\w-])(?:text|bg|border|ring|fill|stroke|outline|divide|from|via|to|accent|caret|decoration|shadow)-(?:${palette})(?![\\w-])`,
        'g',
    ),
];

function withoutComments(source: string): string {
    return source
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .split('\n')
        .filter((line) => !line.trimStart().startsWith('//'))
        .join('\n');
}

/** Returns every colour, pixel size, default-scale spacing, default radius or default palette class in the source. */
export function findLiterals(source: string): string[] {
    const code = withoutComments(source);
    return forbidden.flatMap((pattern) => [...code.matchAll(pattern)].map((match) => match[0]));
}
