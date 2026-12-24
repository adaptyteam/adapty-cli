import { isEveryone } from '../../sdk/adapty/retention-messaging/index.js';

import type {
    AudienceChange,
    AudienceWho,
    AudienceWriteScope,
    RetentionAudience,
    RetentionAudienceList,
    SegmentTemplate,
    ShowTo,
} from '../../sdk/adapty/retention-messaging/index.js';

const NEXT_ANSWER = 'the next audience that answers, or the default message';

const TEMPLATE_NOTE = ' Each template becomes a segment of the app.';

const templateText = (template: SegmentTemplate): string => {
    switch (template.template) {
        case 'free_trial': {
            return 'in a free trial';
        }

        case 'new_users': {
            return `new in the last ${template.days} days`;
        }

        case 'paying': {
            return 'paying subscribers';
        }
    }
};

const whoText = (who: AudienceWho): string => {
    const picks = [
        ...who.segmentIds.map(segment => `segment ${segment}`),
        ...who.templates.map(template => `template ${template.template} (${templateText(template)})`),
    ];

    if (picks.length === 0) {
        return 'every subscriber';
    }

    return `only the subscribers in ${picks.length === 1 ? '' : 'any one of: '}${picks.join(', ')}`;
};

const templateNote = (who: AudienceWho | undefined): string => ((who?.templates ?? []).length > 0 ? TEMPLATE_NOTE : '');

const BOTTOM = 'It goes to the bottom of the audience list: a subscriber gets it when no audience above answers.';

const TOP = 'It goes to the top of the audience list: these subscribers get it in place of what they see now.';

const TOP_PAUSED = 'It goes to the top of the audience list: once you resume it, these subscribers get it in place of what they see now.';

const placeText = (who: AudienceWho, paused: boolean): string => {
    if (isEveryone(who)) {
        return BOTTOM;
    }

    return paused ? TOP_PAUSED : TOP;
};

const versionText = ({ version }: AudienceWriteScope): string => `The change is made on version ${version} of the audience list.`;

export const createAudienceEffect = (input: AudienceWriteScope & {
    messageId: string;
    paused: boolean;
    title: string;
    who: AudienceWho;
}): string => [
    `Create audience "${input.title}" in ${input.mode}: ${whoText(input.who)} can see message ${input.messageId}.`
    + templateNote(input.who),
    placeText(input.who, input.paused),
    input.paused
        ? 'It starts paused: it answers nobody until you resume it.'
        : 'It works at once, when its message is live.',
    versionText(input),
].join(' ');

export const updateAudienceEffect = (audienceId: string, scope: AudienceWriteScope, change: AudienceChange): string => {
    const lines = [
        ...(change.title === undefined ? [] : [`New title: "${change.title}".`]),
        ...(change.who === undefined
            ? []
            : [`New Who, in place of all that it has now: ${whoText(change.who)}.${templateNote(change.who)}`]),
        ...(change.messageId === undefined
            ? []
            : [
                    `New message, in place of the one that it serves now: ${change.messageId}. A Draft A/B test of the audience keeps the old `
                    + 'message as its first variant: delete that Draft and create it again to test the new message.',
                ]),
        ...(change.paused === true ? [`Pause: it answers nobody, and its subscribers go on to ${NEXT_ANSWER}.`] : []),
        ...(change.paused === false ? ['Resume: it answers its subscribers again.'] : []),
    ];

    return [
        `Change audience ${audienceId} in ${scope.mode}.`,
        ...lines,
        'What is not named here stays, and so does its place in the list. Subscribers get the change at once.',
        versionText(scope),
    ].join(' ');
};

export const deleteAudienceEffect = (audienceId: string, scope: AudienceWriteScope): string =>
    `Delete audience ${audienceId} in ${scope.mode}. Its subscribers go on to ${NEXT_ANSWER} at once. A Draft A/B test of the `
    + `audience is deleted with it; its message stays. This cannot be undone. ${versionText(scope)}`;

