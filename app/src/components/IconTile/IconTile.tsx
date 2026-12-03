import type { Icon } from '../../design-system/icons';
import { iconColour, type Tone, tint } from '../tone';

interface IconTileProps {
    icon: Icon;
    tone: Tone;
    size?: 'row' | 'large' | 'small';
}

const tileSize = {
    small: 'size-control rounded-control',
    row: 'size-tile rounded-tile',
    large: 'size-tile-large rounded-tile-large',
};

const iconSize = { small: 'size-icon-small', row: 'size-tile-icon', large: 'size-tile-icon-large' };

export function IconTile({ icon: TileIcon, tone, size = 'row' }: Readonly<IconTileProps>) {
    return (
        <span
            aria-hidden
            data-size={size}
            className={`flex shrink-0 items-center justify-center ${tint[tone]} ${iconColour[tone]} ${tileSize[size]}`}
        >
            <TileIcon className={`shrink-0 ${iconSize[size]}`} />
        </span>
    );
}
