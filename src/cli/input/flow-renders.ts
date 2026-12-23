import { Args } from '@oclif/core';

export const renderIdArg = {
    render_id: Args.string({ description: 'ID returned by flows renders create', required: true }),
};
