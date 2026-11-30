import { BaseFragment } from '@codama/fragments';

import { ImportMap } from '../ImportMap';

export type Fragment = BaseFragment & {
    imports: ImportMap;
};
