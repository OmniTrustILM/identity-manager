import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { CertificateIcon, ChipIcon, KeyIcon, SmartCardIcon, SoftwareKeyIcon } from '../design-system/icons';
import { breakable, joinFacts, locationIcon } from './certificateParts';

test('a text may break after its separators and keeps its words whole', () => {
    const html = renderToStaticMarkup(<p>{breakable('04:09:9A, CN=Sub_CA-1/x.y')}</p>);

    expect(html).toBe('<p>04:<wbr/>09:<wbr/>9A,<wbr/> CN=<wbr/>Sub_<wbr/>CA-<wbr/>1/<wbr/>x.y</p>');
    expect(html.replaceAll('<wbr/>', '')).toBe('<p>04:09:9A, CN=Sub_CA-1/x.y</p>');
});

test('a text without separators is one run', () => {
    expect(renderToStaticMarkup(<p>{breakable('CLIENT1')}</p>)).toBe('<p>CLIENT1</p>');
});

test('facts are joined by a middle dot', () => {
    expect(joinFacts('Client authentication', 'Keychain')).toBe('Client authentication\u00a0\u00b7 Keychain');
});

test.each([
    ['keychain', KeyIcon],
    ['secureEnclave', KeyIcon],
    ['tpm', ChipIcon],
    ['software', SoftwareKeyIcon],
    ['smartCard', SmartCardIcon],
    ['unknown', CertificateIcon],
] as const)('the tile icon of a key in %s', (location, icon) => {
    expect(locationIcon(location)).toBe(icon);
});
