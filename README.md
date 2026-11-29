# trug action

GitHub action that installs [`trug`].

[`trug`]: https://github.com/udoprog/trug

Prebuilt binaries exist for x86_64 Linux, aarch64 macOS and x86_64 Windows;
the action fails on any other runner.

## Inputs

### `version`

**Optional** The `trug` release to install. Defaults to `latest`.

* A release tag such as `trug-0.1.5` is used as is. Tags named after another
  crate, such as `trug-module-0.1.1`, are rejected.
* A bare version such as `0.1.5` or `v0.1.5` installs the release tagged either
  `0.1.5` or `trug-0.1.5`, whichever exists, looked up through the GitHub API.
* `latest` installs the newest published `trug` release, skipping drafts,
  pre-releases and releases of other crates in the repository (such as
  `trug-module-*`).

### `token`

**Optional** GitHub token used to look up releases. Defaults to
`github.token`.

## Example usage

```yaml
- uses: udoprog/actions@trug
  with:
    version: trug-0.1.5
```
