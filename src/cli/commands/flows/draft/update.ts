import { Flags } from '@oclif/core';

import { draftWriteRequest } from '../../../../sdk/adapty/index.js';
import { AdaptyCommand, flowIdArg } from '../../../base/adapty/index.js';
import { withDraftWriteHints } from '../../../errors/flow-draft.js';
import { appIdFlag } from '../../../input/app.js';
import { confirmAction, yesFlag } from '../../../input/confirm.js';
import { readBodyFile } from '../../../input/json.js';
import { renderSavedDraft, updateDraftEffect } from '../../../views/flow-draft.js';

import type { FlowDraftWrite } from '../../../../sdk/adapty/index.js';

export default class FlowsDraftUpdate extends AdaptyCommand {
    static override args = { ...flowIdArg };
    static override description = 'Write the whole draft of a flow from a file: the shared config, every layout with its '
        + 'metadata and its config, and the remote configs, in one write. Take the file from `flows draft get --json` and '
        + 'edit it: each layout of the draft stays in `layouts` or goes into `deleted_layout_ids`, a new layout has no '
        + 'flow_version_layout_id. The updated_at of the file is the lock: the write fails when the draft changed after '
        + 'that read. On a flow with no draft the write makes one from the live version, with new layout ids. It asks '
        + 'first; nothing is published';

    static override examples = [
        '<%= config.bin %> flows draft get FLOW_UUID --app APP_UUID --json > draft.json',
        '<%= config.bin %> flows draft update FLOW_UUID --app APP_UUID --file draft.json',
        '<%= config.bin %> flows draft update FLOW_UUID --app APP_UUID --file draft.json --yes --json',
    ];

    static override flags = {
        ...appIdFlag,
        file: Flags.string({
            description: 'The draft as JSON (the output of `flows draft get --json` with your edits), or - for stdin',
            required: true,
        }),
        ...yesFlag,
    };

    async run(): Promise<FlowDraftWrite> {
        const { args, flags } = await this.parse(FlowsDraftUpdate);
        const body = draftWriteRequest(await readBodyFile(flags.file));

        await confirmAction({
            effect: updateDraftEffect(flags.file, body),
            interactive: this.interactive,
            signal: this.signal,
            yes: flags.yes,
        });

        const read = `adapty flows draft get ${args.flow_id} --app ${flags.app} --json`;

        const saved = await this.adapty.flows.draft.update(flags.app, args.flow_id, body).catch((error: unknown) => {
            throw withDraftWriteHints(error, {
                again: `Read the draft again with \`${read}\`, make your change again in that output and write it with `
                    + '`flows draft update --file`. Never put the new updated_at into your old file: that writes over the '
                    + 'other change.',
                read,
            });
        });

        this.render(saved, renderSavedDraft);

        return saved;
    }
}