export const orderAudiencesEffect = (audienceIds: readonly string[], scope: AudienceWriteScope): string => [
    `Save this order of the audiences in ${scope.mode}, top first. The first audience that matches a subscriber answers, so `
    + `subscribers can get another message at once. ${versionText(scope)}`,
    ...audienceIds.map((audienceId, index) => `${index + 1}. ${audienceId}`),
].join('\n');

const NO_SHOW_TO = 'No --show-to is given: in an app with audiences on, every subscriber of its products can see it, through a new '
    + 'audience for everyone at the bottom of the audience list (a subscriber gets it when no audience above answers).';

const AUDIENCES_OFF = 'In an app with audiences off, every subscriber of its products can see it.';

/** Who will see a new message: the part of the question of `messages create` that a missing --show-to must not hide. */
export const showToEffect = (messageType: unknown, showTo: ShowTo | undefined): string => {
    if (messageType === 'default') {
        return 'It is a default message: the subscribers of its products see it when nothing else answers.';
    }

    switch (showTo?.type) {
        case 'everyone': {
            return `Show to everyone: every subscriber of its products can see it, through a new audience. ${BOTTOM}`;
        }

        case 'nobody': {
            return 'Show to nobody yet: no audience is made, so nobody sees it until an audience serves it.';
        }

        case 'some': {
            const who = { segmentIds: showTo.segment ?? [], templates: showTo.template ?? [] };

            return `Show to some: ${whoText(who)} can see it, through a new audience. ${TOP}${templateNote(who)}`;
        }

        case undefined: {
            return messageType === 'realtime' ? NO_SHOW_TO : `${NO_SHOW_TO} ${AUDIENCES_OFF}`;
        }
    }
};

const WARNINGS: Readonly<Record<string, string>> = {
    last_known_fields: 'its segments use fields with the last value that the app sent, which can be old',
    never_reached: 'the audiences for everyone above it take all its products',
    partly_reached: 'the audiences for everyone above it take some of its products',
    skipped: 'its message is not live',
};

const audienceBlock = (audience: RetentionAudience, index: number, list: RetentionAudienceList): string => {
    const message = list.messages.find(item => item.message_id === audience.serves.message_id);
    const test = audience.ab_test;

    return [
        `${index + 1}. ${audience.title} (${audience.audience_id})`,
        `   Who: ${audience.segment_ids.length === 0 ? 'everyone' : `any one of the segments ${audience.segment_ids.join(', ')}`}`,
        `   Message: ${message === undefined
            ? audience.serves.message_id
            : `${message.name} (${message.message_id}), ${message.type}, ${message.state}`}`,
        `   Paused: ${audience.paused ? 'yes' : 'no'}`,
        ...audience.warnings.map(warning => `   Warning: ${warning}${WARNINGS[warning] === undefined ? '' : ` (${WARNINGS[warning]})`}`),
        ...(test === null
            ? []
            : [`   A/B test: ${test.name} (${test.ab_test_id}), ${test.status}, ${test.variants_count} variants${
                    test.leader_variant_id === null ? '' : `, leader ${test.leader_variant_id} (P2BB ${test.leader_p2bb ?? 0}%)`}`]),
    ].join('\n');
};

/** Top first, with the version that the next write names; every message of the mode is only in --json. */
export const renderAudienceList = ({ data: list }: { data: RetentionAudienceList }): string => {
    if (!list.enabled) {
        return 'Audiences are off for this app: messages work without them, and each audience write is refused.';
    }

    const defaults = list.products.map((product) => {
        const name = list.messages.find(message => message.message_id === product.default_message_id)?.name;

        return `  - ${product.title} (${product.store_id}): ${product.default_message_id === null
            ? 'none'
            : `${name ?? 'message'} (${product.default_message_id})`}`;
    });

    return [
        `List version: ${list.version} (give it as --list-version in the next write)`,
        list.audiences.length === 0 ? 'No audiences.' : 'Audiences, top first:',
        ...list.audiences.map((audience, index) => audienceBlock(audience, index, list)),
        ...(defaults.length === 0 ? [] : ['Default message of each product, when no audience answers:', ...defaults]),
    ].join('\n');
};
