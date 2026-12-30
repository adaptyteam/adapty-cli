import { Flags } from '@oclif/core';

import {
    createIconPaths,
    planCreate,
    validateCreateFile,
    validateCreateImages,
    validateShowTo,
} from '../../../../sdk/adapty/retention-messaging/index.js';
import { assertValid } from '../../../../sdk/core/validation.js';
import { AdaptyCommand } from '../../../base/adapty/index.js';
import { withUnknownResult } from '../../../errors/unknown-result.js';
import { appIdFlag } from '../../../input/app.js';
import { confirmAction, yesFlag } from '../../../input/confirm.js';
import { readJsonFile } from '../../../input/json.js';
import { showToFlags, showToFromFlags } from '../../../input/retention-audiences.js';
import { fileFolder, modeFlag, readIcons, readImage } from '../../../input/retention-messaging.js';
import { showToEffect } from '../../../views/retention-audiences.js';
import { ASK_THE_USER, LOCALE_RULE, renderWritten } from '../../../views/retention-messaging.js';

import type { CreateMessageFile, RetentionMessageAnswer } from '../../../../sdk/adapty/retention-messaging/index.js';

const effectOf = (name: string, mode: string): string => `Create retention message "${name}" in ${mode}. Its texts and images `
    + 'go to Apple for review; after Apple approves it and it is active, Apple can show it to subscribers on the cancel screen.';

export default class RetentionMessagingMessagesCreate extends AdaptyCommand {
    static override summary = 'Create a retention message from a JSON file';

    static override description = [
        'The file holds the message: name, type (default, promo or realtime), title, body, alt_text, header_position, products '
        + '([{store_id, association: {type: promo_offer|plan_switch, store_id, product_store_id}}]; product_store_id is optional and only '
        + 'for promo_offer: the product that owns the offer, when it is another product of the subscription group), bullet_points ([{image_path, alt_text, text}], '
        + 'default and realtime messages only) and localizations ([{locale, title, body, bullet_points: [{text}]}]). image_path is the path '
        + 'of the PNG icon, relative to the folder of the file; image_index is not allowed. --image is the message image, of a default or a '
        + 'realtime message.',
        'A realtime text is a text that Adapty sends through an audience: its products have no association, and it needs an app '
        + 'with audiences on. There, a promo message needs no default message on its products, and many promo messages can '
        + 'share a product.',
        '--show-to says who sees a promo message or a realtime text in an app with audiences on: everyone (a new audience at '
        + 'the bottom of the audience list), some (at least one --segment or --template; a new audience at the top) or nobody '
        + '(no audience yet; make one with `audiences create`). everyone and some need --list-version, the version of the list '
        + 'that you read in `audiences list`; when the list changed after it, nothing is created. With no --show-to the message '
        + 'gets an audience for everyone at the bottom of the list. An app with audiences off refuses --show-to.',
        LOCALE_RULE,
        'Every image is checked before anything is sent: a PNG of the size Apple requires, with no transparency. Then it asks '
        + 'in both modes, sandbox and production (--yes; exit 6 when nobody can answer, exit 1 on no).',
        'The create is sent once and never repeated. If its answer is lost (exit 5, or 4 on a 5xx), the result is unknown: do not '
        + 'create again; look for the message by name in `messages list` and read each candidate with `messages get`.',
    ].join('\n\n');

    static override examples = [
        '<%= config.bin %> retention-messaging messages create --app UUID --mode sandbox --file message.json --image header.png --yes',
        '<%= config.bin %> retention-messaging messages create --app UUID --mode production --file promo.json --show-to some --segment UUID --template new_users:7 --list-version 7 --yes',
    ];

    static override flags = {
        ...appIdFlag,
        ...modeFlag('The Apple environment of the new message'),
        file: Flags.string({ description: 'Path to the JSON file of the message, or - for stdin', required: true }),
        image: Flags.string({ description: 'Path to the PNG message image' }),
        ...showToFlags,
        ...yesFlag,
    };

    async run(): Promise<RetentionMessageAnswer> {
        const { flags } = await this.parse(RetentionMessagingMessagesCreate);
        const file = await readJsonFile(flags.file);

        assertValid(validateCreateFile(file));

        const body = file as CreateMessageFile;
        const showTo = showToFromFlags(flags);

        if (showTo !== undefined) {
            assertValid(validateShowTo(showTo, body.type));
        }

        const image = flags.image === undefined ? undefined : await readImage(flags.image);
        const images = { icons: await readIcons(createIconPaths(body), fileFolder(flags.file)), image };

        assertValid(validateCreateImages(images));

        const plan = planCreate(body, images, showTo);
        const name = typeof body.name === 'string' ? body.name : '';

        await confirmAction({
            effect: `${effectOf(name, flags.mode)} ${showToEffect(body.type, showTo)}\n${ASK_THE_USER}`,
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const { messages } = this.adapty.retentionMessaging;

        const answer = await messages.create(flags.app, flags.mode, plan).catch((error: unknown) => {
            // The name stays out of the command line: no shell (POSIX or cmd.exe) gets to parse it
            throw withUnknownResult(error, 'Do not repeat the create: it can make a second message and send it to Apple review '
                + `again. Find the candidates: run \`adapty retention-messaging messages list --app ${flags.app} --mode ${flags.mode} `
                + '--search <name>` on every page, with <name> the message name below (message_name in --json), read each '
                + `with \`messages get\` and show them to the user.\nMessage name: ${name}`, { message_name: name });
        });

        this.render(answer, renderWritten('Message created!'));

        return answer;
    }
}
