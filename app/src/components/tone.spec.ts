import { expect, test } from 'vitest';
import { dotColour, iconColour, pillColour, tint, tones } from './tone';

test('every tone has a class in each map', () => {
    for (const map of [tint, iconColour, dotColour, pillColour]) {
        expect(Object.keys(map).sort()).toEqual([...tones].sort());
    }
});
