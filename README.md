# kick action

GitHub action that installs [`kick`].

[`kick`]: https://github.com/udoprog/kick

## Inputs

### `version`

**Optional** The `kick` release to install. Defaults to `latest`.

* A release tag such as `kick-0.1.14` is used as is. Tags named after another
  crate, such as `kick-module-0.1.1`, are rejected.
* A bare version such as `0.1.14`, `v0.1.14` or `2026-05-04` installs the
  release tagged either `0.1.14` or `kick-0.1.14`, whichever exists, looked up
  through the GitHub API.
* `latest` installs the newest published `kick` release, skipping drafts,
  pre-releases and releases of other crates in the repository.

### `token`

**Optional** GitHub token used to look up releases. Defaults to
`github.token`.

## Example usage

```yaml
- uses: udoprog/actions@kick
  with:
    version: 2026-05-04
```
