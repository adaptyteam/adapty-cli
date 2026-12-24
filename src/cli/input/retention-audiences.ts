import { Args, Flags } from '@oclif/core';

import { segmentTemplates, showToTypes } from '../../sdk/adapty/retention-messaging/index.js';
import { usageError } from '../errors.js';

import { uuidParser } from './uuid.js';

import type { AudienceWho, SegmentTemplate, ShowTo } from '../../sdk/adapty/retention-messaging/index.js';

export const audienceParser = uuidParser('Invalid audience ID format. Run `adapty retention-messaging audiences list --app <app> --mode <mode>` to find it.');

export const audienceIdArg = {
    audience_id: Args.string({ description: 'Audience ID (UUID)', parse: audienceParser, required: true }),
};

/** The audiences of a new order: repeated, top first. */
export const audienceOrderFlag = {
    audience: Flags.string({
        description: 'Audience ID; repeat it for each audience of the list once, top first',
        multiple: true,
        multipleNonGreedy: true,
        parse: audienceParser,
        required: true,
    }),
};

const LIST_VERSION = 'The version of the audience list that you read in `audiences list`; the write is refused when the list '
    + 'changed after it';

/** Not `--version`: that is the version of the CLI. */
export const listVersionFlag = {
    'list-version': Flags.integer({ description: LIST_VERSION, min: 0, required: true }),
};

const TEMPLATE_USAGE = '--template takes free_trial, paying or new_users:DAYS (for example new_users:7).';

const parseTemplate = (input: string): SegmentTemplate => {
    const [name, days, ...rest] = input.split(':');
    const template = segmentTemplates.find(item => item === name);

    if (template === undefined || rest.length > 0) {
        throw usageError(TEMPLATE_USAGE);
    }

    if (template !== 'new_users') {
        if (days !== undefined) {
            throw usageError(TEMPLATE_USAGE);
        }

        return { template };
    }

    if (days === undefined || !/^\d+$/.test(days)) {
        throw usageError(TEMPLATE_USAGE);
    }

    return { days: Number(days), template };
};

/** Some subscribers: a subscriber in any one of the segments or templates matches. */
const someSubscribersFlags = (dependsOn: string[] = []) => ({
    segment: Flags.string({
        dependsOn,
        description: 'Only the subscribers in this segment (ID); repeatable, a subscriber in any one of them matches',
        multiple: true,
        multipleNonGreedy: true,
        parse: uuidParser('Invalid segment ID format. Run `adapty segments list --app <app>` to find it.'),
    }),
    template: Flags.custom<SegmentTemplate>({
        dependsOn,
        description: 'Only the subscribers of a ready template: free_trial, paying or new_users:DAYS; repeatable. It becomes a segment of the app',
        multiple: true,
        multipleNonGreedy: true,
        parse: input => Promise.resolve(parseTemplate(input)),
    })(),
});

export const whoFlags = {
    everyone: Flags.boolean({
        description: 'Every subscriber: the audience has no segments',
        exclusive: ['segment', 'template'],
    }),
    ...someSubscribersFlags(),
};

type WhoFlags = {
    everyone: boolean;
    segment?: readonly string[] | undefined;
    template?: readonly SegmentTemplate[] | undefined;
};

/** Undefined when no flag says it: "everyone" is only ever an explicit --everyone. */
export const whoFromFlags = ({ everyone, segment = [], template = [] }: WhoFlags): AudienceWho | undefined =>
    (everyone || segment.length > 0 || template.length > 0 ? { segmentIds: segment, templates: template } : undefined);

/** Who sees a new message: the flags of `messages create`. */
export const showToFlags = {
    'show-to': Flags.option({
        description: 'Who sees the message; when omitted, everyone, from the bottom of the audience list',
        options: showToTypes,
    })(),
    ...someSubscribersFlags(['show-to']),
    'list-version': Flags.integer({ dependsOn: ['show-to'], description: LIST_VERSION, min: 0 }),
};

type ShowToFlags = {
    'list-version'?: number | undefined;
    'segment'?: string[] | undefined;
    'show-to'?: ShowTo['type'] | undefined;
    'template'?: SegmentTemplate[] | undefined;
};

export const showToFromFlags = (flags: ShowToFlags): ShowTo | undefined => (flags['show-to'] === undefined
    ? undefined
    : { listVersion: flags['list-version'], segment: flags.segment, template: flags.template, type: flags['show-to'] });
