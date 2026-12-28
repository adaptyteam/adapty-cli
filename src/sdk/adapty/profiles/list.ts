import { pageQuery } from '../pagination.js';

import type { QueryParams } from '../../core/http/index.js';
import type { PageParams } from '../pagination.js';

/**
 * The list and the search are one route: the search is the list with `filter[search]`, an exact value. The query
 * names are those of the dashboard list; each value is sent only when given, as given: the server owns the page size
 * limit, the country codes and the defaults.
 */

export type ListProfilesOptions = PageParams & {
    /** ISO 3166-1 alpha-2 codes. The API compares the store country, or the IP country when there is none. */
    countries?: readonly string[] | undefined;
    showPersonalData?: boolean | undefined;
};

export type SearchProfilesOptions = {
    showPersonalData?: boolean | undefined;
};

export const listQuery = (options: ListProfilesOptions): QueryParams => ({
    ...pageQuery(options),
    'filter[ip_country.in]': options.countries === undefined || options.countries.length === 0
        ? undefined
        : options.countries.join(','),
    'show_personal_data': options.showPersonalData,
});

/** A profile id, a customer user id, an email or a store transaction id, matched exactly. */
export const searchQuery = (query: string, options: SearchProfilesOptions): QueryParams => ({
    'filter[search]': query,
    'show_personal_data': options.showPersonalData,
});
