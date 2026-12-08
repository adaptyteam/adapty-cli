/**
 * The size of the SDK config a published version serves, as the server measured it at the publish.
 * The server decides what is heavy (`is_heavy`, the 500 KB Android download the flow builder warns
 * about); the CLI only reads that verdict and never weighs a config itself.
 */
export type FlowConfigSize = {
    /** The download on iOS (brotli). */
    brotli_bytes: number;
    /** Images saved inside the config: previews of linked images, video posters, icons. */
    embedded_image_bytes: number;
    /** The download on Android (gzip): what `is_heavy` is about. */
    gzip_bytes: number;
    /** Up to 5, heaviest first; `copies` is one per locale that has its own image. */
    heaviest_images: { asset_id: string; bytes: number; copies: number }[];
    /** Up to 5, heaviest first. */
    heaviest_locales: { bytes: number; locale: string }[];
    /** The embedded images as a part of each download; null for a version measured before parts were. */
    images: FlowConfigPartSize | null;
    is_heavy: boolean;
    locales_count: number;
    /** The config uncompressed, as the app parses it. */
    raw_bytes: number;
    /**
     * What apps on Adapty SDK 4.6 and later download instead: one locale with the default one. Null when
     * the version serves no per-locale configs, and for a version published before it was measured.
     */
    single_locale?: FlowSingleLocaleSize | null;
    /** The texts of every locale as a part of each download; null for a version measured before parts were. */
    texts: FlowConfigPartSize | null;
};

export type FlowConfigPartSize = {
    brotli_bytes: number;
    gzip_bytes: number;
    raw_bytes: number;
};

export type FlowSingleLocaleSize = FlowConfigPartSize & {
    /** Whether this download, too, is above what the server calls heavy. */
    is_heavy: boolean;
    /** The heaviest locale, the one the sizes are of. */
    locale: string;
};

/** Where `config_size` sits: a flow version row, a version, the config read. */
export type WithConfigSize = {
    /** Null until the version is published, and for a version published before sizes were measured. */
    config_size?: FlowConfigSize | null;
};
