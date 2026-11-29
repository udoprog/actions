import * as core from '@actions/core';
import * as tc from '@actions/tool-cache';

type Architecture = 'x86_64' | 'aarch64';
type Platform = 'windows' | 'macos' | 'linux';

interface Detect {
    platform: Platform;
    ext: string;
    method: (directory: string) => Promise<string>;
}

function detect_arch(): Architecture {
    if (process.arch === 'x64') {
        return 'x86_64';
    }

    if (process.arch === 'arm64') {
        return 'aarch64';
    }

    throw new Error(`Unsupported architecture \`${process.arch}\``);
}

function detect(): Detect {
    if (process.platform === 'win32') {
        return {platform: 'windows', ext: 'zip', method: tc.extractZip};
    }

    if (process.platform === 'darwin') {
        return {platform: 'macos', ext: 'tar.gz', method: tc.extractTar};
    }

    if (process.platform === 'linux') {
        return {platform: 'linux', ext: 'tar.gz', method: tc.extractTar};
    }

    throw new Error(`Unsupported platform \`${process.platform}\``);
}

const SUPPORTED = ['x86_64-linux', 'aarch64-macos', 'x86_64-windows'];

const TOOL = 'trug';
const REPO = 'udoprog/trug';

/**
 * A release tag split into the name it is prefixed with and its version.
 *
 * Mirrors how kick parses wobbly versions: `trug-0.1.4` is version `0.1.4`
 * named `trug`, `trug-module-v0.1.1` is version `v0.1.1` named `trug-module`,
 * while `0.1.4`, `v0.1.4` and `2026-05-04` have no name.
 */
interface Tag {
    name: string | null;
    version: string;
}

const NAME = /^[A-Za-z][A-Za-z0-9_]*(?:-[A-Za-z][A-Za-z0-9_]*)*$/;
const VERSION = /^(?:v)?(?:\d+\.\d+|\d+-\d+-\d+)/;

function parseTag(tag: string): Tag {
    for (let i = tag.indexOf('-'); i !== -1; i = tag.indexOf('-', i + 1)) {
        const name = tag.slice(0, i);
        const version = tag.slice(i + 1);

        if (NAME.test(name) && VERSION.test(version)) {
            return {name, version};
        }
    }

    return {name: null, version: tag};
}

/** If the tag is one of this tool's releases, as opposed to another crate's. */
function isOwnTag(tag: string): boolean {
    const {name} = parseTag(tag);
    return name === null || name === TOOL;
}

interface Release {
    tag_name?: string;
    draft?: boolean;
    prerelease?: boolean;
}

function headers(token: string): Record<string, string> {
    const headers: Record<string, string> = {
        'Accept': 'application/vnd.github+json',
        'User-Agent': `${TOOL}-action`,
    };

    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    return headers;
}

const PAGES = 10;

/**
 * Find the newest published release which is this tool's own. The repo may
 * publish releases for other crates too (like `trug-module-0.1.1`), so
 * `/releases/latest` can't be used.
 */
async function latest(token: string): Promise<string> {
    for (let page = 1; page <= PAGES; page++) {
        const url = `https://api.github.com/repos/${REPO}/releases?per_page=100&page=${page}`;
        const response = await fetch(url, {headers: headers(token)});

        if (!response.ok) {
            throw new Error(`Listing ${TOOL} releases failed: ${response.status} ${response.statusText}`);
        }

        const releases = await response.json() as Release[];

        for (const release of releases) {
            if (release.draft || release.prerelease || !release.tag_name) {
                continue;
            }

            if (isOwnTag(release.tag_name)) {
                return release.tag_name;
            }
        }

        if (releases.length < 100) {
            break;
        }
    }

    throw new Error(`${TOOL} has no published release; set \`version\` to a tag`);
}

/** Test if a release exists for the given tag. */
async function hasRelease(tag: string, token: string): Promise<boolean> {
    const url = `https://api.github.com/repos/${REPO}/releases/tags/${encodeURIComponent(tag)}`;
    const response = await fetch(url, {headers: headers(token)});

    if (response.status === 404) {
        return false;
    }

    if (!response.ok) {
        throw new Error(`Looking up ${TOOL} release \`${tag}\` failed: ${response.status} ${response.statusText}`);
    }

    return true;
}

/**
 * Resolve the `version` input to a release tag. A tag named after the tool
 * (`trug-0.1.4`) is used as is, while a bare version (`0.1.4`) is looked up
 * both as given and prefixed with the tool's name.
 */
async function resolve(input: string, token: string): Promise<string> {
    if (input === 'latest') {
        const tag = await latest(token);
        core.info(`Latest release is '${tag}'`);
        return tag;
    }

    const {name} = parseTag(input);

    if (name !== null) {
        if (name !== TOOL) {
            throw new Error(`Version \`${input}\` is a release of \`${name}\`, not ${TOOL}`);
        }

        return input;
    }

    for (const tag of [input, `${TOOL}-${input}`]) {
        if (await hasRelease(tag, token)) {
            return tag;
        }
    }

    throw new Error(`No ${TOOL} release found for \`${input}\` (tried \`${input}\` and \`${TOOL}-${input}\`)`);
}

async function download(tag: string): Promise<string> {
    const arch = detect_arch();
    const { platform, ext, method } = detect();

    if (!SUPPORTED.includes(`${arch}-${platform}`)) {
        throw new Error(`No prebuilt ${TOOL} for ${arch}-${platform}; available: ${SUPPORTED.join(', ')}`);
    }

    // Archives are named after the version without the name of the tag, so
    // `trug-0.1.4` publishes `trug-0.1.4-x86_64-linux.tar.gz`, as does `0.1.4`.
    const {version} = parseTag(tag);
    const name = `${TOOL}-${version}-${arch}-${platform}.${ext}`;
    const url = `https://github.com/${REPO}/releases/download/${encodeURIComponent(tag)}/${name}`;

    core.info(`Platform: ${platform}`);
    core.info(`Extension: ${ext}`);
    core.info(`Architecture: ${arch}`);
    core.info(`Name: ${name}`);
    core.info(`Url: ${url}`);

    core.info(`Downloading from ${url}`);
    const directory = await tc.downloadTool(url);
    core.info(`Extracting ${directory}`);
    return await method(directory);
}

async function innerMain() {
    const input = core.getInput("version");

    if (!input) {
        throw new Error(`Could not determine version of ${TOOL} to use`);
    }

    const token = core.getInput("token") || process.env.GITHUB_TOKEN || '';
    const tag = await resolve(input, token);

    core.info(`Downloading '${TOOL}' from tag '${tag}'`);
    core.addPath(await download(tag));
}

async function main() {
    try {
        await innerMain();
    } catch (error) {
        // @ts-ignore
        core.setFailed(error.message);
    }
}

main();
