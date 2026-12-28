import type { Paginated } from '../pagination.js';

/**
 * A profile as the server sends it. The server masks the personal data (null) unless the caller asks for it, gives
 * the countries as ISO 3166-1 alpha-2 codes and cuts the events; the client sends the request and shows the answer.
 * The dates of the dashboard profile (install_date, created_at, updated_at, subscription_commitment.expires_at) keep
 * its string format; the other dates are ISO 8601.
 */

/** The subscription of the dashboard card. It has no product id: `name` names the product. */
export type ProfileSubscription = {
    expires_at: null | string;
    name: null | string;
    price_usd: null | number;
    state: string;
};

export type ProfileListItem = {
    advertising_id: null | string;
    birthday: null | string;
    created_at: null | string;
    customer_user_id: null | string;
    email: null | string;
    first_name: null | string;
    gender: null | string;
    idfa: null | string;
    install_date: null | string;
    introductory_offer_used: null | string;
    ip_country: null | string;
    last_name: null | string;
    phone_number: null | string;
    profile_id: string;
    promotional_offer_used: null | string;
    store_country: null | string;
    subscription: ProfileSubscription;
    total_revenue_usd: number;
    updated_at: null | string;
};

/** One event of the history, newest first. The server owns its fields; a view reads only these. */
export type ProfileEvent = Record<string, unknown> & {
    created_at: string;
    event_type: string;
    profile_event_id: string;
    transaction_id: null | string;
    vendor_product: null | string;
};

export type ProfileAccessLevel = {
    activated_at: string;
    expires_at: null | string;
    paid_access_level_id: string;
    profile_paid_access_level_id: string;
    title: string;
};

export type ProfileAccessLevels = {
    inherited: (ProfileAccessLevel & { parent_profile_id: null | string })[];
    own: ProfileAccessLevel[];
    shared: (ProfileAccessLevel & { receiver_profile_id: string })[];
};

/** The attribution fields of the dashboard card. */
export type ProfileAttribution = {
    ad_group: null | string;
    ad_set: null | string;
    campaign: null | string;
    channel: null | string;
    creative: null | string;
    source: null | string;
    status: null | string;
};

export type ProfileCustomAttribute = {
    /** The id that the update and the delete take; a rename gives a new one. */
    id: string;
    name: string;
    value: number | string;
};

export type ProfileDevice = {
    adapty_sdk_version: null | string;
    app_build: null | string;
    app_version: null | string;
    device: null | string;
    os: null | string;
};

export type ProfileSubscriptionCommitment = {
    billing_period_number: null | number;
    expires_at: null | string;
    total_billing_periods: null | number;
    will_renew: boolean | null;
};

export type ProfileDetail = ProfileListItem & {
    access_levels: ProfileAccessLevels;
    attribution: null | ProfileAttribution;
    custom_attributes: ProfileCustomAttribute[];
    device: ProfileDevice;
    events: ProfileEvent[];
    integration_ids: Record<string, null | string>;
    is_test_user: boolean;
    subscription_commitment: null | ProfileSubscriptionCommitment;
};

export type ProfileAnswer = { data: ProfileDetail };

/** A page of the list, or the one page of a search (0 or 1 profile). */
export type ProfileList = Paginated<ProfileListItem>;
